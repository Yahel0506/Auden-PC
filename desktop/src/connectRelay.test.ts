import { createServer, type AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { relayedHead, startConnectRelay } from './connectRelay';

const ROOM = 'ab'.repeat(16);
const head = (path: string) => [`GET ${path} HTTP/1.1`, 'Host: 127.0.0.1:1', 'Origin: app://bitchord', 'Upgrade: websocket', 'Sec-WebSocket-Key: k'].join('\r\n');

it('passes on only a local room asked for with the token, without what gives the page away', () => {
  expect(relayedHead(head(`/aa/6/ws/local/${ROOM}`), 'aa', 'c.example')).toEqual({
    family: 6,
    head: `GET /ws/local/${ROOM} HTTP/1.1\r\nHost: c.example\r\nUpgrade: websocket\r\nSec-WebSocket-Key: k\r\n\r\n`,
  });
  for (const path of [`/bb/6/ws/local/${ROOM}`, `/aa/5/ws/local/${ROOM}`, `/aa/4/ws/${ROOM}`, `/aa/4/other`]) expect(relayedHead(head(path), 'aa', 'c.example')).toBeNull();
});

it('reaches the server over each family, and pipes both ways', async () => {
  const seen: (string | undefined)[] = [];
  const server = createServer((s) => s.once('data', () => (seen.push(s.remoteFamily), s.on('data', (d) => s.write(`eco ${d}`)), s.write('hola'))));
  await new Promise<void>((r) => server.listen(0, '::', r));
  const relay = await startConnectRelay(`http://localhost:${(server.address() as AddressInfo).port}`);
  const { connect } = await import('node:net');
  for (const family of [4, 6]) {
    const url = new URL(`${relay.url}/${family}/ws/local/${ROOM}`);
    const got = await new Promise<string>((resolve) => {
      let text = '';
      const s = connect(Number(url.port), '127.0.0.1', () => s.write(`${head(url.pathname)}\r\n\r\n`));
      s.on('data', (d) => {
        text += d;
        if (text === 'hola') s.write('ping');
        if (text.includes('eco')) (s.destroy(), resolve(text));
      });
    });
    expect(got).toBe('holaeco ping');
  }
  expect(seen).toHaveLength(2);
  relay.close();
  server.close();
});
