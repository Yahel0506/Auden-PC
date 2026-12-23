// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const track = (title: string): Track => ({ videoId: `id-${title}`, title, artists: [], album: null, durationSec: 100, explicit: false, thumbnail: null, index: null, plays: null });
let listProps: { tracks: Track[]; reorder?: unknown; rowActions?: (i: number) => unknown } | null = null;

vi.mock('@/auden/playlists/store', () => ({
  useLocalPlaylist: () => ({ isPending: false, data: { id: 'p1', title: 'Mine', note: null, sourceId: null } }),
  useLocalPlaylists: () => ({ data: [] }),
  usePlaylistEntries: () => ({ loading: false, items: [{ entryId: 1, track: track('b'), row: null }, { entryId: 2, track: track('a'), row: null }] }),
}));
vi.mock('@/auden/playlists/ui/cover', () => ({ useCoverOf: () => null }));
vi.mock('@/auden/playlists/ui/EditPlaylistDialog', () => ({ EditPlaylistDialog: () => null }));
vi.mock('@/auden/playlists/actions', () => ({ downloadPlaylist: vi.fn(), duplicate: vi.fn(), moveInPlaylist: vi.fn(), removeFromPlaylist: vi.fn(), removePlaylist: vi.fn() }));
vi.mock('@/auden/playlists/matchReview', () => ({ canReviewMatches: () => false, useMatchReview: { getState: () => ({ open: vi.fn() }) } }));
vi.mock('@/components/music/play', () => ({ playList: vi.fn(), shuffleList: vi.fn() }));
vi.mock('@/components/music/DetailHeader', () => ({
  detailButton: { circle: 'c', pill: 'p' },
  DetailHeader: ({ rightActions }: { rightActions?: React.ReactNode }) => <div>{rightActions}</div>,
}));
vi.mock('@/components/music/TrackList', () => ({
  TrackList: (props: NonNullable<typeof listProps>) => {
    listProps = props;
    return null;
  },
}));

import LocalPlaylistPage from './LocalPlaylistPage';

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('LocalPlaylistPage order', () => {
  it('offers drag and Remove only in the order the listener chose', () => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/local/playlist/p1']}>
          <Routes>
            <Route path="/local/playlist/:id" element={<LocalPlaylistPage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    expect(listProps!.reorder).toBeTruthy();
    expect(listProps!.rowActions!(0)).toBeTruthy();
    act(() => (host.querySelector('button[aria-label="Order"], button[aria-label="Orden"]') as HTMLButtonElement).click());
    const title = Array.from(document.body.querySelectorAll('[role="menuitemradio"]')).find((el) => /Title|Título/.test(el.textContent ?? '')) as HTMLButtonElement;
    act(() => title.click());
    expect(listProps!.tracks.map((t) => t.title)).toEqual(['a', 'b']);
    expect(listProps!.reorder).toBeUndefined();
    expect(listProps!.rowActions!(0)).toBeNull();
  });
});
