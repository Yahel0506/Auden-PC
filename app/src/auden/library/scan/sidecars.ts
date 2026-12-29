import { notifyStores } from '../../db/notify';
import { parseLocalUri, rootUriPrefix } from '../../db/libraryDao';
import { openAudenDb, type TrackRow } from '../../db/schema';
import { sharesACredit, titleIdentity } from '../identity';
import { artKeyFromUrl, folderOf } from './diff';
import { fromPath } from './rows';

/** What is beside the songs of a folder: the files with their words. (Their pictures go with the scan: indexer.worker.ts.) */

/** The likeliest to be sung along to first: word by word, line by line, and only then the bare words. */
const KINDS = ['ttml', 'elrc', 'lrc', 'srt', 'vtt', 'txt'];
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const stemOf = (path: string): string => nameOf(path).replace(/\.[^.]+$/, '');
const kindOf = (path: string): number => KINDS.indexOf(nameOf(path).slice(nameOf(path).lastIndexOf('.') + 1).toLowerCase());
const plainStem = (path: string): string => stemOf(path).normalize('NFC').toLowerCase().trim();
const numberOf = (path: string): number | null => {
  const m = /^(?:\d{1,2}[-.])?(\d{1,3})(?=\s*[-._)]|\s)/.exec(stemOf(path));
  return m ? Number(m[1]) : null;
};

/**
 * The words of [song] among the files beside it: one of its own name, else one named as the song is, with or without the
 * artist and its place in the record ("Artist - Title.lrc" for "01 - Title.flac"). A live take's are not the studio's.
 */
export function lyricsFileOf(song: { relPath: string; title: string; artist: string }, files: readonly string[]): string | null {
  const first = (found: string[]): string | null => [...found].sort((a, b) => kindOf(a) - kindOf(b))[0] ?? null;
  const own = first(files.filter((f) => plainStem(f) === plainStem(song.relPath)));
  if (own) return own;
  const wanted = titleIdentity(song.title);
  if (!wanted.key) return null;
  const same = (title: string): boolean => {
    const is = titleIdentity(title);
    return is.key === wanted.key && is.versions.size === wanted.versions.size && [...is.versions].every((v) => wanted.versions.has(v));
  };
  return first(
    files.filter((f) => {
      const at = numberOf(f);
      const mine = numberOf(song.relPath);
      if (at !== null && mine !== null && at !== mine) return false;
      const bare = fromPath(nameOf(f)).title;
      if (same(bare) || same(stemOf(f))) return true;
      // "Artist - Title" or "Title - Artist".
      const parts = stemOf(f).replace(/^\d{1,3}\s*[-._)]+\s*/, '').split(/\s+[-–—]\s+/);
      return parts.length >= 2 && ((sharesACredit(parts[0]!, song.artist) && same(parts.slice(1).join(' - '))) || (sharesACredit(parts.at(-1)!, song.artist) && same(parts.slice(0, -1).join(' - '))));
    }),
  );
}

/** Writes on each song of a root the file with its words, as the folder is now. */
export async function attachLyrics(rootId: string, lyrics: Readonly<Record<string, readonly string[]>>): Promise<void> {
  const db = await openAudenDb();
  const tx = db.transaction('track', 'readwrite');
  const prefix = rootUriPrefix(rootId);
  let changed = false;
  for (let c = await tx.store.index('localUri').openCursor(IDBKeyRange.bound(prefix, prefix + '￿')); c; c = await c.continue()) {
    const row: TrackRow = c.value;
    const relPath = parseLocalUri(row.localUri!)?.relPath;
    if (!relPath) continue;
    const found = lyricsFileOf({ relPath, title: row.title, artist: row.artist }, lyrics[folderOf(relPath)] ?? []) ?? undefined;
    if (found === row.lyricsPath) continue;
    const { lyricsPath: _old, ...rest } = row;
    void _old;
    await c.update(found ? { ...rest, lyricsPath: found } : rest);
    changed = true;
  }
  await tx.done;
  if (changed) notifyStores('track');
}

/** Covers kept by a scan that no song, list or month of listening shows any more. The lists' own are theirs to drop. */
export async function tidyCovers(): Promise<number> {
  const db = await openAudenDb();
  const tx = db.transaction(['track', 'playlist', 'listening', 'local_art'], 'readwrite');
  const used = new Set<string>();
  const use = (url: string | null | undefined) => {
    const key = artKeyFromUrl(url);
    if (key) used.add(key);
  };
  for (const row of await tx.objectStore('track').getAll()) use(row.thumbnailUrl);
  for (const p of await tx.objectStore('playlist').getAll()) use(p.coverUrl);
  for (const month of await tx.objectStore('listening').getAll()) for (const e of [...month.tracks, ...month.artists, ...month.albums]) use(e.art);
  let gone = 0;
  for (const key of await tx.objectStore('local_art').getAllKeys()) {
    if (used.has(key) || !/^(album|folder|cover|picture):/.test(key)) continue;
    await tx.objectStore('local_art').delete(key);
    gone++;
  }
  await tx.done;
  if (gone) notifyStores('local_art');
  return gone;
}

