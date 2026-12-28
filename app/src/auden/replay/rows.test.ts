import { describe, expect, it } from 'vitest';
import {
  albumRows,
  artistRows,
  cardsOf,
  formatDay,
  formatHour,
  formatListening,
  formatMinutes,
  genreRows,
  grouped,
  periodShort,
  songRows,
  storyArtwork,
  storyHeadline,
  storyHue,
  storyPages,
  ReplayStoryPage,
  type HeadlineRun,
} from './rows';
import { ReplayPeriod, type ReplaySummary } from './summary';

const base = (over: Partial<ReplaySummary> = {}): ReplaySummary => ({
  period: ReplayPeriod.MONTH,
  label: { kind: 'MONTH', year: 2026, month: 11 },
  offset: -1,
  rangeStart: '2026-11-01',
  rangeEnd: '2026-11-30',
  totalMs: 0,
  totalPlays: 0,
  songs: [],
  artists: [],
  albums: [],
  genres: [],
  hourOfDay: new Array<number>(24).fill(0),
  busiestDay: null,
  busiestDayMs: 0,
  distinctSongs: 0,
  distinctArtists: 0,
  distinctAlbums: 0,
  since: '2026-11',
  peakHour: null,
  minutes: 0,
  hours: 0,
  isEmpty: true,
  ...over,
});

const song = (id: string, artist: string, art: string | null = `https://art/${id}`) => ({
  videoId: id,
  title: `Song ${id}`,
  artist,
  thumbnailUrl: art,
  artistId: null,
  albumId: null,
  albumName: null,
});

/** The text of a headline's keys, with literal runs as they are, for checking the sentence's shape. */
const shape = (runs: HeadlineRun[]) => runs.map((r) => ('key' in r ? r.key : r.literal));

describe('number and time formatting', () => {
  it('groups numbers in the listener\'s locale', () => {
    expect(grouped(1_284, 'en-US')).toBe('1,284');
    expect(grouped(1_284, 'de-DE')).toBe('1.284');
    expect(formatMinutes(1_284 * 60_000, 'en-US')).toBe('1,284');
  });

  it('lists time in the largest unit that still says something', () => {
    expect(formatListening(45 * 60_000, 'en-US')).toEqual({ kind: 'MINUTES', minutes: '45' });
    expect(formatListening(90 * 60_000, 'en-US')).toEqual({ kind: 'HOURS_MINUTES', hours: '1', minutes: '30' });
    expect(formatListening(1_500 * 60_000, 'en-US')).toEqual({ kind: 'GROUPED_MINUTES', minutes: '1,500' });
    // Up to a day's worth (1,439 minutes) is hours; from 1,440 minutes on it is grouped minutes, as the phone does.
    expect(formatListening(1_439 * 60_000, 'en-US').kind).toBe('HOURS_MINUTES');
    expect(formatListening(1_440 * 60_000, 'en-US').kind).toBe('GROUPED_MINUTES');
  });

  it('writes an hour the way the locale does', () => {
    expect(formatHour(0, 'en-US')).toBe('12 AM');
    expect(formatHour(12, 'en-US')).toBe('12 PM');
    expect(formatHour(15, 'en-US')).toBe('3 PM');
    expect(formatHour(15, 'de-DE')).toMatch(/15/);
    expect(formatHour(15, 'es')).toBe('15:00');
  });

  it('writes a day in words, reading the date in UTC so no time zone moves it', () => {
    expect(formatDay('2026-08-14', 'en-US')).toBe('August 14');
    expect(formatDay('2026-08-14', 'en-US', true)).toBe('Aug 14');
    expect(formatDay('2026-12-01', 'en-US')).toBe('December 1');
    expect(formatDay('2026-08-14', 'de-DE')).toBe('14. August');
    expect(formatDay('not a day', 'en-US')).toBe('not a day');
  });

  it('names a past week, month or year for the period row, and leaves this week to the UI', () => {
    expect(periodShort(ReplayPeriod.WEEK, -1, '2026-12-07', 'en-US')).toBe('Dec 7 – Dec 13');
    expect(periodShort(ReplayPeriod.WEEK, 0, '2026-12-14', 'en-US')).toBeNull();
    // Lower case, as the phone writes a month in the period row.
    expect(periodShort(ReplayPeriod.MONTH, -1, '2026-11-01', 'en-US')).toBe('nov');
    expect(periodShort(ReplayPeriod.YEAR, -1, '2025-01-01', 'en-US')).toBe('2025');
    expect(periodShort(ReplayPeriod.ALL_TIME, 0, null, 'en-US')).toBeNull();
  });
});

