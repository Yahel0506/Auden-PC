import { describe, expect, it } from 'vitest';
import type { DayStats, StoredBucket, TrackEntry } from '../db/schema';
import {
  buildReplayYear,
  computeReplayYear,
  eligible,
  hueOf,
  isReplayYearSeason,
  personalityOf,
  replayYearOf,
  replayYearRange,
  revealAtMs,
  revealsSong,
  topSongBy,
  YEAR_SLIDES,
  YearSlide,
  type ReplayYearData,
} from './year';
import { ReplayPeriod, type RankedSong, type ReplaySong, type ReplaySummary } from './summary';

// ── Fixtures ────────────────────────────────────────────────────────────────

const hoursWith = (at: Record<number, number>): number[] => Array.from({ length: 24 }, (_, h) => at[h] ?? 0);

const song = (id: string, artist: string, album: string | null = null): ReplaySong => ({
  videoId: id,
  title: `Song ${id}`,
  artist,
  thumbnailUrl: `https://art/${id}`,
  artistId: null,
  albumId: null,
  albumName: album,
});

const ranked = (s: ReplaySong, ms: number, plays: number): RankedSong => ({ song: s, ms, plays });

function summaryOf(over: Partial<ReplaySummary> = {}): ReplaySummary {
  const hourOfDay = hoursWith({ 21: 100 }).map((v) => (v === 0 ? 10 : v));
  return {
    period: ReplayPeriod.YEAR,
    label: { kind: 'YEAR', year: 2026 },
    offset: 0,
    rangeStart: '2025-12-01',
    rangeEnd: '2026-11-30',
    totalMs: 0,
    totalPlays: 0,
    songs: [],
    artists: [],
    albums: [],
    genres: [],
    hourOfDay,
    busiestDay: '2026-03-14',
    busiestDayMs: 3_600_000,
    distinctSongs: 0,
    distinctArtists: 0,
    distinctAlbums: 0,
    since: '2026-01',
    peakHour: 21,
    minutes: 0,
    hours: 0,
    isEmpty: false,
    ...over,
  };
}

const entry = (title: string, ms: number, subtitle: string | null = null) => ({
  title,
  subtitle,
  artworkUrl: `https://art/${title}`,
  browseId: null,
  ms,
  plays: 1,
});

const chart: RankedSong[] = [
  ranked(song('aaaaaaaaaa1', 'Lead'), 9_000_000, 90),
  ranked(song('aaaaaaaaaa2', 'Lead'), 8_000_000, 80),
  ranked(song('aaaaaaaaaa3', 'Second'), 7_000_000, 70),
  ranked(song('aaaaaaaaaa4', 'Third'), 6_000_000, 60),
  ranked(song('aaaaaaaaaa5', 'Lead'), 5_000_000, 50),
  ranked(song('aaaaaaaaaa6', 'Fourth'), 4_000_000, 40),
];

function dataOf(summary: ReplaySummary, months = 3, busiestDaySong: ReplaySong | null = null): ReplayYearData {
  return {
    year: 2026,
    summary,
    dayMs: { '2026-03-14': 3_600_000 },
    monthTops: Array.from({ length: months }, (_, i) => ({
      month: `2026-${String(i + 1).padStart(2, '0')}`,
      song: chart[i % chart.length]!,
    })),
    busiestDaySong,
  };
}

const full = () =>
  buildReplayYear(
    dataOf(
      summaryOf({
        songs: chart,
        artists: [entry('Lead', 10_000), entry('Second', 9_000), entry('Third', 8_000), entry('Fourth', 7_000)],
        albums: [entry('Album 0', 300), entry('Album 1', 200), entry('Album 2', 100)],
        genres: [entry('genre 0', 100), entry('genre 1', 100)],
        distinctSongs: chart.length,
        distinctArtists: 4,
        distinctAlbums: 3,
      }),
    ),
  );

// ── Personality, season and range ───────────────────────────────────────────

