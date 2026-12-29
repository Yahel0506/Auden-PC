import { normalizeKey } from '../identity';
import type { SongCover } from './protocol';

/** The incremental part of indexing, free of I/O so it can be tested: what to parse, and what is gone. */

export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'wav', 'weba', 'webm', 'm4b', 'wma', 'aif', 'aiff', 'alac', 'mka'];

export function isAudioName(name: string): boolean {
  const dot = name.lastIndexOf('.');
  return dot > 0 && AUDIO_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase());
}

export interface KnownFile {
  size: number;
  modifiedAt: number;
}

/** Parse a file when it is new, or its size or modified time moved (Android: modifiedAt or sizeBytes differ). */
export function needsParse(known: KnownFile | undefined, size: number, modifiedAt: number): boolean {
  return !known || known.size !== size || known.modifiedAt !== modifiedAt;
}

/**
 * Which known paths are gone. Only a *complete* walk may say so: a folder that threw mid-walk (renamed,
 * a removable drive, permission lost) looks exactly like a folder with no files in it, and deleting the
 * library on that evidence would be the worst possible failure. An empty walk of a root that had files
 * is treated the same way (Android: "scan returned no files").
 */
export function planGone(knownPaths: Iterable<string>, seen: Iterable<string>, complete: boolean): string[] {
  if (!complete) return [];
  const present = new Set(seen);
  const known = [...knownPaths];
  if (present.size === 0 && known.length > 0) return [];
  return known.filter((path) => !present.has(path));
}

/** `Music/Rock/a.mp3` for a File picked with webkitdirectory, relative to the picked folder (drops its own name). */
export function relPathOf(webkitRelativePath: string): { root: string; relPath: string } | null {
  const parts = webkitRelativePath.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  return { root: parts[0]!, relPath: parts.slice(1).join('/') };
}

/** `a/b/c.mp3` → `a/b`; a file at the root has an empty folder. */
export function folderOf(relPath: string): string {
  const slash = relPath.lastIndexOf('/');
  return slash < 0 ? '' : relPath.slice(0, slash);
}

/** How much of a file this app reads. Raised when it reads more, so what was indexed before is read again, once. */
export const SCAN_VERSION = 2;

/** What the picture beside the songs of a folder is kept under; another when the picture is changed. */
export const folderArtKey = (rootId: string, picture: { relPath: string; modifiedAt: number }): string => `cover:${rootId}/${picture.relPath}@${picture.modifiedAt}`;

/** A song of a folder: the album its tags say, and the picture inside it, if any. */
export interface FolderSong {
  relPath: string;
  album: string | null;
  ownArt: string | null;
}

/**
 * The picture each song of one folder shows. A folder that is a record shows the picture beside its songs, whatever they
 * carry inside; one that mixes records says nothing of any of them, so each song keeps its own and only those with none
 * take the folder's. A song with no picture at all takes the one of another song of its album there.
 *
 * It was kept by album and artist before: "Weezer (Blue Album)" and "Weezer (Green Album)", a deluxe edition, or every
 * song with no album tag of a folder, then all showed whichever picture was read last.
 */
export function folderCovers(songs: readonly FolderSong[], beside: string | null): SongCover[] {
  const albums = new Set(songs.map((s) => normalizeKey(s.album ?? '')).filter(Boolean));
  if (beside && albums.size <= 1) return songs.map((s) => ({ relPath: s.relPath, artKey: beside }));
  const ofAlbum = new Map<string, string>();
  for (const s of songs) if (s.album && s.ownArt && !ofAlbum.has(s.album)) ofAlbum.set(s.album, s.ownArt);
  return songs.map((s) => ({ relPath: s.relPath, artKey: s.ownArt ?? (s.album ? ofAlbum.get(s.album) : undefined) ?? beside }));
}

/** Rows keep a cover as `auden-art://<key>` (Android keeps a URL there); the UI turns it into a blob: URL (library/art.ts). */
export const ART_SCHEME = 'auden-art://';
export const artUrlOf = (key: string): string => ART_SCHEME + encodeURIComponent(key);
export function artKeyFromUrl(url: string | null | undefined): string | null {
  if (!url || !url.startsWith(ART_SCHEME)) return null;
  try {
    return decodeURIComponent(url.slice(ART_SCHEME.length));
  } catch {
    return null;
  }
}

/**
 * Whether a walk of a root that has no folder handle (Firefox: a picked folder) is plausibly the same folder
 * the index came from. Without a handle only the folder's name ties a pick to a root, and another folder
 * called "Music" would otherwise read as a library whose every song vanished. No shared path at all, or fewer
 * than half of the known ones, means: don't remove anything because of this pick.
 */
export function plausiblySameFolder(knownPaths: readonly string[], seen: Iterable<string>): boolean {
  if (knownPaths.length === 0) return true;
  const present = new Set(seen);
  const shared = knownPaths.filter((p) => present.has(p)).length;
  return shared > 0 && shared * 2 >= knownPaths.length;
}
