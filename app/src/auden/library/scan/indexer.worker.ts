/// <reference lib="webworker" />
import { parseBlob, selectCover } from 'music-metadata';
import { folderCovers, folderOf, isAudioName, needsParse, type FolderSong } from './diff';
import type { ParsedTags, ScanArt, ScanEntry, ScanMessage, ScanRequest, SongCover } from './protocol';

/**
 * Walks a folder and reads tags for the files that are new or changed. It never writes to the database
 * and never asks for permission (no user gesture here): the page does both. Cancelling is a message.
 */

const BATCH = 25;
const PROGRESS_MS = 250;
const MAX_COVER_PX = 480;
const cancelled = new Set<number>();

self.onmessage = (event: MessageEvent<ScanRequest | { type: 'cancel'; scanId: number }>) => {
  const msg = event.data;
  if (msg.type === 'cancel') cancelled.add(msg.scanId);
  else {
    // An unexpected failure must still end the scan, or the page waits (and holds the scan lock) forever.
    scan(msg).catch((error: unknown) =>
      post({ type: 'done', scanId: msg.scanId, seen: [], complete: false, errors: [error instanceof Error ? error.message : String(error)] }),
    );
  }
};

function post(message: ScanMessage): void {
  (self as unknown as Worker).postMessage(message);
}

interface Found {
  relPath: string;
  file: () => Promise<File>;
  /** Known without reading the file, when the source has the File already. */
  stat?: { size: number; modifiedAt: number };
}

