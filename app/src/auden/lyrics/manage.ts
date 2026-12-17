import type { LyricsResult } from '@/lyrics/repository';
import type { LyricsSourceId } from '@/lyrics/sources';
import { localTrackId } from '@/playback/source';
import { tracks } from '../db/dao';
import type { TrackRow } from '../db/schema';
import { parseDurationText } from '../library/identity';
import { splitArtists } from '../library/artistSplit';
import type { BatchSong } from './batch';
import { exportLrc } from './actions';
import { effectiveOffset } from './offset';
import { fromStoredProvider, storedProviderLabel } from './names';
import { listAllPrefs, listAllVariants } from './store';
import { variantToResult } from './variant';

/**
 * The lyrics management screen's data: every saved variant across the library, the library's songs as a
 * batch's input, and the LRC export of one saved variant. Keys follow lyricsKeyFor: a YouTube song by its
 * videoId, a file on this device by its localUri when no YouTube id is linked.
 */

/** One song of the library as the lyrics code addresses it. */
export interface LibrarySong extends BatchSong {
  /** The saved-lyrics key (lyricsKeyFor): the videoId, or the localUri of a file with no YouTube id. */
  songKey: string;
}

/** A library row as a song; null for a row that cannot be addressed (no id, no videoId, no file). */
export function songOfRow(row: TrackRow): LibrarySong | null {
  if (row.id == null) return null;
  const songKey = row.videoId ?? row.localUri;
  if (!songKey) return null;
  const videoId = row.videoId ?? localTrackId(row.id);
  const names = splitArtists(row.artist);
  return {
    songKey,
    videoId,
    title: row.title,
    artist: names.length ? names.join(', ') : row.artist,
    album: row.album || null,
    durationSec: row.durationMs ? row.durationMs / 1000 : parseDurationText(row.durationText),
    source: row.videoId ? 'youtube' : 'local',
  };
}

/** Every song of the library, for "Get lyrics for the library". */
export async function libraryBatchSongs(): Promise<BatchSong[]> {
  const songs: BatchSong[] = [];
  for (const row of await tracks.all()) {
    const song = songOfRow(row);
    if (song) songs.push(song);
  }
  return songs;
}

export interface SavedLyricsItem {
  songKey: string;
  /** The id the song plays under: what the variant actions address. */
  videoId: string;
  title: string;
  artist: string;
  /** The stored provider name, and its label. */
  provider: string;
  label: string;
  /** The web source id, or null for a provider the web does not know (kept, but not switchable). */
  id: LyricsSourceId | null;
  /** Null when the saved text cannot be read. */
  result: LyricsResult | null;
  fetchedAt: number;
  /** Whether the song is in the library (a saved song that is not has no title: its key is shown instead). */
  inLibrary: boolean;
  /** The song's chosen provider is this one. */
  inUse: boolean;
  /** The song's own offset; null when it follows the global one. */
  offsetMs: number | null;
  /** Bytes of the saved text. */
  bytes: number;
}

export interface SavedLyricsLibrary {
  items: SavedLyricsItem[];
  bytes: number;
}

/** Every saved variant of the library, sorted by song then provider, with the total size of the text. */
export async function savedLyricsLibrary(): Promise<SavedLyricsLibrary> {
  const [rows, variants, prefs] = await Promise.all([tracks.all(), listAllVariants(), listAllPrefs()]);
  const songs = new Map<string, LibrarySong>();
  for (const row of rows) {
    const song = songOfRow(row);
    if (song && !songs.has(song.songKey)) songs.set(song.songKey, song);
  }
  const prefOf = new Map(prefs.map((p) => [p.songKey, p] as const));
  const encoder = new TextEncoder();
  let bytes = 0;
  const items = variants.map<SavedLyricsItem>((v) => {
    const song = songs.get(v.songKey);
    const size = encoder.encode(v.content).length;
    bytes += size;
    const pref = prefOf.get(v.songKey);
    const id = fromStoredProvider(v.provider);
    return {
      songKey: v.songKey,
      videoId: song?.videoId ?? v.songKey,
      title: song?.title ?? v.songKey,
      artist: song?.artist ?? '',
      provider: v.provider,
      label: storedProviderLabel(v.provider),
      id,
      result: variantToResult(v),
      fetchedAt: v.fetchedAt,
      inLibrary: !!song,
      inUse: pref?.activeProvider === v.provider,
      offsetMs: pref?.offsetMs ?? null,
      bytes: size,
    };
  });
  items.sort((a, b) => a.title.localeCompare(b.title) || a.label.localeCompare(b.label));
  return { items, bytes };
}

/** Downloads one saved variant as an .lrc file, with the offset that song plays with. */
export function exportSavedLrc(item: SavedLyricsItem, globalOffsetMs: number): boolean {
  if (!item.result) return false;
  exportLrc(item.result, { title: item.title, artist: item.artist }, effectiveOffset(item.offsetMs, globalOffsetMs));
  return true;
}
