import { decodeText, MAX_LYRICS_BYTES, parseLyricsFile } from '@/lyrics/file';
import { toResult, type LyricsResult } from '@/lyrics/repository';
import type { Track } from '@/data/music/types';
import { libraryRoots } from '../db/libraryDao';
import { linksOf } from '../library/linkIndex';
import { isUsable, musicUrl } from '../library/roots';

/** The words the listener brings: a file they choose for a song, and the one that is beside it in their folder of music. */

/** Why a chosen file was not taken. */
export class NoLyricsInFileError extends Error {
  constructor() {
    super('no lyrics in the file');
    this.name = 'NoLyricsInFileError';
  }
}

/** Reads [file] as words. Throws [NoLyricsInFileError] for one with none, or that is no text. */
export async function readLyricsFile(file: Blob): Promise<LyricsResult> {
  const parsed = file.size <= MAX_LYRICS_BYTES ? parseLyricsFile(decodeText(await file.arrayBuffer())) : null;
  if (!parsed) throw new NoLyricsInFileError();
  return toResult('own', parsed);
}

/** Where the words beside the song's file are, if its folder can be read now. */
export function lyricsBeside(track: Track): { rootId: string; path: string } | null {
  for (const { rootId, row } of linksOf(track)) if (row.lyricsPath && isUsable(rootId)) return { rootId, path: row.lyricsPath };
  return null;
}

/** The words beside the song's file, as they are in it now. Null when they can't be read or there are none. */
export async function readLyricsBeside({ rootId, path }: { rootId: string; path: string }): Promise<LyricsResult | null> {
  const root = await libraryRoots.get(rootId);
  if (root?.kind !== 'path' || !root.folderId) return null;
  const response = await fetch(musicUrl(root.folderId, path), { cache: 'no-store' });
  if (!response.ok) return null;
  const parsed = parseLyricsFile(decodeText(await response.arrayBuffer()));
  return parsed && toResult('folder', parsed);
}
