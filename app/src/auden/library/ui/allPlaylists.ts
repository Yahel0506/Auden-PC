import { useLibraryPlaylists } from '@/data/music/queries';
import { hrefFor } from '@/components/music/links';
import { useSpotifyPlaylists } from '@/data/spotify/queries';
import { LIKED_PLAYLIST_ID, useLocalPlaylists, type PlaylistSummary } from '@/auden/playlists/store';

/** One playlist of any of the three kinds, as the sidebar and the all-playlists page list it. */
export interface PlaylistEntry {
  id: string;
  kind: 'local' | 'youtube' | 'spotify';
  title: string;
  to: string;
  local?: PlaylistSummary;
  thumbnail?: string | null;
  /** What the player calls the queue's source, to mark the playing one. */
  sourceType: 'playlist' | 'spotify-playlist' | null;
}

const liked = (summary: PlaylistSummary) => Number(summary.playlist.id === LIKED_PLAYLIST_ID);

/** "Liked songs" always first, then the device's lists newest first (LibraryOrder), then YouTube Music's, then Spotify's, each in its own order. */
export function usePlaylistEntries(): PlaylistEntry[] {
  const local = useLocalPlaylists().data;
  const yt = useLibraryPlaylists().data;
  const spotify = useSpotifyPlaylists().data;
  return [
    ...[...(local ?? [])]
      .sort((a, b) => liked(b) - liked(a) || b.playlist.createdAt - a.playlist.createdAt)
      .map((summary): PlaylistEntry => ({ id: summary.playlist.id, kind: 'local', title: summary.playlist.title, to: `/local/playlist/${encodeURIComponent(summary.playlist.id)}`, local: summary, sourceType: null })),
    ...(yt ?? []).map((p): PlaylistEntry => ({ id: p.id, kind: 'youtube', title: p.title, to: hrefFor(p) ?? '/library/playlists', thumbnail: p.thumbnail, sourceType: 'playlist' })),
    ...(spotify ?? []).map((p): PlaylistEntry => ({ id: p.id, kind: 'spotify', title: p.name, to: `/spotify/playlist/${encodeURIComponent(p.id)}`, thumbnail: p.imageUrl, sourceType: 'spotify-playlist' })),
  ];
}