describe('chart rows', () => {
  const summary = base({
    songs: [
      { song: song('a', 'Lead'), ms: 3_000, plays: 3 },
      { song: song('b', '  '), ms: 2_000, plays: 2 },
      { song: song('c', 'Third'), ms: 1_000, plays: 1 },
    ],
    artists: [
      { title: 'Lead', subtitle: null, artworkUrl: 'https://art/lead', browseId: 'UC1', ms: 3_000, plays: 3 },
      { title: 'Second', subtitle: null, artworkUrl: null, browseId: null, ms: 2_000, plays: 2 },
    ],
    albums: [
      { title: 'Record', subtitle: 'Lead', artworkUrl: 'https://art/record', browseId: null, ms: 4_000, plays: 4 },
    ],
    genres: [{ title: 'Pop', subtitle: null, artworkUrl: 'https://art/lead', browseId: null, ms: 3_000, plays: 3 }],
  });

  it('ranks songs from one, with a blank artist left unshown', () => {
    const rows = songRows(summary, 2);
    expect(rows.map((r) => [r.rank, r.key])).toEqual([[1, 'a'], [2, 'b']]);
    expect(rows[1]?.subtitle).toBeNull();
    expect(rows[0]?.subtitle).toBe('Lead');
  });

  it('keeps an artist\'s picture, an album\'s subtitle, and drops a genre\'s artwork', () => {
    expect(artistRows(summary, 5)[0]).toMatchObject({ key: 'Lead', artworkUrl: 'https://art/lead' });
    expect(albumRows(summary, 5)[0]).toMatchObject({ key: 'Record|Lead', subtitle: 'Lead', artworkUrl: 'https://art/record' });
    expect(genreRows(summary, 5)[0]).toMatchObject({ key: 'Pop', artworkUrl: null, subtitle: null });
  });
});

describe('hero cards', () => {
  it('leaves out any category with nothing in it', () => {
    const cards = cardsOf(base({ totalMs: 60 * 60_000, totalPlays: 12, label: { kind: 'MONTH', year: 2026, month: 11 } }), 'en-US');
    expect(cards.map((c) => c.kind)).toEqual(['MINUTES']);
    expect(cards[0]?.value).toBe('60');
    expect(cards[0]?.details).toEqual([
      { kind: 'PLAYS', count: 12, value: '12' },
      { kind: 'LABEL', label: { kind: 'MONTH', year: 2026, month: 11 } },
    ]);
  });

  it('shows the four facts in navigation order, each with its page', () => {
    const summary = base({
      totalMs: 90 * 60_000,
      totalPlays: 5,
      songs: [{ song: song('a', 'Lead'), ms: 60_000, plays: 2 }],
      artists: [{ title: 'Lead', subtitle: null, artworkUrl: 'https://art/lead', browseId: null, ms: 90 * 60_000, plays: 4 }],
      albums: [{ title: 'Record', subtitle: 'Lead', artworkUrl: null, browseId: null, ms: 30 * 60_000, plays: 1 }],
    });
    const cards = cardsOf(summary, 'en-US');
    expect(cards.map((c) => [c.kind, c.page])).toEqual([
      ['MINUTES', 'MINUTES'],
      ['TOP_SONG', 'SONGS'],
      ['TOP_ARTIST', 'ARTISTS'],
      ['TOP_ALBUM', 'ALBUMS'],
    ]);
    expect(cards[2]?.details[0]).toEqual({ kind: 'LISTENING', amount: { kind: 'HOURS_MINUTES', hours: '1', minutes: '30' } });
    expect(cards[3]?.details).toEqual([
      { kind: 'TEXT', text: 'Lead' },
      { kind: 'LISTENING', amount: { kind: 'MINUTES', minutes: '30' } },
    ]);
  });
});

