import { describe, expect, it } from 'vitest';
import { paletteOf } from './palette';
import { posterCovers } from './poster';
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

describe('the poster', () => {
  it('asks for each cover it draws once, and for none where there is none', () => {
    const urls = posterCovers(summary);
    expect(urls.filter((u) => u === 'https://img/0.jpg')).toHaveLength(1);
    expect(urls).toContain('https://img/a.jpg');
    expect(urls).not.toContain(null);
    expect(urls).not.toContain('https://img/7.jpg');
  });
  it('adds the cover its story card is washed in', () => {
    expect(posterCovers(summary, 'ALBUMS')).toContain('https://img/0.jpg');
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
