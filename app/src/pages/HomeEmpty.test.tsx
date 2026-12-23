// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const open = vi.fn();
vi.mock('@/auden/playlists/ui/newPlaylistFlow', () => ({ useNewPlaylistFlow: { getState: () => ({ open }) } }));
vi.mock('@/data/music/queries', () => ({
  useYouTubeReady: () => ({ missing: false, ready: true }),
  useHome: () => ({ data: { pages: [{ data: [] }] }, isPending: false, isError: false, hasNextPage: false }),
  useLibrary: () => ({ data: undefined }),
}));
vi.mock('@/lib/useOnline', () => ({ useOnline: () => true }));
vi.mock('@/auden/home/useLocalHome', () => ({ useLocalHome: () => ({ loading: false, shelves: [], tracks: [] }) }));
vi.mock('@/auden/home/useTopPicks', () => ({ useTopPicks: () => ({ picks: [] }) }));
vi.mock('@/auden/dj/ui/DjCard', () => ({ DjCard: () => null }));
vi.mock('@/auden/replay/ui/useReplaySummary', () => ({ useHasReplay: () => true }));
vi.mock('@/auden/replay/ui/HomeReplay', () => ({
  ReplayChip: () => null,
  ReplayYearBanner: () => null,
  replaySeasonOn: () => false,
  replaySeasonYear: () => 2026,
}));

import HomePage from './HomePage';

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
  open.mockClear();
});

describe('empty Home', () => {
  it('offers to transfer the music, opening the import flow', () => {
    act(() => root.render(<MemoryRouter><HomePage /></MemoryRouter>));
    const button = [...host.querySelectorAll('button')].find((b) => /transfer|transfiere/i.test(b.textContent ?? ''));
    expect(button).toBeTruthy();
    act(() => button!.click());
    expect(open).toHaveBeenCalledWith('import');
  });
});
