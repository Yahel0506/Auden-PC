// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistEntry } from '@/auden/library/ui/allPlaylists';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let entries: PlaylistEntry[] = [];
vi.mock('@/auden/library/ui/allPlaylists', () => ({ usePlaylistEntries: () => entries }));
vi.mock('@/desktop', () => ({ desktop: undefined }));
vi.mock('@/extension/useExtensionUpdate', () => ({ useExtensionUpdate: () => ({ state: 'none' }) }));
vi.mock('@/state/player', () => ({
  usePlayer: Object.assign((selector: (s: unknown) => unknown) => selector({ nowPlaying: null, queue: [], index: 0, status: 'idle' }), {
    subscribe: vi.fn(() => () => {}),
    getState: () => ({}),
  }),
}));

import { Sidebar } from './Sidebar';
import { usePins } from '@/auden/playlists/pins';
import { useRecents, type RecentList } from '@/auden/library/recents';

let host: HTMLDivElement;
let root: Root;

const entry = (i: number): PlaylistEntry => ({ id: `p${i}`, kind: 'youtube', title: `List ${i}`, to: `/playlist/p${i}`, sourceType: 'playlist' });
const recent = (i: number): RecentList => ({ kind: 'album', id: `a${i}`, title: `Album ${i}`, thumbnail: null });

function render() {
  act(() => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Sidebar />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
}
const hrefs = (scope: ParentNode = host) => Array.from(scope.querySelectorAll('a')).map((a) => a.getAttribute('href'));
const headers = () => Array.from(host.querySelectorAll('h2')).map((h) => h.textContent);

beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  entries = [];
  usePins.setState({ pinned: [] });
  useRecents.setState({ lists: [] });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('Sidebar', () => {
  it('has Pinned only when something is pinned, and at most six', () => {
    entries = Array.from({ length: 9 }, (_, i) => entry(i));
    render();
    expect(headers()).not.toContain('Pinned');
    usePins.setState({ pinned: entries.map((e) => e.id) });
    render();
    const list = host.querySelector('ul[aria-label="Pinned"]')!;
    expect(hrefs(list)).toHaveLength(6);
  });

  it('keeps the section order: Pinned, Recents, Library, Playlists', () => {
    entries = [entry(1), entry(2)];
    usePins.setState({ pinned: ['p1'] });
    useRecents.setState({ lists: [recent(1)] });
    render();
    expect(headers()).toEqual(['Pinned', 'Recents', 'Library', 'Playlists']);
  });

  it('lists five playlists and offers Show more only past five; pinned ones are not repeated', () => {
    entries = Array.from({ length: 5 }, (_, i) => entry(i));
    render();
    expect(hrefs()).not.toContain('/library/playlists');
    entries = Array.from({ length: 7 }, (_, i) => entry(i));
    render();
    const list = host.querySelector('ul[aria-label="Playlists"]')!;
    expect(hrefs(list)).toEqual(['/playlist/p0', '/playlist/p1', '/playlist/p2', '/playlist/p3', '/playlist/p4', '/library/playlists']);
    usePins.setState({ pinned: ['p0'] });
    render();
    expect(hrefs(host.querySelector('ul[aria-label="Playlists"]')!)).not.toContain('/playlist/p0');
  });

  it.each([
    [0, 0, false],
    [6, 6, false],
    [9, 6, true],
  ])('Recents with %i lists shows %i and a toggle: %s', (count, shown, toggle) => {
    useRecents.setState({ lists: Array.from({ length: count }, (_, i) => recent(i)) });
    render();
    const list = host.querySelector('ul[aria-label="Recents"]');
    expect(list ? list.querySelectorAll('li').length : 0).toBe(shown);
    const button = host.querySelector<HTMLButtonElement>('button[aria-controls="sidebar-recents"]');
    expect(!!button).toBe(toggle);
    if (!button) return;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    act(() => button.click());
    expect(host.querySelector('ul[aria-label="Recents"]')!.querySelectorAll('li')).toHaveLength(9);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.textContent).toContain('Show less');
    act(() => button.click());
    expect(host.querySelector('ul[aria-label="Recents"]')!.querySelectorAll('li')).toHaveLength(6);
  });
});
