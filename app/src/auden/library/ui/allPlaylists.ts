import { LIKED_PLAYLIST_ID, useLocalPlaylists, type PlaylistSummary } from '@/auden/playlists/store';

/** One playlist, as the sidebar and the all-playlists page list it. */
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

/**
 * The library's playlists: "Liked songs" always first, then newest first (LibraryOrder). A connected account's are not
 * here: they come in when the listener transfers them.
 */
export function usePlaylistEntries(): PlaylistEntry[] {
  const local = useLocalPlaylists().data;
  return [
    ...[...(local ?? [])]
      .sort((a, b) => liked(b) - liked(a) || b.playlist.createdAt - a.playlist.createdAt)
      .map((summary): PlaylistEntry => ({ id: summary.playlist.id, kind: 'local', title: summary.playlist.title, to: `/local/playlist/${encodeURIComponent(summary.playlist.id)}`, local: summary, sourceType: null })),
  ];
}