describe('listening personality', () => {
  it('late listening is a night owl', () => {
    expect(personalityOf(hoursWith({ 23: 40, 1: 20, 14: 60, 18: 60 }))).toBe('NIGHT_OWL');
  });

  it('morning listening is an early riser', () => {
    expect(personalityOf(hoursWith({ 7: 50, 15: 50, 19: 40 }))).toBe('EARLY_BIRD');
  });

  it('an even day is around the clock', () => {
    expect(personalityOf(Array.from({ length: 24 }, () => 10))).toBe('ALL_DAY');
  });

  it('a stretch of the day that clearly leads gives its label', () => {
    expect(personalityOf(hoursWith({ 19: 60, 20: 60, 12: 10 }))).toBe('GOLDEN_HOUR');
    expect(personalityOf(hoursWith({ 11: 50, 12: 50, 20: 10 }))).toBe('DAYTIME');
  });

  it('nothing heard has no personality', () => {
    expect(personalityOf(Array.from({ length: 24 }, () => 0))).toBeNull();
  });
});

describe('the Replay year season and range', () => {
  it('the banner is up only through December, for the year that is ending', () => {
    expect(replayYearOf(new Date(2026, 11, 1, 9))).toBe(2026);
    expect(replayYearOf(new Date(2026, 11, 31, 23))).toBe(2026);
    expect(replayYearOf(new Date(2026, 10, 30, 12))).toBeNull();
    expect(replayYearOf(new Date(2027, 0, 1, 12))).toBeNull();
    expect(isReplayYearSeason(new Date(2026, 11, 15))).toBe(true);
    expect(isReplayYearSeason(new Date(2026, 9, 15))).toBe(false);
  });

  it('a Replay year runs from 1 December of the year before to 30 November of the year', () => {
    expect(replayYearRange(2026)).toEqual({ start: '2025-12-01', end: '2026-11-30' });
    // A leap year: February 29 falls inside the Replay of 2028, which ends on 30 November.
    expect(replayYearRange(2028)).toEqual({ start: '2027-12-01', end: '2028-11-30' });
  });
});

// ── The cards ───────────────────────────────────────────────────────────────

