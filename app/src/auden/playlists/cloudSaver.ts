import { t as translateUi } from '@/auden/backup/ui/i18n';
import type { ArtistRef, Track } from '@/data/music/types';
import { YouTubeBlockedError } from '@/playback/youtube/blocked';
import { matchAll } from './matchAll';
import { EmptySourceError, saveFromSource, type SaveResult } from './store';

/**
 * Saving a YouTube Music or Spotify list as a copy on this device (Android CloudSaver), and re-saving it later (the
 * sync): the same call, because a re-save finds the copy by its source id. Nothing here ever writes to either service.
 */

export const SPOTIFY_SOURCE = 'spotify:playlist:';

/** The copy's key: a browse id without YouTube's "VL" prefix, or `spotify:playlist:<id>`. */
export const youtubeSourceId = (browseId: string): string => browseId.replace(/^VL/, '');
export const spotifySourceId = (playlistId: string): string => `${SPOTIFY_SOURCE}${playlistId}`;
export const isSpotifySource = (sourceId: string): boolean => sourceId.startsWith(SPOTIFY_SOURCE);
const isAlbumPage = (id: string): boolean => id.startsWith('MPREb');
const isAlbumId = (id: string): boolean => isAlbumPage(id) || id.startsWith('OLAK');

export interface CloudDeps<S extends { id: string } = { id: string }> {
  /** A playlist's songs (all pages) with its title and cover; an album's too, with who it is by. */
  youtube: (browseId: string, onRead?: (soFar: number) => void) => Promise<{ title: string; thumbnail: string | null; tracks: Track[]; artists?: ArtistRef[] }>;
  spotify: {
    /** Every track of the playlist, how many the original lists, and whether the read reached the end. */
    tracks: (playlistId: string, options?: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void }) => Promise<{ items: S[]; complete: boolean; cover?: string | null }>;
    /** The YouTube Music song for one Spotify track; null when none. Throws when the search itself failed. */
    match: (item: S, index: number) => Promise<Track | null>;
  };
}

/**
 * What a save made, or why it could not. A Spotify save also says how many songs matched, which did not (by name), and
 * how many could not be looked for at all.
 */
export type SaveOutcome = (SaveResult & { unmatched: number; matched?: number; missing?: string[]; unsearched?: number }) | { failed: string };

/** Where a save is: reading the original, then looking its songs up. `total` is 0 while it is not known. */
export interface SaveProgress {
  stage: 'reading' | 'matching';
  done: number;
  total: number;
}
export interface SaveOptions {
  signal?: AbortSignal;
  onProgress?: (progress: SaveProgress) => void;
  /** Part of something that shows its own progress (a transfer): no line of its own on the job banner. */
  quiet?: boolean;
}

/** A Spotify track as the saver names it on a list of songs that matched nothing. */
type SpotifyLabelled = { id: string; title?: string; artist?: string };
const labelOf = (item: SpotifyLabelled): string => [item.title, item.artist].filter((s): s is string => !!s && s.trim() !== '').join(' · ');

/** Saves (or re-saves) a YouTube Music playlist or album. Add-only on re-save. */
export async function saveYouTubeList(deps: Pick<CloudDeps, 'youtube'>, browseId: string, hint?: { title?: string; thumbnail?: string | null }, { signal, onProgress }: SaveOptions = {}): Promise<SaveOutcome> {
  try {
    const list = await deps.youtube(browseId, (done) => onProgress?.({ stage: 'reading', done, total: 0 }));
    signal?.throwIfAborted();
    const album = isAlbumId(youtubeSourceId(browseId));
    // An album's rows leave out what its header says (artist, cover). Without the artist a song already in the copy
    // is not recognised when YouTube answers with its other video id, and the sync would add it twice.
    const tracks = !album
      ? list.tracks
      : list.tracks.map((t) => ({
          ...t,
          album: t.album ?? { name: list.title, id: isAlbumPage(youtubeSourceId(browseId)) ? youtubeSourceId(browseId) : null },
          artists: t.artists.length ? t.artists : (list.artists ?? []),
          thumbnail: t.thumbnail ?? list.thumbnail,
        }));
    const r = await saveFromSource({
      sourceId: youtubeSourceId(browseId),
      title: hint?.title || list.title,
      tracks,
      coverUrl: list.thumbnail ?? hint?.thumbnail ?? null,
    });
    return { ...r, unmatched: 0 };
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error('Auden playlist save failed', error);
    return { failed: error instanceof YouTubeBlockedError ? translateUi('playlists_cloud_saver.search_limited') : error instanceof EmptySourceError ? translateUi('playlists_cloud_saver.nothing_to_save') : translateUi('playlists_cloud_saver.save_failed') };
  }
}

/**
 * Saves (or re-saves) a Spotify playlist: every track is matched to YouTube Music (4 at a time). The re-save removes
 * songs the playlist no longer lists, but only after a complete read with at least one match (see reconcile.ts).
 */
export async function saveSpotifyPlaylist<S extends SpotifyLabelled>(deps: CloudDeps<S>, playlistId: string, hint?: { title?: string; cover?: string | null }, { signal, onProgress }: SaveOptions = {}): Promise<SaveOutcome> {
  try {
    const source = await deps.spotify.tracks(playlistId, { signal, onProgress: (done, total) => onProgress?.({ stage: 'reading', done, total }) });
    const matches = await matchAll(source.items, (item, i) => deps.spotify.match(item, i), { signal, onProgress: (done, total) => onProgress?.({ stage: 'matching', done, total }) });
    signal?.throwIfAborted();
    const found = matches.found.flatMap((track, i) => (track ? [{ id: source.items[i]!.id, track }] : []));
    const r = await saveFromSource({
      sourceId: spotifySourceId(playlistId),
      title: hint?.title || 'Spotify Playlist',
      tracks: found.map((m) => m.track),
      spotifyIds: found.map((m) => m.id),
      listedSpotifyIds: source.items.map((i) => i.id),
      complete: source.complete,
      coverUrl: source.cover ?? hint?.cover ?? null,
    });
    const missing = source.items.filter((_, i) => matches.found[i] === null && !matches.failed.has(i));
    return { ...r, unmatched: missing.length + matches.failed.size, matched: found.length, missing: missing.map(labelOf), unsearched: matches.failed.size };
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error('Auden Spotify playlist save failed', error);
    return { failed: error instanceof YouTubeBlockedError ? translateUi('playlists_cloud_saver.search_limited') : error instanceof EmptySourceError ? translateUi('playlists_cloud_saver.no_songs_matched') : translateUi('playlists_cloud_saver.save_failed') };
  }
}

/** Re-saves whichever copy this is, by its source id. */
export function resaveCopy<S extends { id: string }>(deps: CloudDeps<S>, sourceId: string, title?: string, options?: SaveOptions): Promise<SaveOutcome> {
  return isSpotifySource(sourceId)
    ? saveSpotifyPlaylist(deps, sourceId.slice(SPOTIFY_SOURCE.length), { title }, options)
    : saveYouTubeList(deps, isAlbumId(sourceId) ? sourceId : `VL${sourceId}`, { title }, options);
}
