// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const row = (id: string, createdAt: number) => ({ playlist: { id, title: id, createdAt, pinned: false }, count: 0, thumbnails: [] });
vi.mock('@/data/music/queries', () => ({ useLibraryPlaylists: () => ({ data: [{ kind: 'playlist', id: 'VLacc', title: 'Account' }] }) }));
vi.mock('@/data/spotify/queries', () => ({ useSpotifyPlaylists: () => ({ data: [{ kind: 'playlist', id: 'sp', title: 'Spotify' }] }) }));
vi.mock('@/auden/playlists/store', () => ({
  LIKED_PLAYLIST_ID: 'liked',
  useLocalPlaylists: () => ({ data: [row('old', 1), row('liked', 2), row('new', 3)] }),
}));
import { usePlaylistEntries } from './allPlaylists';

it('keeps "Liked songs" first, then the newest, and nothing of a connected account', () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  let ids: string[] = [];
  const Host = () => ((ids = usePlaylistEntries().map((e) => e.id)), null);
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Host />));
  expect(ids).toEqual(['liked', 'new', 'old']);
  act(() => root.unmount());
});
