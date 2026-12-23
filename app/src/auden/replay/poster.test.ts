import { describe, expect, it } from 'vitest';
import { headline, paletteOf, posterCovers, posterPlan, POSTER_ROWS } from './poster';
import { ReplayPeriod, type ReplaySummary } from './summary';

const song = (n: number, art: string | null) => ({
  song: { videoId: `vid${n}xxxxxxx`, title: `Song ${n}`, artist: `Artist ${n}`, thumbnailUrl: art, artistId: null, albumId: null, albumName: null },
  ms: (10 - n) * 600_000,
  plays: 10 - n,
});
const entry = (title: string, art: string | null) => ({ title, subtitle: null, artworkUrl: art, browseId: null, ms: 900_000, plays: 3 });

const summary = {
  period: ReplayPeriod.MONTH,
  label: { kind: 'MONTH', year: 2026, month: 11 },
  offset: 0,
  rangeStart: null,
  rangeEnd: null,
  totalMs: 7_200_000,
  totalPlays: 40,
  songs: Array.from({ length: 8 }, (_, i) => song(i, i === 1 ? null : `https://img/${i}.jpg`)),
  artists: [entry('A', 'https://img/a.jpg'), entry('B', null)],
  albums: [entry('Alb', 'https://img/0.jpg')],
  genres: [entry('Pop', null), entry('Rock', null)],
  hourOfDay: [],
  busiestDay: null,
  busiestDayMs: 0,
  distinctSongs: 8,
  distinctArtists: 2,
  distinctAlbums: 1,
  since: null,
  peakHour: null,
  minutes: 120,
  hours: 2,
  isEmpty: false,
} as unknown as ReplaySummary;

describe('posterPlan', () => {
  it('holds the minutes, five songs and the lead cover', () => {
    const plan = posterPlan(summary, 'en');
    expect(plan.title).toContain('Replay');
    expect(plan.minutes).toBe('120');
    expect(plan.songs).toHaveLength(POSTER_ROWS);
    expect(plan.songs[0]!.sub).toBe('Artist 0');
    expect(plan.songs[0]!.stat).toMatch(/\d/);
    expect(plan.lead).toBe('https://img/0.jpg');
    expect(plan.genres).toEqual(['Pop', 'Rock']);
  });

  it('lists each cover once and keeps rows with no cover (they get the placeholder)', () => {
    const plan = posterPlan(summary, 'en');
    expect(posterCovers(plan).filter((u) => u === 'https://img/0.jpg')).toHaveLength(1);
    expect(plan.songs[1]!.artworkUrl).toBeNull();
    expect(plan.artists[1]!.artworkUrl).toBeNull();
  });
});

describe('a story card poster', () => {
  it('is that card: its sentence and its own chart, lit by its own cover', () => {
    const plan = posterPlan(summary, 'en', 'SONGS');
    expect(plan.page).toBe('SONGS');
    expect(plan.headline.length).toBeGreaterThan(0);
    expect(plan.chart).toHaveLength(5);
    expect(plan.chart[0]!.title).toBe('Song 0');
    expect(posterPlan(summary, 'en', 'GENRES').chart.map((r) => r.title)).toEqual(['Pop', 'Rock']);
    expect(posterPlan(summary, 'en').headline).toEqual([]);
  });
});

describe('paletteOf', () => {
  it('falls back to four colours with no cover', () => {
    expect(paletteOf(null)).toHaveLength(4);
  });
  it('takes the cover\'s own colour first', () => {
    const px = new Uint8ClampedArray(64).fill(0);
    for (let i = 0; i < 64; i += 4) px.set([30, 90, 220, 255], i);
    expect(paletteOf(px)[0]).toMatch(/^hsl\(2\d\d/);
  });
});

describe('the headline on the poster', () => {
  it('sets a closing full stop right after its word, with no space', () => {
    const drawn: [string, number][] = [];
    const c = { font: '', fillStyle: '', measureText: (s: string) => ({ width: s.length * 10 }), fillText: (s: string, x: number) => drawn.push([s, x]) };
    headline(c as unknown as CanvasRenderingContext2D, [{ text: '132 artists', bold: true }, { text: '.', bold: false }], 0);
    const [word, stop] = drawn.slice(-2);
    expect(stop![0]).toBe('.');
    expect(stop![1]).toBe(word![1] + 'artists'.length * 10);
  });
});
