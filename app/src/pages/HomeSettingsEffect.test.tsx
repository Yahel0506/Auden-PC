// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const song = { type: 'song', videoId: 'v1', title: 'S' };
const video = { type: 'song', videoId: 'v2', title: 'V', isVideo: true };
vi.mock('@/data/music/queries', () => ({
  useYouTubeReady: () => ({ missing: false, ready: true }),
  useHome: () => ({
    data: { pages: [{ data: [{ title: 'Feed A', layout: 'list', items: [song] }, { title: 'Recently Played', layout: 'list', items: [song] }, { title: 'Vids', layout: 'video', items: [video] }] }] },
    isPending: false,
    isError: false,
    hasNextPage: false,
  }),
}));
let online = true;
vi.mock('@/lib/useOnline', () => ({ useOnline: () => online }));
vi.mock('@/auden/home/useLocalHome', () => ({
  useLocalHome: () => ({
    loading: false,
    recent: [{ videoId: 'r1', title: 'R' }],
    tracks: [],
    shelves: [
      { kind: 'LOOP', title: 'Loop', subtitle: '', items: [song] },
      { kind: 'PLAYLISTS', title: 'Lists', subtitle: '', items: [song] },
    ],
  }),
}));
vi.mock('@/auden/home/useTopPicks', () => ({ useTopPicks: () => ({ picks: [{ kind: 'x' }], loading: false }) }));
vi.mock('@/auden/dj/ui/DjCard', () => ({ DjCard: () => null }));
vi.mock('@/auden/replay/ui/useReplaySummary', () => ({ useHasReplay: () => true }));
vi.mock('@/auden/replay/ui/HomeReplay', () => ({ ReplayChip: () => null, ReplayYearBanner: () => null, replaySeasonOn: () => false, replaySeasonYear: () => 2026 }));
vi.mock('@/auden/home/ui/MoodShelf', () => ({ MoodShelf: () => <i data-t="mood" /> }));
vi.mock('@/auden/home/ui/TopPickShelf', () => ({ TopPickShelf: () => <i data-t="picks" /> }));
vi.mock('@/auden/home/ui/LocalShelfView', () => ({ LocalShelfView: ({ shelf }: { shelf: { kind: string } }) => <i data-t={`local:${shelf.kind}`} /> }));
vi.mock('@/components/music/ShelfView', () => ({
  ShelfView: ({ shelf }: { shelf: { title: string } }) => <i data-t={`feed:${shelf.title}`} />,
  TrackShelf: () => <i data-t="recent" />,
}));

import { useHomeSettings } from '@/auden/home/settings';
import HomePage from './HomePage';

let host: HTMLElement;
let root: Root;
const initial = useHomeSettings.getState();
beforeEach(() => {
  useHomeSettings.setState({ ...initial, localWeight: 50 });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useHomeSettings.setState(initial);
});

function shown(): string[] {
  act(() => root.render(<MemoryRouter><HomePage /></MemoryRouter>));
  return [...host.querySelectorAll('[data-t]')].map((e) => e.getAttribute('data-t')!);
}

describe('the Home settings change Home', () => {
  it('shows everything by default', () => {
    const all = shown();
    // The account's own history, inside the feed, never shows.
    expect(all).not.toContain('feed:Recently Played');
    for (const t of ['recent', 'feed:Feed A', 'feed:Vids', 'local:LOOP', 'local:PLAYLISTS', 'mood', 'picks']) expect(all).toContain(t);
  });
  it('Hide Recents takes the Recently Played shelf off', () => {
    useHomeSettings.setState({ hideRecents: true });
    expect(shown()).not.toContain('recent');
  });
  it('without a network, what was heard here stays and the feed goes', () => {
    online = false;
    const all = shown();
    online = true;
    expect(all).toContain('recent');
    expect(all.some((t) => t.startsWith('feed:'))).toBe(false);
  });
  it('Hide videos takes the video shelves off', () => {
    useHomeSettings.setState({ hideVideos: true });
    const all = shown();
    expect(all).not.toContain('feed:Vids');
    expect(all).toContain('feed:Feed A');
  });
  it('a shelf switch takes that shelf of yours off', () => {
    useHomeSettings.getState().setShelf('LOOP', false);
    const all = shown();
    expect(all).not.toContain('local:LOOP');
    expect(all).toContain('local:PLAYLISTS');
  });
  it('the mix weight moves your shelves: none at 0, first at 100', () => {
    useHomeSettings.setState({ localWeight: 0 });
    expect(shown().some((t) => t.startsWith('local:'))).toBe(false);
    useHomeSettings.setState({ localWeight: 100 });
    expect(shown().find((t) => t.startsWith('local:') || t.startsWith('feed:') || t === 'recent')).toMatch(/^local:/);
  });
  it('Hide Top Picks and Hide moods take those shelves off', () => {
    useHomeSettings.setState({ hideTopPicks: true, hideMoods: true });
    const all = shown();
    expect(all).not.toContain('picks');
    expect(all).not.toContain('mood');
  });
});
