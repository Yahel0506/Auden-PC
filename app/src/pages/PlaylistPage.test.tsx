// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const track = (title: string): Track => ({ videoId: `id-${title}`, title, artists: [], album: null, durationSec: 100, explicit: false, thumbnail: null, index: null, plays: null });
const fetchNextPage = vi.fn();
let pages: { header: unknown; tracks: Track[] }[] = [];
let hasNextPage = true;
let shownTitles: string[] = [];

vi.mock('@/data/music/queries', () => ({
  useYouTubeReady: () => ({ missing: false, ready: true }),
  usePlaylist: () => ({ data: { pages }, hasNextPage, isFetchingNextPage: false, isFetchNextPageError: false, fetchNextPage, isError: false }),
}));
vi.mock('@/lib/artworkColor', () => ({ useArtworkColor: () => null }));
vi.mock('@/lib/usePageTint', () => ({ usePageTint: () => {} }));
vi.mock('@/components/music/DetailHeader', () => ({
  detailButton: { circle: 'c', pill: 'p' },
  DetailHeader: ({ extra, rightActions }: { extra: React.ReactNode; rightActions?: React.ReactNode }) => (
    <div>
      {extra}
      {rightActions}
    </div>
  ),
}));
vi.mock('@/auden/playlists/ui/SaveToDeviceButton', () => ({ SaveToDeviceButton: () => null }));
vi.mock('@/auden/playlists/actions', () => ({ saveYouTubeToDevice: vi.fn() }));
vi.mock('@/components/music/TrackList', () => ({
  TrackList: ({ tracks }: { tracks: Track[] }) => {
    shownTitles = tracks.map((t) => t.title);
    return null;
  },
}));

import PlaylistPage from './PlaylistPage';

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  fetchNextPage.mockClear();
  pages = [
    { header: { title: 'Mix', thumbnail: null, subtitle: '', meta: '', description: null, artists: [], explicit: false, library: null }, tracks: [track('b'), track('c')] },
    { header: null, tracks: [track('a')] },
  ];
  hasNextPage = true;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const mount = () =>
  act(() =>
    root.render(
      <MemoryRouter initialEntries={['/playlist/PL1']}>
        <Routes>
          <Route path="/playlist/:id" element={<PlaylistPage />} />
        </Routes>
      </MemoryRouter>,
    ),
  );

describe('PlaylistPage order', () => {
  it('loads no more pages in the playlist order', () => {
    mount();
    expect(fetchNextPage).not.toHaveBeenCalled();
    expect(shownTitles).toEqual(['b', 'c', 'a']);
  });

  it('pulls the remaining pages once an order is chosen, then sorts all of them', () => {
    mount();
    const order = host.querySelector('button[aria-label="Order"], button[aria-label="Orden"]') as HTMLButtonElement;
    act(() => order.click());
    const title = Array.from(document.body.querySelectorAll('[role="menuitemradio"]')).find((el) => /Title|Título/.test(el.textContent ?? '')) as HTMLButtonElement;
    act(() => title.click());
    expect(fetchNextPage).toHaveBeenCalled();
    expect(shownTitles).toEqual(['a', 'b', 'c']);
  });
});