describe('story pages', () => {
  it('leaves out the albums and genres pages when there are none', () => {
    expect(storyPages(base())).toEqual(['INTRO', 'MINUTES', 'ARTISTS', 'SONGS', 'HABITS', 'SUMMARY']);
    const withBoth = storyPages(base({
      albums: [{ title: 'R', subtitle: null, artworkUrl: null, browseId: null, ms: 1, plays: 1 }],
      genres: [{ title: 'Pop', subtitle: null, artworkUrl: null, browseId: null, ms: 1, plays: 1 }],
    }));
    expect(withBoth).toContain('ALBUMS');
    expect(withBoth).toContain('GENRES');
  });

  it('gives each page its hue, irregular on purpose', () => {
    const hues = storyPages(base({
      albums: [{ title: 'R', subtitle: null, artworkUrl: null, browseId: null, ms: 1, plays: 1 }],
      genres: [{ title: 'Pop', subtitle: null, artworkUrl: null, browseId: null, ms: 1, plays: 1 }],
    })).map(storyHue);
    expect(hues).toEqual([0, 40, 145, 95, 195, 240, 285, 325]);
    expect(new Set(hues).size).toBe(hues.length);
  });

  it('pins the page\'s own cover where it is about one thing, else walks the pool', () => {
    const summary = base({
      songs: [{ song: song('a', 'Lead'), ms: 3, plays: 1 }, { song: song('b', 'Other'), ms: 2, plays: 1 }],
      artists: [{ title: 'Lead', subtitle: null, artworkUrl: 'https://art/artist', browseId: null, ms: 3, plays: 1 }],
    });
    expect(storyArtwork(summary, ReplayStoryPage.SONGS)).toBe('https://art/a');
    expect(storyArtwork(summary, ReplayStoryPage.ARTISTS)).toBe('https://art/artist');
    // The pool is the songs' sleeves then the artists': a page with no cover of its own takes one by its place.
    const pool = ['https://art/a', 'https://art/b', 'https://art/artist'];
    // HABITS is the seventh page (ordinal 6), so it takes pool[6 % 3].
    expect(storyArtwork(summary, ReplayStoryPage.HABITS)).toBe(pool[6 % pool.length]);
    expect(storyArtwork(base(), ReplayStoryPage.HABITS)).toBeNull();
  });
});

describe('headline runs', () => {
  it('a week\'s songs page uses the week wording and a month\'s the month\'s', () => {
    const week = base({ period: ReplayPeriod.WEEK, totalPlays: 7 });
    const month = base({ period: ReplayPeriod.MONTH, totalPlays: 7 });
    expect(shape(storyHeadline(week, 'SONGS', 'en-US'))).toContain('replay_songs_end_week');
    expect(shape(storyHeadline(month, 'SONGS', 'en-US'))).toContain('replay_songs_end');
  });

  it('the habits sentence counts songs and artists with their plural values, and ends on a stop', () => {
    const runs = storyHeadline(base({ distinctSongs: 1_284, distinctArtists: 3 }), 'HABITS', 'en-US');
    expect(shape(runs)).toEqual([
      'replay_habits_start',
      ' ',
      'replay_song_count',
      ' ',
      'replay_habits_middle',
      ' ',
      'replay_artist_count',
      '.',
    ]);
    const songs = runs[2];
    expect(songs && 'params' in songs && songs.params).toEqual({ count: 1_284, value: '1,284' });
  });

  it('the summary sentence names a month as data, and a week by its wording', () => {
    const runs = storyHeadline(base(), 'SUMMARY', 'en-US');
    const label = runs[2];
    expect(label && 'params' in label && label.params).toEqual({ label: { kind: 'MONTH', year: 2026, month: 11 } });
    expect(label?.bold).toBe(true);
    expect(shape(storyHeadline(base({ period: ReplayPeriod.WEEK }), 'SUMMARY', 'en-US'))[2]).toBe('replay_summary_end_week');
  });

  it('the intro carries the brand name as a bold literal, not a key', () => {
    const runs = storyHeadline(base(), 'INTRO', 'en-US');
    expect(runs[2]).toEqual({ bold: true, literal: 'Auden Rewind' });
  });
});