describe('the year story cards', () => {
  it('cards with too little to say are left out', () => {
    const small = buildReplayYear(dataOf(summaryOf({ songs: chart.slice(0, 2), artists: [entry('Lead', 10_000)] }), 1));
    expect(small.slides).not.toContain(YearSlide.TOP_ARTISTS);
    expect(small.slides).not.toContain(YearSlide.TOP_SONGS);
    expect(small.slides).not.toContain(YearSlide.ALBUMS);
    expect(small.slides).not.toContain(YearSlide.GENRES);
    expect(small.slides).not.toContain(YearSlide.MONTHS);
    expect(small.slides).toContain(YearSlide.SONG_REVEAL);
    expect(small.slides.at(-1)).toBe(YearSlide.SUMMARY);
  });

  it('the slides are told in the phone order', () => {
    expect(YEAR_SLIDES).toHaveLength(26);
    expect(YEAR_SLIDES[0]).toBe('OPENER');
    expect(YEAR_SLIDES.at(-1)).toBe('SUMMARY');
    expect(YEAR_SLIDES.indexOf('ARTIST_REVEAL')).toBeLessThan(YEAR_SLIDES.indexOf('SONG_TEASE'));
  });

  it('a slide with nothing to count is not told: a busiest-day card needs a busiest day with listening', () => {
    const quiet = summaryOf({ busiestDayMs: 0 });
    expect(eligible(YearSlide.BUSIEST_DAY, dataOf(quiet), 'ALL_DAY')).toBe(false);
    expect(eligible(YearSlide.BUSIEST_SONG, dataOf(summaryOf()), 'ALL_DAY')).toBe(false);
    expect(eligible(YearSlide.BUSIEST_SONG, dataOf(summaryOf(), 3, song('x', 'y')), 'ALL_DAY')).toBe(true);
  });

  it('the first place of a countdown is kept back for its own reveal, and the song countdown never plays it early', () => {
    const plan = full();
    const top = chart[0]!.song.videoId;
    const songCards: YearSlide[] = [YearSlide.SONG_TEASE, YearSlide.SONG_THIRD, YearSlide.SONG_SECOND];
    for (const slide of songCards) expect(plan.clips.get(slide)?.videoId).not.toBe(top);
    expect(plan.clips.get(YearSlide.SONG_REVEAL)?.videoId).toBe(top);
    expect(plan.clips.get(YearSlide.TOP_SONGS)?.videoId).toBe(top);
    expect(plan.clips.get(YearSlide.SUMMARY)?.videoId).toBe(top);
  });

  it('the artist and album reveals play that artist or album, as the phone plans them', () => {
    // The phone's planner takes the artist's best song with no song kept back, so the number one can be the
    // top artist's card too. The phone's own unit test expects the second song there; see the report.
    const plan = full();
    expect(plan.clips.get(YearSlide.ARTIST_REVEAL)?.videoId).toBe('aaaaaaaaaa1');
    expect(plan.clips.get(YearSlide.ARTIST_THIRD)?.videoId).toBe('aaaaaaaaaa4');
    expect(plan.clips.get(YearSlide.ARTIST_SECOND)?.videoId).toBe('aaaaaaaaaa3');
  });

  it('a stretch of cards shares one song, and different stretches do not reuse a song they already have', () => {
    const plan = full();
    // Cards within one stretch are told as one: the reveal and the list after it share the first place's song.
    expect(plan.clips.get(YearSlide.ARTIST_REVEAL)).toEqual(plan.clips.get(YearSlide.TOP_ARTISTS));
    expect(plan.clips.get(YearSlide.SONG_REVEAL)).toEqual(plan.clips.get(YearSlide.TOP_SONGS));
    expect(plan.clips.get(YearSlide.ALBUM_REVEAL)).toEqual(plan.clips.get(YearSlide.ALBUMS));
    // A card with nothing of its own takes a song from further down the year, not the number one.
    expect(plan.clips.get(YearSlide.OPENER)?.videoId).toBe('aaaaaaaaaa6');
  });

  it('the picture a card is coloured from is its artist or its sleeve', () => {
    const plan = full();
    expect(plan.pictureOf(YearSlide.ARTIST_REVEAL)).toBe('https://art/Lead');
    expect(plan.pictureOf(YearSlide.ALBUM_SECOND)).toBe('https://art/Album 1');
    expect(plan.pictureOf(YearSlide.SONG_REVEAL)).toBe('https://art/aaaaaaaaaa1');
    expect(plan.pictureOf(YearSlide.OPENER)).toBe('https://art/aaaaaaaaaa6');
  });

  it('each card has its own hue, in the phone order, and each reveal has its timing', () => {
    expect(hueOf(YearSlide.OPENER)).toBe(0);
    expect(hueOf(YearSlide.MINUTES_TEASE)).toBe(40);
    expect(hueOf(YEAR_SLIDES[13]!)).toBe(hueOf(YEAR_SLIDES[0]!));
    expect(revealAtMs(YearSlide.OPENER)).toBe(3_800);
    expect(revealAtMs(YearSlide.ARTIST_REVEAL)).toBe(3_200);
    expect(revealAtMs(YearSlide.SONG_REVEAL)).toBe(6_800);
    expect(revealAtMs(YearSlide.SONG_SECOND)).toBe(900 + 3_200 + 1_250);
    expect(revealsSong(YearSlide.SONG_THIRD)).toBe(true);
    expect(revealsSong(YearSlide.ARTIST_THIRD)).toBe(false);
  });
});

