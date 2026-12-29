import { newTrack } from '../../db/dao';
import { localUriOf } from '../../db/libraryDao';
import { TrackOrigin, type TrackRow } from '../../db/schema';
import { extractYoutubeId } from '../youtubeIdInName';
import { titleIdentity } from '../identity';
import { artUrlOf, folderOf } from './diff';
import type { ScanEntry } from './protocol';

export { folderOf } from './diff';

export const UNKNOWN_ARTIST = 'Unknown Artist';

/** "Artist - Title [id].m4a" → "Artist - Title": a file's name without extension or the YouTube id suffix. */
export function titleFromFileName(relPath: string): string {
  const name = relPath.slice(relPath.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  const base = (dot > 0 ? name.slice(0, dot) : name).replace(/\s*\[[A-Za-z0-9_-]{11}\]\s*$/, '');
  return base.trim() || name;
}

/** One record on several discs: the folder says which, not what the record is. */
const DISC_FOLDER = /^(cd|dis[ck]|disco|vol(ume|umen)?|lado|side)[\s._-]*[\da-z]{1,3}$/i;
/** "01 - ", "1. ", "1-03 ", "07 ": a place in the record. Not "7 rings" nor "99 Luftballons", which have nothing after the number. */
const TRACK_NUMBER = /^(?:\d{1,2}[-.]\d{2}\s*[-._)]*\s+|(?:\d{1,2}[-.])?\d{1,3}\s*[-._)]+\s*|0\d\s+)(?=\S)/;

/**
 * What a file with no tags is by where it is: "Artist/Album/01 - Title.flac", or "Artist - Title.flac" anywhere. Null
 * where the path does not say.
 */
export function fromPath(relPath: string): { title: string; artist: string | null; album: string | null } {
  const folders = relPath.split('/').slice(0, -1);
  while (folders.length && DISC_FOLDER.test(folders.at(-1)!)) folders.pop();
  const [artistFolder, album] = folders.length >= 2 ? folders.slice(-2) : [null, null];
  const name = titleFromFileName(relPath);
  const bare = name.replace(TRACK_NUMBER, '');
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(bare);
  // "Song - En vivo" has a dash too: before it is an artist only when what follows is a name of its own.
  if (dash && (artistFolder ? sameName(dash[1]!, artistFolder) : titleIdentity(bare).key !== titleIdentity(dash[1]!).key)) {
    return { title: dash[2]!, artist: artistFolder ?? dash[1]!, album: album ?? null };
  }
  return { title: bare, artist: artistFolder ?? null, album: album ?? null };
}
const sameName = (a: string, b: string): boolean => titleIdentity(a).key === titleIdentity(b).key;

/**
 * The row for a scanned file. A changed file keeps what the index learned about it (id, when it was added,
 * its YouTube id and identification) so `auden:local:<id>` stays stable and a re-index never forgets a match.
 */
export function rowFromEntry(rootId: string, entry: ScanEntry, existing?: TrackRow): TrackRow {
  const tags = entry.tags;
  const localUri = localUriOf(rootId, entry.relPath);
  const durationMs = tags?.durationSec ? Math.round(tags.durationSec * 1000) : null;
  const path = fromPath(entry.relPath);
  const fresh = newTrack({
    title: tags?.title?.trim() || path.title,
    artist: tags?.artist?.trim() || tags?.albumArtist?.trim() || path.artist || UNKNOWN_ARTIST,
    localUri,
    path: entry.relPath,
    album: tags?.album?.trim() || path.album,
    albumArtist: tags?.albumArtist?.trim() || null,
    genre: tags?.genre?.trim() || null,
    year: tags?.year && tags.year > 0 ? tags.year : null,
    trackNumber: tags?.trackNumber && tags.trackNumber > 0 ? tags.trackNumber : null,
    discNumber: tags?.discNumber && tags.discNumber > 0 ? tags.discNumber : null,
    durationMs,
    durationText: durationMs ? formatDuration(durationMs / 1000) : null,
    folder: folderOf(entry.relPath),
    sizeBytes: entry.size,
    modifiedAt: entry.modifiedAt,
    thumbnailUrl: entry.artKey ? artUrlOf(entry.artKey) : null,
    origin: TrackOrigin.LOCAL,
  });
  if (!existing) return fresh;
  return {
    ...fresh,
    id: existing.id,
    addedAt: existing.addedAt,
    // A song that is on YouTube Music too keeps the cover it has there, as on the phone.
    ...(existing.videoId && existing.thumbnailUrl?.startsWith('http') && { thumbnailUrl: existing.thumbnailUrl }),
    ...(existing.androidFile && { androidFile: existing.androidFile }),
    videoId: existing.videoId,
    spotifyId: existing.spotifyId,
    isrc: existing.isrc,
    artistId: existing.artistId,
    albumId: existing.albumId,
    origin: existing.origin,
    identStatus: existing.identStatus,
    identSource: existing.identSource,
    suggestedVideoId: existing.suggestedVideoId,
    suggestedTitle: existing.suggestedTitle,
    suggestedArtist: existing.suggestedArtist,
    identifiedAt: existing.identifiedAt,
    rejectedVideoIds: existing.rejectedVideoIds,
  };
}

export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/** A YouTube id written into the file's name settles identification before any search (Android: stage 1). */
export function idFromEntry(entry: ScanEntry): string | null {
  return extractYoutubeId(entry.relPath.slice(entry.relPath.lastIndexOf('/') + 1));
}
