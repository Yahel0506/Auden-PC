// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/auden/backup/ui/i18n';
import type { DayStats, StoredBucket, TrackEntry } from '../../../db/schema';
import { grouped, artistRows, songRows, albumRows } from '../../rows';
import { buildReplayYear, computeReplayYear, YearSlide, type ReplayYear } from '../../year';
import { yearOf } from './ReplayYearPage';
import { ReplayYearStories, accentOf, hintDelayOf } from './ReplayYearStories';
import { summaryModelOf } from './ReplayYearSummary';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const H = 3_600_000;

const track = (id: string, days: Record<string, DayStats>, ms: number, artist = 'Artist'): TrackEntry => ({
  id,
  title: `Title ${id}`,
  artist,
  album: `Album ${id}`,
  albumId: null,
  artistId: null,
  art: '',
  ms,
  plays: Object.values(days).reduce((sum, d) => sum + d.plays, 0),
  last: 0,
  days,
});

const bucket = (month: string, over: Partial<StoredBucket>): StoredBucket => ({
  version: 1,
  month,
  tracks: [],
  artists: [],
  albums: [],
  hours: Array.from({ length: 24 }, (_, h) => (h === 21 ? 50 : h === 9 ? 20 : 0)),
  days: {},
  trackDays: null,
  artistDays: null,
  albumDays: null,
  ...over,
});

/** A year with a few songs, artists and albums across several months: every card kind has something to tell. */
function yearFixture(): ReplayYear {
  const buckets = [
    bucket('2025-12', { tracks: [track('dec', { '2025-12-05': { ms: H, plays: 1 } }, H, 'Lead')], days: { 5: H } }),
    bucket('2026-03', {
      tracks: [
        track('spring', { '2026-03-14': { ms: 2 * H, plays: 2 } }, 2 * H, 'Second'),
        track('mid', { '2026-03-20': { ms: H, plays: 1 } }, H, 'Third'),
      ],
      days: { 14: 2 * H, 20: H },
    }),
    bucket('2026-11', {
      tracks: [track('late', { '2026-11-30': { ms: 3 * H, plays: 3 } }, 3 * H, 'Lead')],
      days: { 30: 3 * H },
    }),
  ];
  return buildReplayYear(computeReplayYear(buckets, 2026));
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

function mount(year: ReplayYear, onClose: () => void = () => {}) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<ReplayYearStories year={year} onClose={onClose} />));
}

function press(key: string, init: KeyboardEventInit = {}) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, ...init }));
  });
}

function activeIndex(): number {
  const cards = [...document.querySelectorAll('.ry-card')];
  return cards.findIndex((card) => card.getAttribute('data-active') === 'true');
}

beforeEach(() => {
  setReduced(false);
  // No WebGL here: the backdrop takes its CSS fallback, as it does on a machine without the context.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
  document.querySelectorAll('.ry-story').forEach((node) => node.remove());
  vi.restoreAllMocks();
});

describe('ReplayYearStories', () => {
  it('lays the story out one card per told slide, starting on the first', () => {
    const year = yearFixture();
    mount(year);
    const cards = document.querySelectorAll('.ry-card');
    expect(cards).toHaveLength(year.slides.length);
    expect(activeIndex()).toBe(0);
    expect(document.querySelector('.ry-story')?.getAttribute('role')).toBe('dialog');
  });

  it('moves one card at a time from the keys and stops at both ends', () => {
    const year = yearFixture();
    mount(year);
    const last = year.slides.length - 1;
    press('ArrowDown');
    expect(activeIndex()).toBe(1);
    press('PageDown');
    expect(activeIndex()).toBe(2);
    press('ArrowUp');
    expect(activeIndex()).toBe(1);
    press(' ');
    expect(activeIndex()).toBe(2);
    press(' ', { shiftKey: true });
    expect(activeIndex()).toBe(1);
    press('End');
    expect(activeIndex()).toBe(last);
    press('ArrowDown');
    expect(activeIndex()).toBe(last);
    press('Home');
    expect(activeIndex()).toBe(0);
    press('ArrowUp');
    expect(activeIndex()).toBe(0);
  });

  it('closes on Escape and on the close button', () => {
    const onClose = vi.fn();
    mount(yearFixture(), onClose);
    press('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
    const close = document.querySelector<HTMLButtonElement>(`.ry-story button[aria-label="${t('replay_year.close')}"]`);
    expect(close).not.toBeNull();
    act(() => close!.click());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('under reduced motion shows the final figures at once and marks the story so', () => {
    setReduced(true);
    const year = yearFixture();
    mount(year);
    expect(document.querySelector('.ry-story')?.getAttribute('data-reduce')).toBe('true');
    const minutesAt = year.slides.indexOf(YearSlide.MINUTES);
    expect(minutesAt).toBeGreaterThan(0);
    for (let i = 0; i < minutesAt; i++) press('ArrowDown');
    expect(activeIndex()).toBe(minutesAt);
    const card = document.querySelector('.ry-card[data-active="true"]');
    expect(card?.textContent).toContain(grouped(year.data.summary.minutes));
  });

  it('the summary card saves a PNG from a canvas: a click draws it and hands it to a download', async () => {
    const year = yearFixture();
    mount(year);
    expect(year.slides.at(-1)).toBe(YearSlide.SUMMARY);
    press('End');
    const save = [...document.querySelectorAll<HTMLButtonElement>('.ry-card[data-active="true"] button')].find((b) => b.textContent === t('replay_year.save'));
    expect(save).toBeDefined();

    const fakeContext = new Proxy({} as Record<string, unknown>, {
      get: (target, key) => {
        if (key in target) return target[key as string];
        if (key === 'createLinearGradient') return () => ({ addColorStop: () => {} });
        if (key === 'measureText') return () => ({ width: 0 });
        return () => {};
      },
      set: (target, key, value) => {
        target[key as string] = value;
        return true;
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeContext as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function toBlob(callback: BlobCallback) {
      callback(new Blob(['png'], { type: 'image/png' }));
    });
    const createObjectURL = vi.fn(() => 'blob:replay');
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await act(async () => {
      save!.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('falls back to a CSS gradient without WebGL', () => {
    mount(yearFixture());
    expect(document.querySelector('[data-testid="liquid-fallback"]')).not.toBeNull();
  });
});

describe('the story pieces', () => {
  it('reads the year from the address, else the year ending in December, else this year', () => {
    expect(yearOf('2024', new Date(2026, 11, 5))).toBe(2024);
    expect(yearOf('nope', new Date(2026, 11, 5))).toBe(2026);
    expect(yearOf(null, new Date(2026, 5, 1))).toBe(2026);
    expect(yearOf('1999', new Date(2026, 5, 1))).toBe(2026);
  });

  it('gives each card an accent and a hint that waits for the card to have played', () => {
    expect(accentOf(0)).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
    expect(hintDelayOf(1_000)).toBeGreaterThan(1_000);
  });

  it('the summary model holds the year\'s top three of each and the minutes grouped', () => {
    const year = yearFixture();
    const model = summaryModelOf(year);
    const summary = year.data.summary;
    expect(model.minutes).toBe(grouped(summary.minutes));
    expect(model.artists).toEqual(artistRows(summary, 3));
    expect(model.songs).toEqual(songRows(summary, 3));
    expect(model.albums).toEqual(albumRows(summary, 3));
  });
});