describe('topSongBy', () => {
  it('matches on the lead artist of each credit, skipping any avoided song', () => {
    const songs = [
      ranked(song('a', 'Lead & Guest'), 3, 3),
      ranked(song('b', 'Lead'), 2, 2),
      ranked(song('c', 'Guest & Lead'), 1, 1),
    ];
    expect(topSongBy(songs, 'lead', new Set())?.videoId).toBe('a');
    expect(topSongBy(songs, 'Lead', new Set(['a']))?.videoId).toBe('b');
    expect(topSongBy(songs, 'Nobody', new Set())).toBeNull();
  });
});

// ── Replay year data from the buckets ───────────────────────────────────────

describe('computeReplayYear', () => {
  const H = 3_600_000;
  const track = (id: string, days: Record<string, DayStats>, ms: number): TrackEntry => ({
    id,
    title: `Title ${id}`,
    artist: 'Artist',
    album: null,
    albumId: null,
    artistId: null,
    art: `https://art/${id}`,
    ms,
    plays: 1,
    last: 0,
    days,
  });
  const bucket = (month: string, over: Partial<StoredBucket>): StoredBucket => ({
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

  const buckets = [
    bucket('2025-11', { tracks: [track('old', { '2025-11-10': { ms: H, plays: 1 } }, H)], days: { 10: H } }),
    bucket('2025-12', { tracks: [track('dec', { '2025-12-05': { ms: H, plays: 1 } }, H)], days: { 5: H } }),
    bucket('2026-03', {
      tracks: [track('spring', { '2026-03-14': { ms: 2 * H, plays: 2 } }, 2 * H)],
      days: { 14: 2 * H },
    }),
    bucket('2026-11', {
      tracks: [track('late', { '2026-11-30': { ms: 3 * H, plays: 3 } }, 3 * H)],
      days: { 30: 3 * H },
    }),
    bucket('2026-12', { tracks: [track('future', { '2026-12-01': { ms: 9 * H, plays: 9 } }, 9 * H)], days: { 1: 9 * H } }),
  ];

  it('takes December of the year before to November of the year, and nothing from 1 December on', () => {
    const data = computeReplayYear(buckets, 2026);
    expect(Object.keys(data.dayMs).sort()).toEqual(['2025-12-05', '2026-03-14', '2026-11-30']);
    expect(data.summary.songs.map((s) => s.song.videoId)).toEqual(['late', 'spring', 'dec']);
    expect(data.summary.label).toEqual({ kind: 'YEAR', year: 2026 });
    expect(data.summary.rangeStart).toBe('2025-12-01');
    expect(data.summary.rangeEnd).toBe('2026-11-30');
    expect(data.summary.since).toBe('2025-12');
  });

  it('keeps a top song for each month, oldest first, and the busiest day\'s own song', () => {
    const data = computeReplayYear(buckets, 2026);
    expect(data.monthTops.map((m) => [m.month, m.song.song.videoId])).toEqual([
      ['2025-12', 'dec'],
      ['2026-03', 'spring'],
      ['2026-11', 'late'],
    ]);
    // The busiest day is 30 November (3 hours) by the bucket totals; its song is the one played that day.
    expect(data.summary.busiestDay).toBe('2026-11-30');
    expect(data.busiestDaySong?.videoId).toBe('late');
  });

  it('a year with nothing in its range is empty, with no month tops', () => {
    const data = computeReplayYear(buckets, 2031);
    expect(data.summary.isEmpty).toBe(true);
    expect(data.monthTops).toEqual([]);
    expect(data.busiestDaySong).toBeNull();
  });

  it('the year\'s data plans to a story with a personality taken from its hours', () => {
    const withHours = bucket('2026-02', {
      tracks: [track('night', {}, H)],
      hours: hoursWith({ 23: H }),
    });
    const plan = buildReplayYear(computeReplayYear([withHours], 2026));
    expect(plan.personality).toBe('NIGHT_OWL');
    expect(plan.slides).toContain(YearSlide.PERSONALITY);
  });
});

