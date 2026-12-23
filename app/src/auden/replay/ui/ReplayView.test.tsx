// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cardsOf, storyPages } from '../rows';
import { computeSummary, ReplayPeriod, type RankedEntry, type ReplaySummary } from '../summary';
import type { StoredBucket, TrackEntry } from '../../db/schema';
import { ReplayView } from './ReplayView';

vi.mock('@/components/music/TrackList', () => ({ TrackList: () => null }));
vi.mock('@/components/music/ShelfView', () => ({ ShelfScroller: () => null, ShelfTitle: () => null }));
vi.mock('@/components/music/Lockups', () => ({ SquareLockup: () => null }));
vi.mock('@/components/music/Artwork', () => ({ Artwork: () => null }));
vi.mock('@/components/PageHeader', () => ({ PageHeader: ({ trailing }: { trailing: unknown }) => <header>{trailing as never}</header> }));
vi.mock('./ReplayGlow', () => ({ ReplayGlow: () => null }));
vi.mock('./ReplayShareDialog', () => ({ ReplayShareDialog: ({ onClose }: { onClose: () => void }) => <button data-testid="share-dialog" onClick={onClose} /> }));

vi.mock('./stories/storyPalette', () => ({ useStoryPalettes: () => ({}) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const H = 3_600_000;

const track = (id: string, ms: number, art: string | null): TrackEntry => ({
  id,
  title: `Title ${id}`,
  artist: `Artist ${id}`,
  album: null,
  albumId: null,
  artistId: null,
  art,
  ms,
  plays: 2,
  last: 0,
  days: { '2026-11-10': { ms, plays: 2 } },
});

const bucket = (): StoredBucket => ({
  version: 1,
  month: '2026-11',
  tracks: [track('aaaaaaaaaaa', 3 * H, null), track('bbbbbbbbbbb', 2 * H, 'https://example.test/b.jpg'), track('ccccccccccc', H, null)],
  artists: [],
  albums: [],
  hours: Array.from({ length: 24 }, (_, h) => (h === 21 ? 50 : 0)),
  days: { 10: 6 * H },
  trackDays: null,
  artistDays: null,
  albumDays: null,
});

const entry = (title: string, ms: number): RankedEntry => ({ title, subtitle: null, artworkUrl: null, browseId: null, ms, plays: 3 });

/** A November with songs, and an album and a genre made up so every one of the eight cards has something to say. */
function monthFixture(): ReplaySummary {
  const base = computeSummary([bucket()], ReplayPeriod.MONTH, 0, new Date(2026, 10, 20, 12));
  return { ...base, albums: [entry('Album One', 2 * H), entry('Album Two', H)], genres: [entry('Synthwave', 3 * H), entry('Pop', H)], peakHour: 21, distinctAlbums: 2 };
}


let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
  document.querySelectorAll('.ry-story').forEach((n) => n.remove());
});

function mount() {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <MemoryRouter>
        <ReplayView summary={monthFixture()} loading={false} period={ReplayPeriod.MONTH} offset={0} back={0} onPeriod={() => {}} onOffset={() => {}} today="2026-11-20" />
      </MemoryRouter>,
    ),
  );
}

const cards = () => [...document.querySelectorAll<HTMLButtonElement>('ul button[aria-label]')].filter((b) => b.getAttribute('aria-label')!.includes(':'));

describe('Replay hero cards', () => {
  it('are buttons that open the story on their own page, and give focus back on close', () => {
    const summary = monthFixture();
    mount();
    const buttons = cards();
    expect(buttons.length).toBeGreaterThanOrEqual(3);
    const songs = buttons[1]!;
    songs.focus();
    act(() => songs.click());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(document.querySelector('section[aria-roledescription="slide"]')?.getAttribute('aria-label')).toBe(`${storyPages(summary).indexOf(cardsOf(summary)[1]!.page) + 1} / 8`);
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    act(() => void new Promise((r) => requestAnimationFrame(r)));
    expect(document.querySelector('.ry-story')).toBeNull();
    expect(document.activeElement).toBe(songs);
  });
});
