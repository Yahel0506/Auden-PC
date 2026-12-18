import { describe, expect, it } from 'vitest';
import type { DayStats, NameEntry, StoredBucket, TrackEntry } from '../db/schema';
import {
  computeSummary,
  type ReplaySummary,
  daysBetween,
  earliestDay,
  foldAlbums,
  isValidIsoDay,
  labelOf,
  maxBack,
  milestonesOf,
  mondayOf,
  nextTier,
  periodRange,
  ReplayPeriod,
  trackKey,
} from './summary';

const track = (id: string, over: Partial<TrackEntry> = {}): TrackEntry => ({
  id,
  title: `Title ${id}`,
  artist: 'Artist',
  album: null,
  albumId: null,
  artistId: null,
  art: null,
  ms: 0,
  plays: 0,
  last: 0,
  days: {},
  ...over,
});

const name = (value: string, over: Partial<NameEntry> = {}): NameEntry => ({
  name: value,
  sub: null,
  art: null,
  id: null,
  ms: 0,
  plays: 0,
  key: null,
  days: {},
  ...over,
});

const bucket = (month: string, over: Partial<StoredBucket> = {}): StoredBucket => ({
  version: 1,
  month,
  tracks: [],
  artists: [],
  albums: [],
  hours: new Array<number>(24).fill(0),
  days: {},
  trackDays: null,
  artistDays: null,
  albumDays: null,
  ...over,
});

const day = (ms: number, plays = 1): DayStats => ({ ms, plays });
const H = 3_600_000;
const MIN = 60_000;

/** Thursday 17 December 2026, midday, local. */
const NOW = new Date(2026, 11, 17, 12);

describe('period maths', () => {
  it('a week runs Monday to today for the current one, Monday to Sunday before it', () => {
    expect(periodRange(ReplayPeriod.WEEK, '2026-12-17', 0)).toEqual({ start: '2026-12-14', end: '2026-12-17' });
    expect(periodRange(ReplayPeriod.WEEK, '2026-12-17', -1)).toEqual({ start: '2026-12-07', end: '2026-12-13' });
  });

  it('a Sunday belongs to the week that began on the Monday six days before it', () => {
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
    expect(periodRange(ReplayPeriod.WEEK, '2026-12-20', 0)).toEqual({ start: '2026-12-14', end: '2026-12-20' });
  });

  it('a month runs from its first to its last day, leap years included', () => {
    expect(periodRange(ReplayPeriod.MONTH, '2028-02-10', 0)).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(periodRange(ReplayPeriod.MONTH, '2026-02-10', 0)).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(periodRange(ReplayPeriod.MONTH, '2026-12-17', 0)).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });

  it('a month stepped back across the year boundary lands in the previous December', () => {
    expect(periodRange(ReplayPeriod.MONTH, '2027-01-05', -1)).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    expect(periodRange(ReplayPeriod.MONTH, '2026-03-05', -3)).toEqual({ start: '2025-12-01', end: '2025-12-31' });
  });

  it('a year is the calendar year, and all time has no range', () => {
    expect(periodRange(ReplayPeriod.YEAR, '2026-12-17', -1)).toEqual({ start: '2025-01-01', end: '2025-12-31' });
    expect(periodRange(ReplayPeriod.ALL_TIME, '2026-12-17', 0)).toBeNull();
  });

  it('labels a period as data', () => {
    expect(labelOf(ReplayPeriod.WEEK, '2026-12-17', 0)).toEqual({ kind: 'THIS_WEEK' });
    expect(labelOf(ReplayPeriod.WEEK, '2026-12-17', -1)).toEqual({ kind: 'WEEK_OF', start: '2026-12-07' });
    expect(labelOf(ReplayPeriod.MONTH, '2027-01-05', -1)).toEqual({ kind: 'MONTH', year: 2026, month: 12 });
    expect(labelOf(ReplayPeriod.YEAR, '2026-12-17', -1)).toEqual({ kind: 'YEAR', year: 2025 });
    expect(labelOf(ReplayPeriod.ALL_TIME, '2026-12-17')).toEqual({ kind: 'ALL_TIME' });
  });

  it('counts how far back a period can go, capped as the phone caps it', () => {
    expect(maxBack(ReplayPeriod.WEEK, '2026-11-30', '2026-12-17')).toBe(2);
    expect(maxBack(ReplayPeriod.WEEK, '2020-01-01', '2026-12-17')).toBe(52);
    expect(maxBack(ReplayPeriod.MONTH, '2026-03-01', '2026-12-17')).toBe(9);
    expect(maxBack(ReplayPeriod.MONTH, '2010-01-01', '2026-12-17')).toBe(24);
    expect(maxBack(ReplayPeriod.YEAR, '2024-06-01', '2026-12-17')).toBe(2);
    expect(maxBack(ReplayPeriod.ALL_TIME, '2024-06-01', '2026-12-17')).toBe(0);
    expect(maxBack(ReplayPeriod.MONTH, null, '2026-12-17')).toBe(0);
  });

  it('finds the first day of the earliest month and the day gap between two days', () => {
    expect(earliestDay(['2026-03', '2025-11', '2026-01'])).toBe('2025-11-01');
    expect(earliestDay([])).toBeNull();
    expect(daysBetween('2026-11-30', '2026-12-14')).toBe(14);
  });

  it('rejects days that do not exist, so 31 February is not a day', () => {
    expect(isValidIsoDay('2026-02-31')).toBe(false);
    expect(isValidIsoDay('2028-02-29')).toBe(true);
    expect(isValidIsoDay('2026-02-29')).toBe(false);
  });
});