async function* walk(handle: FileSystemDirectoryHandle, prefix: string, errors: string[]): AsyncGenerator<Found> {
  try {
    // entries() is in the File System Access spec; lib.dom in this TS version may not type it.
    const iterator = (handle as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries();
    for await (const [name, child] of iterator) {
      // A name the browser can't tell comes empty, and leads back to this same folder.
      if (!name) {
        errors.push(`${prefix || '/'}: no name`);
        continue;
      }
      if (child.kind === 'directory') {
        yield* walk(child as FileSystemDirectoryHandle, prefix + name + '/', errors);
      } else if (isAudioName(name)) {
        const fileHandle = child as FileSystemFileHandle;
        yield { relPath: prefix + name, file: () => fileHandle.getFile() };
      }
    }
  } catch (error) {
    errors.push(`${prefix || '/'}: ${error instanceof Error ? error.name : String(error)}`);
  }
}

/** What reading tags needs of a file that is at [url]: any piece of it. Asked for in pieces of 256 KB, since tags are read a few bytes at a time. */
function remoteFile(url: string, size: number, modifiedAt: number): File {
  const PIECE = 256 * 1024;
  let from = 0;
  let held = new Uint8Array(0);
  const read = async (start: number, end: number): Promise<ArrayBuffer> => {
    if (start < from || end > from + held.length) {
      const last = Math.min(size, Math.max(end, start + PIECE)) - 1;
      const response = await fetch(url, { headers: { Range: `bytes=${start}-${last}` } });
      if (!response.ok) throw new DOMException(`${response.status}`, 'NotReadableError');
      held = new Uint8Array(await response.arrayBuffer());
      from = start;
    }
    return held.slice(start - from, end - from).buffer;
  };
  const slice = (start = 0, end = size) => ({ arrayBuffer: () => (end > start ? read(start, Math.min(end, size)) : Promise.resolve(new ArrayBuffer(0))) });
  return { size, lastModified: modifiedAt, type: '', slice } as unknown as File;
}

async function* fromUrls(files: Array<{ relPath: string; url: string; size: number; modifiedAt: number }>): AsyncGenerator<Found> {
  for (const { relPath, url, size, modifiedAt } of files) yield { relPath, file: () => Promise.resolve(remoteFile(url, size, modifiedAt)), stat: { size, modifiedAt } };
}

async function* fromFiles(files: Array<{ relPath: string; file: File }>): AsyncGenerator<Found> {
  for (const { relPath, file } of files) {
    if (!isAudioName(file.name)) continue;
    yield { relPath, file: () => Promise.resolve(file), stat: { size: file.size, modifiedAt: file.lastModified } };
  }
}

async function scan(req: ScanRequest): Promise<void> {
  const known = new Map(req.known.map((k) => [k.relPath, k]));
  const seen: string[] = [];
  const errors: string[] = [];
  const postedArt = new Set<string>();
  let entries: ScanEntry[] = [];
  let art: ScanArt[] = [];
  let recovered: SongCover[] = [];
  let parsed = 0;
  const flush = () => {
    if (entries.length || recovered.length) post({ type: 'batch', scanId: req.scanId, entries, art, covers: recovered });
    entries = [];
    art = [];
    recovered = [];
    progress();
  };
  // Listed first (names only, quick even on a big folder), so the listener sees how much there is to read.
  const source = req.source.kind === 'dir' ? walk(req.source.handle, '', errors) : req.source.kind === 'urls' ? fromUrls(req.source.files) : fromFiles(req.source.files);
  const covers = req.source.kind === 'urls' ? req.source.covers : {};
  if (req.source.kind === 'urls') errors.push(...req.source.errors);
  const files: Found[] = [];
  let total: number | null = null;
  let told = 0;
  const progress = () => {
    told = Date.now();
    post({ type: 'progress', scanId: req.scanId, found: files.length, total, seen: seen.length, parsed });
  };
  const stopped = () => {
    if (!cancelled.delete(req.scanId)) return false;
    // A cancelled walk is incomplete by definition: nothing may be removed because of it.
    post({ type: 'done', scanId: req.scanId, seen, complete: false, cancelled: true, errors: [] });
    return true;
  };
  for await (const found of source) {
    if (stopped()) return;
    files.push(found);
    if (Date.now() - told > PROGRESS_MS) progress();
  }
  total = files.length;
  progress();
  // Folder by folder: the picture a song shows depends on the others it is with.
  const folders = new Map<string, Found[]>();
  for (const found of files) {
    const folder = folderOf(found.relPath);
    const list = folders.get(folder);
    if (list) list.push(found);
    else folders.set(folder, [found]);
  }
  for (const [folder, songs] of folders) {
    const beside = covers[folder];
    /** The pictures inside the songs of this folder, until it is known which are shown. */
    const inside = new Map<string, { bytes: ArrayBuffer; mime: string }>();
    const read: FolderSong[] = [];
    /** What each song was last said to show. */
    const said = new Map<string, string | null>();
    let besideRead: boolean | null = null;
    /** Sends the picture under [key] once, and says whether there is one. */
    const send = async (key: string): Promise<boolean> => {
      if (postedArt.has(key)) return true;
      const cover = key === beside?.key ? await coverAt(beside.url) : inside.get(key);
      if (cover) {
        postedArt.add(key);
        art.push({ key, bytes: cover.bytes, mime: cover.mime });
      }
      return !!cover;
    };
    for (const found of songs) {
      if (stopped()) return;
      seen.push(found.relPath);
      const before = known.get(found.relPath);
      try {
        const file = await found.file();
        const size = found.stat?.size ?? file.size;
        const modifiedAt = found.stat?.modifiedAt ?? file.lastModified;
        // One that showed the folder's picture, and the folder has none now: its own is asked for again.
        const lost = !beside && !!before?.artKey?.startsWith('cover:');
        if (before && !lost && !req.reread && !needsParse(before, size, modifiedAt)) {
          read.push({ relPath: found.relPath, album: before.album, ownArt: before.artKey?.startsWith('cover:') ? null : before.artKey });
          said.set(found.relPath, before.artKey);
          continue;
        }
        const { tags, cover: own } = await readTags(file);
        const ownArt = own && (await keyOfPicture(own.bytes));
        if (own && ownArt) inside.set(ownArt, own);
        read.push({ relPath: found.relPath, album: tags?.album ?? null, ownArt });
        // As it looks so far; the end of the folder has the last word.
        if (beside && besideRead === null) besideRead = await send(beside.key);
        const artKey = folderCovers(read, besideRead ? beside!.key : null).at(-1)!.artKey;
        if (artKey) await send(artKey);
        said.set(found.relPath, artKey);
        entries.push({ relPath: found.relPath, size, modifiedAt, tags, artKey });
        parsed++;
      } catch (error) {
        // A file that cannot be read (changed under us, NotReadableError) is skipped, and the walk is not complete.
        errors.push(`${found.relPath}: ${error instanceof Error ? error.name : String(error)}`);
      }
      if (entries.length >= BATCH) flush();
      else if (Date.now() - told > PROGRESS_MS) progress();
    }
    // The songs that were as they were, in a folder with a new picture; and what the last song of a folder told of the first.
    const changed = beside && read.some((s) => said.get(s.relPath) !== beside.key);
    if (changed && besideRead === null) besideRead = await send(beside.key);
    const besideKey = beside && besideRead !== false ? beside.key : null;
    for (const cover of folderCovers(read, besideKey)) {
      if (cover.artKey === said.get(cover.relPath)) continue;
      if (cover.artKey) await send(cover.artKey);
      recovered.push(cover);
    }
    if (entries.length + recovered.length >= BATCH) flush();
  }
  flush();
  post({ type: 'done', scanId: req.scanId, seen, complete: errors.length === 0, errors });
}

/** The same picture inside every song of a record is kept once; another one is never taken for it. */
async function keyOfPicture(bytes: ArrayBuffer): Promise<string> {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return `picture:${[...sum.subarray(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** Who sings it. Several ARTIST tags are several names, and one of them may be all that the plain field holds. */
function artistOf(artist: string | undefined, artists: readonly string[] | undefined): string | null {
  const names = [...new Set((artists ?? []).map((a) => a.trim()).filter(Boolean))];
  return names.length > 1 && !names.every((name) => artist?.includes(name)) ? names.join(', ') : (artist?.trim() || names.join(', ') || null);
}

async function readTags(file: File): Promise<{ tags: ParsedTags | null; cover: { bytes: ArrayBuffer; mime: string } | null }> {
  try {
    const meta = await parseBlob(file, { skipPostHeaders: true });
    const { common, format } = meta;
    const tags: ParsedTags = {
      title: common.title ?? null,
      artist: artistOf(common.artist, common.artists),
      album: common.album ?? null,
      albumArtist: common.albumartist ?? null,
      genre: common.genre?.[0] ?? null,
      year: common.year ?? null,
      trackNumber: common.track?.no ?? null,
      discNumber: common.disk?.no ?? null,
      durationSec: format.duration ?? null,
    };
    // The front of the record, not its back nor a photo of the band.
    const picture = selectCover(common.picture);
    const cover = picture ? await shrinkCover(picture.data, picture.format) : null;
    return { tags, cover };
  } catch {
    // Unreadable tags still leave a playable file: it is indexed under its file name.
    return { tags: null, cover: null };
  }
}

async function coverAt(url: string | undefined): Promise<{ bytes: ArrayBuffer; mime: string } | null> {
  if (!url) return null;
  try {
    const response = await fetch(url);
    return response.ok ? await shrinkCover(new Uint8Array(await response.arrayBuffer()), response.headers.get('content-type') ?? 'image/jpeg') : null;
  } catch {
    return null;
  }
}

/** ≤480 px JPEG when the browser can decode it in a Worker; otherwise the original if it is small, else none. */
async function shrinkCover(data: Uint8Array, mime: string): Promise<{ bytes: ArrayBuffer; mime: string } | null> {
  const copy = data.slice().buffer as ArrayBuffer;
  try {
    const bitmap = await createImageBitmap(new Blob([copy], { type: mime }));
    const scale = Math.min(1, MAX_COVER_PX / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
    return { bytes: await blob.arrayBuffer(), mime: 'image/jpeg' };
  } catch {
    return copy.byteLength <= 150_000 ? { bytes: copy, mime } : null;
  }
}
