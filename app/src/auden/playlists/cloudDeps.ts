import { fetchAlbum, fetchPlaylist } from '@/data/music/api';
import { fetchSpotifyPlaylistInfo, fetchSpotifyTracks } from '@/data/spotify/api';
import { resolveSpotifyTrack } from '@/data/spotify/matches';
import type { Track } from '@/data/music/types';
import type { CloudDeps } from './cloudSaver';

type SpotifyTrackLike = Awaited<ReturnType<typeof fetchSpotifyTracks>>[number];

/** The real readers: YouTube Music through the in-page client, Spotify through the extension. Read-only. */
export const cloudDeps: CloudDeps<SpotifyTrackLike> = {
  async youtube(browseId, onRead) {
    if (/^(MPREb|OLAK)/.test(browseId.replace(/^VL/, ''))) {
      const album = await fetchAlbum(browseId.replace(/^VL/, ''));
      return { title: album.title, thumbnail: album.thumbnail, tracks: album.tracks, artists: album.artists };
    }
    const { page, more } = await fetchPlaylist(browseId);
    const tracks: Track[] = [...page.tracks];
    onRead?.(tracks.length);
    // A page limit: a continuation that never ends must not leave "Saving…" spinning forever.
    for (let next = more, pages = 0; next && pages < 500; pages++) {
      const paged = await next();
      tracks.push(...paged.data);
      onRead?.(tracks.length);
      next = paged.next;
    }
    return { title: page.title, thumbnail: page.thumbnail, tracks };
  },
  spotify: {
    async tracks(playlistId, { signal, onProgress } = {}) {
      let reached = 0;
      let total = Infinity;
      const items = await fetchSpotifyTracks(
        playlistId,
        (_soFar, listed, read) => {
          total = listed;
          reached = read;
          onProgress?.(read, listed);
        },
        signal,
      );
      // A read that stopped short (a page came back empty before the end) is not a complete one.
      const complete = reached >= total;
      const info = await fetchSpotifyPlaylistInfo(playlistId).catch(() => null);
      return { items, complete, cover: (info as { imageUrl?: string | null } | null)?.imageUrl ?? null };
    },
    // The match store remembers finds across sessions. A failed search throws: it is not a song without a match.
    match: async (item) => {
      const result = await resolveSpotifyTrack(item);
      if (result.status === 'error') throw result.error;
      return result.status === 'found' ? result.track : null;
    },
  },
};
