// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockPlayNext = vi.fn();
const mockAddToQueue = vi.fn();
const mockToast = vi.fn();

vi.mock('@/state/player', () => ({
  usePlayer: Object.assign(() => undefined, {
    getState: () => ({ playNext: mockPlayNext, addToQueue: mockAddToQueue }),
  }),
}));
vi.mock('@/state/toast', () => ({ toast: (...args: unknown[]) => mockToast(...args) }));
const mockLike = vi.fn(async (_t: Track, _on: boolean) => true);
vi.mock('@/auden/library/deviceLikes', () => ({ canLike: () => true, setDeviceLiked: (t: Track, on: boolean) => mockLike(t, on) }));
vi.mock('@/auden/playlists/store', () => ({ useLocalPlaylists: () => ({ data: [] }) }));
vi.mock('@/auden/playlists/actions', () => ({ addToPlaylist: vi.fn(), newPlaylist: vi.fn() }));
vi.mock('@/playback/download', () => ({ downloadTrack: vi.fn() }));

import { SelectionBar } from './SelectionBar';
import { useSelection } from '@/state/selection';

const track = (videoId: string): Track => ({
  videoId,
  title: `Song ${videoId}`,
  artists: [],
  album: null,
  durationSec: 180,
  explicit: false,
  thumbnail: null,
  index: null,
  plays: null,
});

let container: HTMLDivElement;
let root: Root;

function render() {
  act(() => root.render(<SelectionBar />));
}

function button(label: string): HTMLButtonElement {
  const found = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!found) throw new Error(`no button "${label}"`);
  return found;
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  mockPlayNext.mockClear();
  mockAddToQueue.mockClear();
  mockToast.mockClear();
  useSelection.getState().exit();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('SelectionBar', () => {
  it('shows the count of picked songs while selecting', () => {
    const sel = useSelection.getState();
    sel.enter(track('a'));
    sel.toggle(track('b'));
    render();
    expect(container.textContent).toContain('2 selected');
  });

  it('is hidden while nothing is being selected', () => {
    render();
    const bar = container.querySelector('[role="toolbar"]');
    expect(bar?.getAttribute('aria-hidden')).toBe('true');
  });

  it('plays the picked songs next, in the order of the list on screen', () => {
    const sel = useSelection.getState();
    sel.toggle(track('c'));
    sel.toggle(track('a'));
    sel.offer([track('a'), track('b'), track('c')]);
    render();
    act(() => button('Play next').click());
    expect(mockPlayNext).toHaveBeenCalledTimes(1);
    expect(mockPlayNext.mock.calls[0]![0].map((t: Track) => t.videoId)).toEqual(['a', 'c']);
  });

  it('adds the picked songs to the queue', () => {
    const sel = useSelection.getState();
    sel.selectAll([track('x'), track('y')]);
    render();
    act(() => button('Add to queue').click());
    expect(mockAddToQueue).toHaveBeenCalledTimes(1);
    expect(mockAddToQueue.mock.calls[0]![0]).toHaveLength(2);
  });

  it('likes the picked songs on this device, the first picked ending up on top', async () => {
    useSelection.getState().selectAll([track('x'), track('y')]);
    render();
    await act(async () => button('Like').click());
    expect(mockLike.mock.calls.map(([t, on]) => [t.videoId, on])).toEqual([['y', true], ['x', true]]);
  });

  it('Done leaves the selection', () => {
    useSelection.getState().enter(track('a'));
    render();
    const done = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Done')!;
    act(() => done.click());
    expect(useSelection.getState().selecting).toBe(false);
    expect(useSelection.getState().count).toBe(0);
  });
});
