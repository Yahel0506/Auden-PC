// Port of dev/auden/dj/voice/OfflineVoice.kt: the DJ's voice for when there is no internet. A pack of lines spoken once, while
// there was a connection, and kept on the computer. None names a song, an artist or an album, but each announces the kind of set.

import { DjMood, type DjTheme } from './model';
import lines from './offlineLines.json';
import { phrasesFor } from './phrases';
import { type Clip, decodePcm, envelope, speak, wavBlob } from './voice';
import { SAMPLE_RATE } from './voiceProxy';
import { DjWriter } from './writer';

export interface PackLine {
  key: string;
  text: string;
  blob: Blob;
}

export interface PackStore {
  read(language: string): Promise<PackLine[]>;
  write(language: string, lines: PackLine[]): Promise<void>;
}

const DB = 'auden-dj-voice';
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('packs');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('packs', mode);
      const request = work(tx.objectStore('packs'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const idbStore: PackStore = {
  read: async (language) => (typeof indexedDB === 'undefined' ? [] : ((await run('readonly', (s) => s.get(language))) as PackLine[] | undefined) ?? []),
  write: async (language, pack) => {
    await run<unknown>('readwrite', (s) => (pack.length ? s.put(pack, language) : s.delete(language)) as IDBRequest<unknown>);
  },
};

const DECADES = [1960, 1970, 1980, 1990, 2000, 2010, 2020];
const GENRES = ['pop', 'rock', 'hip hop', 'electronic', 'indie', 'jazz', 'reggaeton', 'latin', 'r&b', 'metal', 'classical', 'folk', 'country', 'salsa', 'punk', 'rap', 'soul', 'blues', 'reggae', 'dance'];
const normalize = (genre: string) => genre.trim().toLowerCase().replaceAll('-', ' ');

/** [template] with the sentences that carry a {slot} removed; null when nothing worth saying remains. */
export function withoutNames(template: string): string | null {
  const kept = template.split(/(?<=[.!?¡¿])\s+/).filter((s) => !s.includes('{')).join(' ').trim();
  return kept.length >= 12 ? kept : null;
}

/** The lines of the pack, as key and words. */
export function catalog(language: 'es' | 'en'): { key: string; text: string }[] {
  const phrases = phrasesFor(language);
  const own: Record<string, string[]> = lines[language];
  const out: { key: string; text: string }[] = [];
  const add = (key: string, texts: string[], take: number) => [...new Set(texts)].slice(0, take).forEach((text) => out.push({ key, text }));
  const generic = (key: string) => phrases.templates(key).flatMap((t) => withoutNames(t) ?? []);
  for (const m of ['morning', 'afternoon', 'evening', 'night']) add(`greet:${m}`, generic(`greeting_${m}`), 3);
  add('relaxed', generic('relaxed'), 2);
  add('unrecognized', generic('unrecognized'), 3);
  add('signoff', generic('signoff'), 3);
  for (const mood of Object.values(DjMood)) add(`mood:${String(mood).toLowerCase()}`, generic(`intro_mood_${String(mood).toLowerCase()}`), 3);
  add('favorites', generic('intro_favorites'), 3);
  add('rediscover', [...generic('intro_rediscover_plain'), ...generic('intro_rediscover')], 3);
  add('fresh', generic('intro_fresh'), 3);
  add('mix', [...generic('intro_mix'), ...(own.mix ?? [])], 3);
  for (const key of ['artist', 'album', 'playlist', 'request']) add(key, own[key] ?? [], 3);
  const writer = new DjWriter({ phrases, language, seed: 1 });
  const theme = (key: string, what: string | null) => what && add(key, (own.theme ?? []).map((t) => t.replace('{what}', what)), 2);
  for (const decade of DECADES) theme(`decade:${decade}`, writer.what({ type: 'decade', decade }));
  for (const genre of GENRES) theme(`genre:${genre}`, writer.what({ type: 'genre', genre }));
  return out;
}

export type DownloadResult = { done: number } | { failed: string };

/** Speaks every line not already kept and stores the pack as it grows, so a stopped download resumes. */
export async function downloadPack(
  language: 'es' | 'en',
  onProgress: (done: number, total: number) => void = () => {},
  deps: { store?: PackStore; speak?: typeof speak; wait?: (ms: number) => Promise<unknown> } = {},
): Promise<DownloadResult> {
  const store = deps.store ?? idbStore;
  const say = deps.speak ?? speak;
  const wait = deps.wait ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const wanted = catalog(language);
  const kept = new Map((await store.read(language)).map((l) => [`${l.key}\t${l.text}`, l]));
  const pack: PackLine[] = [];
  for (const [index, line] of wanted.entries()) {
    let have = kept.get(`${line.key}\t${line.text}`);
    for (let attempt = 1; !have; attempt++) {
      const result = await say(line.text, language);
      if ('clip' in result) have = { ...line, blob: result.clip.blob };
      // A busy or unreachable voice is waited for; a key it refuses, or no credit, is not.
      else if (!['rate_limited', 'busy', 'network', 'timeout'].includes(result.failed) || attempt >= 4) return { failed: result.failed };
      else await wait(1_500 * attempt);
    }
    pack.push(have);
    await store.write(language, pack);
    onProgress(index + 1, wanted.length);
  }
  return { done: wanted.length };
}

export const packReady = async (language: 'es' | 'en', store: PackStore = idbStore) => (await store.read(language)).length >= catalog(language).length;
export const removePack = (language: 'es' | 'en', store: PackStore = idbStore) => store.write(language, []);

/** The keys of the lines that announce a set of [theme]; [match] when the set is what was asked for. */
export function keysFor(theme: DjTheme, match: boolean): string[] {
  if (match || theme.type === 'request') return ['request', 'mix'];
  if (theme.type === 'mood') return [`mood:${String(theme.mood).toLowerCase()}`, 'mix'];
  if (theme.type === 'decade') return [`decade:${theme.decade}`, 'mix'];
  if (theme.type === 'genre') return [`genre:${normalize(theme.genre)}`, 'mix'];
  if (theme.type === 'discover') return ['mix'];
  return [theme.type, 'mix'];
}

const momentOf = (hour: number) => (hour >= 5 && hour <= 11 ? 'morning' : hour >= 12 && hour <= 18 ? 'afternoon' : hour >= 19 && hour <= 22 ? 'evening' : 'night');

const recent: string[] = [];

/** One line of the first of [keys] that has any, not one said lately. */
function pick(pack: PackLine[], keys: string[], rand: () => number): PackLine | null {
  for (const key of keys) {
    const options = pack.filter((l) => l.key === key);
    if (!options.length) continue;
    const fresh = options.filter((l) => !recent.includes(l.text));
    const from = fresh.length ? fresh : options;
    const chosen = from[Math.floor(rand() * from.length)]!;
    recent.push(chosen.text);
    while (recent.length > 6) recent.shift();
    return chosen;
  }
  return null;
}

/** What the DJ says from the pack: at the opening a greeting for the hour and then the set, otherwise the set. Null with no pack. */
export async function offlineClip(
  language: 'es' | 'en',
  theme: DjTheme,
  opts: { match: boolean; opening: boolean; hour: number; rand?: () => number; store?: PackStore },
): Promise<{ clip: Clip; text: string } | null> {
  const rand = opts.rand ?? Math.random;
  const pack = await (opts.store ?? idbStore).read(language);
  const set = pick(pack, keysFor(theme, opts.match), rand);
  if (!set) return null;
  const greet = opts.opening ? pick(pack, [`greet:${momentOf(opts.hour)}`], rand) : null;
  const parts = greet ? [greet, set] : [set];
  const pcm: Float32Array[] = [];
  for (const [i, part] of parts.entries()) {
    if (i) pcm.push(new Float32Array(SAMPLE_RATE / 5));
    pcm.push(decodePcm(new Uint8Array(await part.blob.arrayBuffer()).subarray(44)));
  }
  const samples = new Float32Array(pcm.reduce((n, a) => n + a.length, 0));
  pcm.reduce((at, a) => (samples.set(a, at), at + a.length), 0);
  return { clip: { blob: wavBlob(samples), durationMs: Math.round((samples.length * 1000) / SAMPLE_RATE), envelope: envelope(samples) }, text: parts.map((p) => p.text).join(' ') };
}