describe('computeSummary', () => {
  const TWENTY_MIN = 1_200_000;
  const nov = bucket('2026-11', {
    tracks: [
      track('a', { ms: 3 * H, plays: 4, days: { '2026-11-05': day(3 * H, 4) } }),
      track('b', { ms: TWENTY_MIN, plays: 2, days: { '2026-11-30': day(TWENTY_MIN, 2) } }),
    ],
    days: { 5: 3 * H, 30: TWENTY_MIN },
  });
  // 09:00 gets the twenty minutes and 21:00 the rest, so 21:00 is the peak hour.
  nov.hours[9] = TWENTY_MIN;
  nov.hours[21] = 3 * H;

  it('is a month of listening, ranked by time, with the peak hour and busiest day', () => {
    const s = computeSummary([nov], ReplayPeriod.MONTH, -1, NOW);
    expect(s.label).toEqual({ kind: 'MONTH', year: 2026, month: 11 });
    expect(s.rangeStart).toBe('2026-11-01');
    expect(s.rangeEnd).toBe('2026-11-30');
    expect(s.songs.map((x) => x.song.videoId)).toEqual(['a', 'b']);
    expect(s.totalPlays).toBe(6);
    expect(s.minutes).toBe(Math.trunc((3 * H + TWENTY_MIN) / MIN));
    expect(s.peakHour).toBe(21);
    expect(s.busiestDay).toBe('2026-11-05');
    expect(s.busiestDayMs).toBe(3 * H);
    expect(s.since).toBe('2026-11');
    expect(s.distinctSongs).toBe(2);
    expect(s.isEmpty).toBe(false);
  });

  it('leaves out a month that is not in the period, and is empty for a period with nothing', () => {
    const s = computeSummary([nov], ReplayPeriod.MONTH, 0, NOW);
    expect(s.isEmpty).toBe(true);
    expect(s.songs).toEqual([]);
    expect(s.peakHour).toBeNull();
    expect(s.busiestDay).toBeNull();
  });

  it('does not change the buckets it was given', () => {
    const before = structuredClone([nov]);
    computeSummary([nov], ReplayPeriod.ALL_TIME, 0, NOW);
    computeSummary([nov], ReplayPeriod.MONTH, -1, NOW);
    expect([nov]).toEqual(before);
  });

  it('a week counts only the days inside it, and drops songs not heard in it', () => {
    const dec = bucket('2026-12', {
      tracks: [
        track('a', {
          ms: 6 * H,
          plays: 6,
          days: {
            '2026-12-13': day(H), // The Sunday before.
            '2026-12-14': day(2 * H, 2),
            '2026-12-17': day(H),
          },
        }),
        track('b', { ms: 9 * H, plays: 9, days: { '2026-12-02': day(9 * H, 9) } }),
      ],
      days: { 13: H, 14: 2 * H, 17: H, 2: 9 * H },
    });
    const s = computeSummary([dec], ReplayPeriod.WEEK, 0, NOW);
    expect(s.rangeStart).toBe('2026-12-14');
    expect(s.rangeEnd).toBe('2026-12-17');
    expect(s.songs.map((x) => [x.song.videoId, x.ms, x.plays])).toEqual([['a', 3 * H, 3]]);
    expect(s.busiestDay).toBe('2026-12-14');
    expect(s.busiestDayMs).toBe(2 * H);
    // As the phone: a week keeps no hours and no earliest month.
    expect(s.hourOfDay.every((h) => h === 0)).toBe(true);
    expect(s.peakHour).toBeNull();
    expect(s.since).toBeNull();
  });

  it('a week that spans two months reads both, counting each day once', () => {
    const nov = bucket('2026-11', { tracks: [track('x', { ms: H, plays: 1, days: { '2026-11-30': day(H) } })], days: { 30: H } });
    const dec = bucket('2026-12', { tracks: [track('x', { ms: 2 * H, plays: 2, days: { '2026-12-01': day(2 * H, 2) } })], days: { 1: 2 * H } });
    // Thursday 3 December: the week runs Monday 30 November to Thursday 3 December.
    const s = computeSummary([nov, dec], ReplayPeriod.WEEK, 0, new Date(2026, 11, 3, 12));
    expect(s.songs).toHaveLength(1);
    expect(s.songs[0]?.ms).toBe(3 * H);
    expect(s.songs[0]?.plays).toBe(3);
    expect(s.busiestDayMs).toBe(2 * H);
  });

  it('a week keeps the whole total of a legacy track that has no per-day entries', () => {
    const legacy = bucket('2026-12', { tracks: [track('old', { ms: 5 * H, plays: 5 })] });
    const s = computeSummary([legacy], ReplayPeriod.WEEK, 0, NOW);
    expect(s.songs.map((x) => [x.song.videoId, x.ms])).toEqual([['old', 5 * H]]);
  });

  it('a year keeps every month of it, and since is the first month with listening', () => {
    const jan = bucket('2026-01', { tracks: [track('a', { ms: H, plays: 1 })] });
    const jun = bucket('2026-06', { tracks: [track('a', { ms: H, plays: 1 }), track('c', { ms: 4 * H, plays: 4 })] });
    const s = computeSummary([jun, jan], ReplayPeriod.YEAR, 0, NOW);
    expect(s.songs.map((x) => x.song.videoId)).toEqual(['c', 'a']);
    expect(s.songs[1]?.ms).toBe(2 * H);
    expect(s.since).toBe('2026-01');
    expect(s.label).toEqual({ kind: 'YEAR', year: 2026 });
  });

  it('all time takes every month and is labelled as such', () => {
    const s = computeSummary([nov, bucket('2024-03', { tracks: [track('z', { ms: H, plays: 1 })] })], ReplayPeriod.ALL_TIME, 0, NOW);
    expect(s.songs).toHaveLength(3);
    expect(s.label).toEqual({ kind: 'ALL_TIME' });
    expect(s.since).toBe('2024-03');
    expect(s.rangeStart).toBeNull();
  });

  it('folds a local file under two addresses into one song, by title and artist', () => {
    const local = bucket('2026-11', {
      tracks: [
        track('content://media/1', { title: 'Same', artist: 'Band', ms: H, plays: 1 }),
        track('file:///storage/2.mp3', { title: 'same', artist: 'band', ms: 2 * H, plays: 2 }),
      ],
    });
    expect(trackKey(local.tracks[0]!)).toBe(trackKey(local.tracks[1]!));
    const s = computeSummary([local], ReplayPeriod.ALL_TIME, 0, NOW);
    expect(s.songs).toHaveLength(1);
    expect(s.songs[0]?.ms).toBe(3 * H);
  });

  it('files a combined credit under its lead artist, so "A & B" is not a third artist', () => {
    const b = bucket('2026-11', {
      artists: [name('Cheema Y & Gur Sidhu', { ms: H, plays: 1 }), name('Cheema Y', { ms: H, plays: 1, id: 'UC1' })],
    });
    const s = computeSummary([b], ReplayPeriod.ALL_TIME, 0, NOW);
    expect(s.artists).toHaveLength(1);
    expect(s.artists[0]).toMatchObject({ title: 'Cheema Y', ms: 2 * H, plays: 2 });
  });

  it('gives genres from artists, weighted by their listening, and none without a lookup', () => {
    const b = bucket('2026-11', {
      artists: [name('Lead', { ms: 3 * H, plays: 3 }), name('Other', { ms: H, plays: 1 })],
    });
    const none = computeSummary([b], ReplayPeriod.ALL_TIME, 0, NOW);
    expect(none.genres).toEqual([]);
    const genres = (artist: string) => (artist === 'Lead' ? ['Pop', 'Dance'] : artist === 'Other' ? ['Pop'] : []);
    const s = computeSummary([b], ReplayPeriod.ALL_TIME, 0, NOW, { genresOf: genres });
    expect(s.genres.map((g) => [g.title, g.ms, g.plays])).toEqual([
      ['Pop', 4 * H, 4],
      ['Dance', 3 * H, 3],
    ]);
  });

  it('counts discovery as the number of different songs, artists and albums', () => {
    const b = bucket('2026-11', {
      tracks: [track('a', { ms: H, plays: 1 }), track('b', { ms: H, plays: 1 })],
      artists: [name('One', { ms: H, plays: 1 })],
      albums: [name('Record', { sub: 'One', ms: H, plays: 1 })],
    });
    const s = computeSummary([b], ReplayPeriod.ALL_TIME, 0, NOW);
    expect([s.distinctSongs, s.distinctArtists, s.distinctAlbums]).toEqual([2, 1, 1]);
  });

  it('sorts a month of listening into rings of minutes, songs and artists', () => {
    const rings = milestonesOf({ minutes: 1_284, totalPlays: 30, distinctArtists: 3 } as ReplaySummary);
    expect(rings).toEqual([
      { kind: 'MINUTES', value: 1_284, next: 2_500 },
      { kind: 'SONGS', value: 30, next: 50 },
      { kind: 'ARTISTS', value: 3, next: 5 },
    ]);
    expect(nextTier(100_000_000, [60, 100])).toBe(100);
  });
});

