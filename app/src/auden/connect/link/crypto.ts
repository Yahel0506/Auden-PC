import { MAX_DATA } from '@bitchord/shared/auden-connect';

/** How two linked devices find each other and keep what they say to themselves (docs/CONNECT_LINK.md). */

const text = new TextEncoder();
const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s: string): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(s)));
const aes = (key: Uint8Array<ArrayBuffer>): Promise<CryptoKey> => crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);

/** A room only two devices know, and the key to what they say in it. */
export interface Channel {
  room: string;
  key: CryptoKey;
}

/** No I, L, O or U: what is read off one screen is typed on another. 32 letters, so 5 bits each. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = (): string => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => ALPHABET[b & 31]).join('');

/** Where the two meet the first time. Slow on purpose: the code is short, and the room's name must not give it away. */
export async function pairChannel(code: string): Promise<Channel> {
  const base = await crypto.subtle.importKey('raw', text.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('auden-connect:pair'), iterations: 200_000 }, base, 384));
  return { room: hex(bits.slice(0, 16)), key: await aes(bits.slice(16)) };
}

/** Where they meet from then on, from the secret the phone made for this link (64 hex digits). */
export async function linkChannel(secret: string): Promise<Channel> {
  return { room: hex(await sha256(`auden-connect:link:${secret}`)).slice(0, 32), key: await aes(await sha256(`auden-connect:key:${secret}`)) };
}

const through = async (bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

const PART = MAX_DATA - 64;

/** [message] as the `data` of one or more frames: gzip, AES-GCM (its 12-byte iv first), base64, `<id>.<part>.<parts>.<text>`. */
export async function seal(message: unknown, key: CryptoKey): Promise<string[]> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await through(text.encode(JSON.stringify(message)), new CompressionStream('gzip'))));
  const sealed = new Uint8Array(12 + body.length);
  sealed.set(iv);
  sealed.set(body, 12);
  const whole = base64(sealed);
  const id = hex(crypto.getRandomValues(new Uint8Array(4)));
  const parts = Math.ceil(whole.length / PART);
  return Array.from({ length: parts }, (_, i) => `${id}.${i}.${parts}.${whole.slice(i * PART, (i + 1) * PART)}`);
}

/** The most a message may take, sealed: a whole library with its covers. */
const MAX_PARTS = 1500;

/** Puts frames back together. A message starts over what was left of another: a socket delivers in order. */
export class Opener {
  private id = '';
  private parts: string[] = [];

  constructor(
    private readonly key: CryptoKey,
    private readonly onProgress: (fraction: number) => void = () => {},
  ) {}

  /** The message [data] completes; null while there is more to come, or for what is not of this link. */
  async take(data: string): Promise<Record<string, unknown> | null> {
    const [, id, at, of, body] = /^([0-9a-f]{8})\.(\d+)\.(\d+)\.([A-Za-z0-9+/=]+)$/.exec(data) ?? [];
    if (!id || !body || Number(of) > MAX_PARTS) return null;
    if (at === '0') [this.id, this.parts] = [id, []];
    if (id !== this.id || Number(at) !== this.parts.length) return null;
    this.parts.push(body);
    if (Number(of) > 1) this.onProgress(this.parts.length / Number(of));
    if (this.parts.length < Number(of)) return null;
    const sealed = Uint8Array.from(atob(this.parts.join('')), (c) => c.charCodeAt(0));
    [this.id, this.parts] = ['', []];
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, 12) }, this.key, sealed.slice(12));
      const message = JSON.parse(new TextDecoder().decode(await through(new Uint8Array(plain), new DecompressionStream('gzip')))) as unknown;
      return message && typeof message === 'object' ? (message as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
}

// ---- A device's own key (docs/CONNECT_NETWORK.md) ----------------------------

/** A P-256 pair, in hex: the point uncompressed (130 digits, `04` first) and the number that makes it (64). */
export interface DeviceKeys {
  pub: string;
  priv: string;
}

const P256 = { name: 'ECDH', namedCurve: 'P-256' } as const;
const unhex = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(s.match(/../g) ?? [], (b) => parseInt(b, 16));
const url64 = (h: string): string => base64(unhex(h)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromUrl64 = (s: string): string => hex(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

export async function newDeviceKeys(): Promise<DeviceKeys> {
  const pair = await crypto.subtle.generateKey(P256, true, ['deriveBits']);
  const [pub, jwk] = await Promise.all([crypto.subtle.exportKey('raw', pair.publicKey), crypto.subtle.exportKey('jwk', pair.privateKey)]);
  return { pub: hex(new Uint8Array(pub)), priv: fromUrl64(jwk.d!).padStart(64, '0') };
}

/** What two devices of a network work out each on its own, from its key and the other's: the secret of their link. */
export async function sharedSecret(mine: DeviceKeys, theirs: string): Promise<string> {
  const [priv, pub] = await Promise.all([
    crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: url64(mine.priv), x: url64(mine.pub.slice(2, 66)), y: url64(mine.pub.slice(66)), ext: true }, P256, false, ['deriveBits']),
    crypto.subtle.importKey('raw', unhex(theirs), P256, false, []),
  ]);
  const x = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
  return hex(await sha256(`auden-connect:net:${hex(x)}`));
}

/** A code as it was typed: spaces and dashes out, and the letters it never has as the digits they look like. Null when it isn't one. */
export function readCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return code.length === 8 && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}
