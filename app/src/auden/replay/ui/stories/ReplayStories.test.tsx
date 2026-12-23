// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storyPages } from '../../rows';
import { computeSummary, ReplayPeriod, type RankedEntry, type ReplaySummary } from '../../summary';
import type { StoredBucket, TrackEntry } from '../../../db/schema';
import { ReplayStories } from './ReplayStories';
import { headlineRuns, minutesLine, sr } from './storyText';
import { storyHeadline } from '../../rows';

vi.mock('./storyPalette', () => ({ useStoryPalettes: () => ({}) }));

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

function setReduced(on: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: on && query.includes('reduce'),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function mount(summary: ReplaySummary, props: Partial<Parameters<typeof ReplayStories>[0]> = {}) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const onClose = props.onClose ?? vi.fn();
  act(() => root!.render(<ReplayStories summary={summary} onClose={onClose} {...props} />));
  return onClose as ReturnType<typeof vi.fn>;
}

const press = (key: string, init: KeyboardEventInit = {}) => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key, ...init })));
const section = () => document.querySelector('section[aria-roledescription="slide"]');
const position = () => section()?.getAttribute('aria-label') ?? '';
const fill = () => document.querySelector<HTMLElement>('.rs-fill');
const frame = () => document.querySelector<HTMLElement>('[data-testid="story-frame"]')!;

function tap(x: number) {
  frame().getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 711, right: 400, bottom: 711, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  act(() => {
    frame().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: 100 }));
    frame().dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: x, clientY: 100 }));
  });
}

beforeEach(() => setReduced(false));

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
  document.querySelectorAll('.ry-story').forEach((node) => node.remove());
  vi.restoreAllMocks();
});

describe('ReplayStories', () => {
  it('has a card for each page the month has something for, and opens on the page it is asked for', () => {
    const summary = monthFixture();
    const pages = storyPages(summary);
    expect(pages).toHaveLength(8);
    mount(summary, { start: 'SONGS' });
    expect(position()).toBe(`${pages.indexOf('SONGS') + 1} / 8`);
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true');
    expect(document.querySelectorAll('.rs-mesh')).toHaveLength(8);
  });

  it('leaves out the album and genre cards when there are none', () => {
    const summary = { ...monthFixture(), albums: [], genres: [] };
    mount(summary);
    expect(position()).toBe('1 / 6');
  });

  it('says the sentences from the catalogue, with the figures of the summary', () => {
    const summary = monthFixture();
    const minutes = headlineRuns(summary, storyHeadline(summary, 'MINUTES')).map((r) => r.text).join('');
    expect(minutes).toBe(`${sr('minutes_start')} ${sr('minutes_unit', { count: 360, value: '360' })} ${sr('minutes_end')}`);
    expect(minutesLine(summary)).toContain('6');
    const recap = headlineRuns(summary, storyHeadline(summary, 'SUMMARY')).map((r) => r.text).join('');
    expect(recap).toContain('November');
  });

  it('moves with the arrows, stops at both ends, and Space pauses and resumes the clock', () => {
    mount(monthFixture());
    press('ArrowRight');
    expect(position()).toBe('2 / 8');
    press('ArrowLeft');
    press('ArrowLeft');
    expect(position()).toBe('1 / 8');
    press('End');
    expect(position()).toBe('8 / 8');
    press('ArrowRight');
    expect(position()).toBe('8 / 8');
    press('Home');
    expect(fill()?.style.animationPlayState).toBe('running');
    press(' ');
    expect(fill()?.style.animationPlayState).toBe('paused');
    press(' ');
    expect(fill()?.style.animationPlayState).toBe('running');
  });

  it('keeps its keys from the app shortcuts on the window', () => {
    const shortcut = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener('keydown', shortcut);
    mount(monthFixture());
    act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    window.removeEventListener('keydown', shortcut);
    expect(position()).toBe('2 / 8');
    expect(shortcut).not.toHaveBeenCalled();
  });

  it('leaves the keys to the share sheet while it is over the story', () => {
    const onClose = mount(monthFixture(), { paused: true });
    press('ArrowDown');
    press('Escape');
    expect(position()).toBe('1 / 8');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('advances when the clock runs out, and closes when the last card runs out', () => {
    const onClose = mount(monthFixture());
    act(() => void fill()!.dispatchEvent(new Event('animationend', { bubbles: true })));
    expect(position()).toBe('2 / 8');
    press('End');
    expect(onClose).not.toHaveBeenCalled();
    act(() => void fill()!.dispatchEvent(new Event('animationend', { bubbles: true })));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a click on the right goes on, on the left goes back, and on the right of the last card closes', () => {
    const onClose = mount(monthFixture());
    tap(300);
    expect(position()).toBe('2 / 8');
    tap(40);
    expect(position()).toBe('1 / 8');
    press('End');
    tap(300);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a press holds the clock while it is down', () => {
    mount(monthFixture());
    act(() => void frame().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 200, clientY: 100 })));
    expect(fill()?.style.animationPlayState).toBe('paused');
    act(() => void frame().dispatchEvent(new MouseEvent('pointercancel', { bubbles: true })));
    expect(fill()?.style.animationPlayState).toBe('running');
  });

  it('holds the clock while the story is told to wait, and while the window is hidden', () => {
    mount(monthFixture(), { paused: true });
    expect(fill()?.style.animationPlayState).toBe('paused');
    act(() => root!.render(<ReplayStories summary={monthFixture()} onClose={() => {}} paused={false} />));
    expect(fill()?.style.animationPlayState).toBe('running');
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(fill()?.style.animationPlayState).toBe('paused');
    expect(document.querySelector('.ry-story')?.getAttribute('data-hidden')).toBe('true');
  });

  it('closes on Escape and on the close button', () => {
    const onClose = mount(monthFixture());
    press('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
    const close = document.querySelector<HTMLButtonElement>(`button[aria-label="${sr('close')}"]`);
    act(() => close!.click());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('under reduced motion runs no clock: the cards move by hand', () => {
    setReduced(true);
    mount(monthFixture());
    expect(document.querySelector('.ry-story')?.getAttribute('data-reduce')).toBe('true');
    expect(fill()).toBeNull();
    press('ArrowRight');
    expect(position()).toBe('2 / 8');
  });

  it('keeps focus inside while open and gives it back on close', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    mount(monthFixture());
    const rootEl = document.querySelector<HTMLElement>('.ry-story')!;
    expect(document.activeElement).toBe(rootEl);
    const buttons = [...rootEl.querySelectorAll<HTMLElement>('button:not([disabled])')];
    const last = buttons.at(-1)!;
    last.focus();
    act(() => void rootEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })));
    expect(document.activeElement).toBe(buttons[0]);
    act(() => void rootEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })));
    expect(document.activeElement).toBe(last);
    act(() => root!.unmount());
    root = null;
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('draws the waveform placeholder for a cover that is missing, and a share button only when it can share', () => {
    const onShare = vi.fn();
    mount(monthFixture(), { start: 'SONGS', onShare });
    expect(document.querySelector('.ry-card svg.lucide-audio-lines')).not.toBeNull();
    const share = document.querySelector<HTMLButtonElement>(`button[aria-label="${sr('share')}"]`);
    act(() => share!.click());
    expect(onShare).toHaveBeenCalledWith('SONGS');
    act(() => root!.unmount());
    root = null;
    host?.remove();
    mount(monthFixture());
    expect(document.querySelector(`button[aria-label="${sr('share')}"]`)).toBeNull();
  });
});
