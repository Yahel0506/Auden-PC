import { randomBytes } from 'node:crypto';
import { connect as connectTcp, createServer, type Socket } from 'node:net';
import { connect as connectTls } from 'node:tls';

/**
 * Connect's local room is the network a socket comes from, and a home has two: its IPv4 address and its IPv6 prefix.
 * The browser picks one by itself, so a computer and a phone on the same Wi-Fi may land in different rooms. This relay
 * lets the page open the same room over each: `ws://127.0.0.1:<port>/<token>/<4|6>/ws/local/<room>` is piped, as it is,
 * to the Connect server over that family. Only this app's page knows the token.
 */

const MAX_HEAD = 16 * 1024;
const OPEN_MS = 15_000;

/** The request as the server should get it, and the family to send it over; null for any other request. */
export function relayedHead(head: string, token: string, host: string): { family: 4 | 6; head: string } | null {
  const [first = '', ...lines] = head.split('\r\n');
  const match = /^GET \/([0-9a-f]+)\/([46])(\/ws\/local\/[0-9a-f]{32}) HTTP\/1\.1$/.exec(first);
  if (!match || match[1] !== token) return null;
  // Native clients send no Origin, and the server refuses the app's (audenServers.ts).
  const kept = lines.filter((line) => line && !/^(host|origin|cookie):/i.test(line));
  return { family: match[2] === '4' ? 4 : 6, head: [`GET ${match[3]} HTTP/1.1`, `Host: ${host}`, ...kept, '', ''].join('\r\n') };
}

/** Starts the relay to the Connect server at [server]; resolves to the address the page puts `/4` or `/6` after. */
export function startConnectRelay(server: string): Promise<{ url: string; close: () => void }> {
  const target = new URL(server);
  const secure = target.protocol === 'https:';
  const port = Number(target.port) || (secure ? 443 : 80);
  const token = randomBytes(16).toString('hex');

  const relay = createServer((page) => {
    let head = Buffer.alloc(0);
    page.on('error', () => page.destroy());
    page.setTimeout(OPEN_MS, () => page.destroy());
    const onData = (chunk: Buffer) => {
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf('\r\n\r\n');
      if (end < 0) {
        if (head.length > MAX_HEAD) page.destroy();
        return;
      }
      page.off('data', onData);
      page.pause();
      const request = relayedHead(head.subarray(0, end).toString('latin1'), token, target.host);
      if (!request) return void page.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      const to = { host: target.hostname, port, family: request.family };
      const out: Socket = secure ? connectTls({ ...to, servername: target.hostname, ALPNProtocols: ['http/1.1'] }) : connectTcp(to);
      out.setTimeout(OPEN_MS, () => out.destroy());
      out.once(secure ? 'secureConnect' : 'connect', () => {
        // Open: from here the socket's own keep-alive (client.ts) says when it is dead.
        page.setTimeout(0);
        out.setTimeout(0);
        out.write(request.head, 'latin1');
        if (head.length > end + 4) out.write(head.subarray(end + 4));
        page.pipe(out);
        out.pipe(page);
      });
      out.on('error', () => page.destroy());
      out.on('close', () => page.destroy());
      page.on('close', () => out.destroy());
    };
    page.on('data', onData);
  });

  return new Promise((resolve, reject) => {
    relay.once('error', reject);
    relay.listen(0, '127.0.0.1', () => {
      relay.unref();
      resolve({ url: `ws://127.0.0.1:${(relay.address() as { port: number }).port}/${token}`, close: () => relay.close() });
    });
  });
}