describe('album folding', () => {
  it('an album filed by name and by id becomes one row keeping the id', () => {
    const byName = name('Positions (Deluxe)', { sub: 'Ariana Grande', ms: 4_000, plays: 2 });
    const byId = name('Positions (Deluxe)', { sub: 'Ariana Grande', id: 'MPREb_1', ms: 6_000, plays: 3, art: 'cover' });
    const folded = foldAlbums([byName, byId]);
    expect(folded).toHaveLength(1);
    expect(folded[0]).toMatchObject({ id: 'MPREb_1', art: 'cover', ms: 10_000, plays: 5 });
  });

  it('two ids for the same record fold, matching title and artist case-insensitively', () => {
    const a = name('Mexico', { sub: 'Karan Aujla', id: 'MPREb_a', ms: 3_000, plays: 1 });
    const b = name('MEXICO', { sub: 'karan aujla', id: 'MPREb_b', ms: 1_000, plays: 1 });
    const folded = foldAlbums([b, a]);
    expect(folded).toHaveLength(1);
    expect(folded[0]?.id).toBe('MPREb_a');
    expect(folded[0]?.ms).toBe(4_000);
  });

  it('different albums stay apart', () => {
    const folded = foldAlbums([
      name('Positions', { sub: 'Ariana Grande', id: '1', ms: 1, plays: 1 }),
      name('Positions (Deluxe)', { sub: 'Ariana Grande', id: '2', ms: 1, plays: 1 }),
      name('Positions', { sub: 'Someone Else', id: '3', ms: 1, plays: 1 }),
    ]);
    expect(folded).toHaveLength(3);
  });

  it('the day breakdown is summed without touching the inputs', () => {
    const byName = name('Dunki', { sub: 'Arijit Singh', ms: 1_000, plays: 1, days: { '2026-11-16': day(1_000) } });
    const byId = name('Dunki', { sub: 'Arijit Singh', id: 'MPREb_d', ms: 2_000, plays: 1, days: { '2026-11-16': day(2_000) } });
    const folded = foldAlbums([byName, byId]);
    expect(folded[0]?.days['2026-11-16']).toEqual({ ms: 3_000, plays: 2 });
    expect(byId.days['2026-11-16']).toEqual({ ms: 2_000, plays: 1 });
    expect(byId.ms).toBe(2_000);
  });
});

