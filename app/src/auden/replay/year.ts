import type { StoredBucket } from '../db/schema';
import { primaryArtist } from '../stats/credit';
import {
  addBucket,
  isoDay,
  monthOf,
  newAccumulator,
  rankSongs,
  summarizeAccumulator,
  ReplayPeriod,
  type IsoDay,
  type IsoMonth,
  type RankedSong,
  type ReplaySong,
  type ReplaySummary,
  type SummaryOptions,
} from './summary';

/**
 * Replay Year, the year story of the phone (ReplayYearModel, ListeningStats.year), as data.
 *
 * A Replay year runs from 1 December of the year before to 30 November of the year: what is heard from
 * 1 December on is the next year's. Nothing here plays audio or touches a video, and nothing is chosen by
 * listening: the chorus/best-part logic is in bestPart.ts and works from curves and lyrics alone.
 */

/** The cards of the year story, in the order they are told. Same order as the phone's YearSlide. */
export const YearSlide = {
  OPENER: 'OPENER',
  MINUTES_TEASE: 'MINUTES_TEASE',
  MINUTES: 'MINUTES',
  BUSIEST_DAY: 'BUSIEST_DAY',
  BUSIEST_SONG: 'BUSIEST_SONG',
  CLOCK: 'CLOCK',
  PERSONALITY: 'PERSONALITY',
  GENRES: 'GENRES',
  ARTIST_TEASE: 'ARTIST_TEASE',
  ARTIST_THIRD: 'ARTIST_THIRD',
  ARTIST_SECOND: 'ARTIST_SECOND',
  ARTIST_REVEAL: 'ARTIST_REVEAL',
  TOP_ARTISTS: 'TOP_ARTISTS',
  ALBUM_TEASE: 'ALBUM_TEASE',
  ALBUM_THIRD: 'ALBUM_THIRD',
  ALBUM_SECOND: 'ALBUM_SECOND',
  ALBUM_REVEAL: 'ALBUM_REVEAL',
  ALBUMS: 'ALBUMS',
  SONG_TEASE: 'SONG_TEASE',
  SONG_THIRD: 'SONG_THIRD',
  SONG_SECOND: 'SONG_SECOND',
  SONG_REVEAL: 'SONG_REVEAL',
  TOP_SONGS: 'TOP_SONGS',
  MONTHS: 'MONTHS',
  DISCOVERY: 'DISCOVERY',
  SUMMARY: 'SUMMARY',
} as const;
export type YearSlide = (typeof YearSlide)[keyof typeof YearSlide];

export const YEAR_SLIDES: readonly YearSlide[] = Object.values(YearSlide);

/** How far into its card a slide's big moment lands, in ms. Same timings as the phone. */
const OPENER_QUESTION_MS = 2_600;
const SONG_INTRO_MS = 900;
const SONG_SEARCH_MS = 3_200;
const SONG_TOP_SEARCH_MS = 4_800;

export function revealAtMs(slide: YearSlide): number {
  switch (slide) {
    case 'OPENER':
      return OPENER_QUESTION_MS + 1_200;
    case 'MINUTES_TEASE':
    case 'ARTIST_TEASE':
    case 'ALBUM_TEASE':
    case 'SONG_TEASE':
      return 700;
    case 'SONG_THIRD':
    case 'SONG_SECOND':
      return SONG_INTRO_MS + SONG_SEARCH_MS + 1_250;
    case 'SONG_REVEAL':
      return SONG_INTRO_MS + SONG_TOP_SEARCH_MS + 1_100;
    case 'ARTIST_THIRD':
    case 'ARTIST_SECOND':
      return 2_400;
    case 'ARTIST_REVEAL':
      return 3_200;
    case 'ALBUM_REVEAL':
      return 1_600;
    case 'ALBUM_THIRD':
    case 'ALBUM_SECOND':
      return 1_100;
    default:
      return 1_000;
  }
}

/** Whether a slide's song waits for its reveal: a song's place, where the song playing would give it away. */
export function revealsSong(slide: YearSlide): boolean {
  return slide === 'SONG_THIRD' || slide === 'SONG_SECOND' || slide === 'SONG_REVEAL';
}

// Irregular steps for the reason in the phone's storyHue: an even walk looks like a demo.
const HUES = [0, 40, 75, 120, 160, 205, 235, 270, 300, 330, 20, 100, 180] as const;

/** Where a slide's palette sits on the colour wheel, in degrees. */
export function hueOf(slide: YearSlide): number {
  return HUES[YEAR_SLIDES.indexOf(slide) % HUES.length]!;
}

export type ListeningPersonality = 'NIGHT_OWL' | 'EARLY_BIRD' | 'GOLDEN_HOUR' | 'DAYTIME' | 'ALL_DAY';

/**
 * What the clock says about when someone listens, from milliseconds per hour. A label only when a stretch
 * of the day clearly leads; anything more even is ALL_DAY. Null with nothing heard.
 */
export function personalityOf(hours: readonly number[]): ListeningPersonality | null {
  const total = hours.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return null;
  const share = (from: number, to: number) => {
    let sum = 0;
    for (let h = from; h <= to; h++) sum += hours[h] ?? 0;
    return sum / total;
  };
  const night = share(22, 23) + share(0, 3);
  const morning = share(5, 9);
  const evening = share(17, 21);
  const daytime = share(10, 16);
  if (night >= 0.3) return 'NIGHT_OWL';
  if (morning >= 0.3) return 'EARLY_BIRD';
  if (evening >= 0.4) return 'GOLDEN_HOUR';
  if (daytime >= 0.5) return 'DAYTIME';
  return 'ALL_DAY';
}

/** The first and last day of a Replay year: 1 December of the year before, to 30 November of the year. */
export function replayYearRange(year: number): { start: IsoDay; end: IsoDay } {
  return { start: isoDay(year - 1, 12, 1), end: isoDay(year, 11, 30) };
}

/** The year whose story is up on [now]: only in December, for the year that is ending. Null otherwise. */
export function replayYearOf(now: Date): number | null {
  return now.getMonth() === 11 ? now.getFullYear() : null;
}

/** Whether the year-story banner is up: 1 to 31 December. */
export function isReplayYearSeason(now: Date): boolean {
  return replayYearOf(now) !== null;
}

export interface ReplayYearData {
  year: number;
  summary: ReplaySummary;
  /** Milliseconds listened per day, keyed `YYYY-MM-DD`. Days with nothing are absent. */
  dayMs: Record<IsoDay, number>;
  /** Each month's top song, oldest month first. Months with nothing are absent. */
  monthTops: { month: IsoMonth; song: RankedSong }[];
  /** The song played most on the busiest day, when the months kept per-day counts. */
  busiestDaySong: ReplaySong | null;
}

/** The year's data from the stored buckets. Months outside the Replay year are ignored. */
export function computeReplayYear(buckets: readonly StoredBucket[], year: number, options: SummaryOptions = {}): ReplayYearData {
  const { start, end } = replayYearRange(year);
  const first = monthOf(start);
  const last = monthOf(end);
  const months = buckets
    .filter((b) => b.month >= first && b.month <= last)
    .sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0));

  const acc = newAccumulator();
  const dayMs: Record<IsoDay, number> = {};
  const monthTops: { month: IsoMonth; song: RankedSong }[] = [];
  for (const bucket of months) {
    addBucket(acc, bucket, null);
    for (const [dom, ms] of Object.entries(bucket.days)) {
      const date = `${bucket.month}-${String(Number(dom)).padStart(2, '0')}`;
      dayMs[date] = (dayMs[date] ?? 0) + ms;
    }
    // A month on its own, for its top song only, ranked the same way as the year.
    const single = newAccumulator();
    addBucket(single, bucket, null);
    const top = rankSongs(single)[0];
    if (top) monthTops.push({ month: bucket.month, song: top });
  }

  // Built as the YEAR period of the Replay's last day, then relabelled: a Replay year starts in the year before.
  const summary = summarizeAccumulator(acc, ReplayPeriod.YEAR, end, 0, options);
  const yearSummary: ReplaySummary = { ...summary, label: { kind: 'YEAR', year }, rangeStart: start, rangeEnd: end };

  // The song that carried the busiest day: the track whose entry for that date is biggest.
  let busiestDaySong: ReplaySong | null = null;
  const busiest = yearSummary.busiestDay;
  if (busiest) {
    const month = monthOf(busiest);
    const perTrack = new Map<string, number>();
    for (const bucket of months) {
      if (bucket.month !== month) continue;
      for (const t of bucket.tracks) {
        const ms = t.days[busiest]?.ms ?? 0;
        if (ms > 0) perTrack.set(t.id, (perTrack.get(t.id) ?? 0) + ms);
      }
    }
    let bestId: string | null = null;
    let bestMs = 0;
    for (const [id, ms] of perTrack) {
      if (ms > bestMs) {
        bestId = id;
        bestMs = ms;
      }
    }
    busiestDaySong = yearSummary.songs.find((s) => s.song.videoId === bestId)?.song ?? null;
  }

  return { year, summary: yearSummary, dayMs, monthTops, busiestDaySong };
}

// ── The year's cards ────────────────────────────────────────────────────────

/** The top five songs are kept for the cards about the top of the chart. */
const TOP_RESERVED = 5;

/** The song most played by [artist] other than any in [avoid], matched on each credit's lead artist. */
export function topSongBy(songs: readonly RankedSong[], artist: string, avoid: ReadonlySet<string>): ReplaySong | null {
  const want = artist.trim().toLowerCase();
  return (
    songs.find(
      (ranked) =>
        !avoid.has(ranked.song.videoId) &&
        (primaryArtist(ranked.song.artist) ?? ranked.song.artist).trim().toLowerCase() === want,
    )?.song ?? null
  );
}

/** Whether a slide is told at all, given what the year holds. */
export function eligible(slide: YearSlide, data: ReplayYearData, personality: ListeningPersonality | null): boolean {
  const s = data.summary;
  switch (slide) {
    case 'BUSIEST_DAY':
      return s.busiestDay !== null && s.busiestDayMs > 0;
    case 'BUSIEST_SONG':
      return s.busiestDay !== null && s.busiestDayMs > 0 && data.busiestDaySong !== null;
    case 'CLOCK':
      return personality !== null && s.peakHour !== null;
    case 'PERSONALITY':
      return personality !== null;
    case 'GENRES':
      return s.genres.length > 0;
    case 'ARTIST_TEASE':
    case 'ARTIST_SECOND':
    case 'ALBUM_TEASE':
    case 'ALBUM_SECOND':
    case 'SONG_TEASE':
    case 'SONG_SECOND':
      return countOf(slide, s) >= 2;
    case 'ARTIST_THIRD':
    case 'ALBUM_THIRD':
    case 'SONG_THIRD':
    case 'TOP_ARTISTS':
    case 'ALBUMS':
    case 'TOP_SONGS':
      return countOf(slide, s) >= 3;
    case 'ARTIST_REVEAL':
    case 'ALBUM_REVEAL':
    case 'SONG_REVEAL':
      return countOf(slide, s) >= 1;
    case 'MONTHS':
      return data.monthTops.length >= 2;
    default:
      return true;
  }
}

function countOf(slide: YearSlide, s: ReplaySummary): number {
  if (slide.startsWith('ARTIST') || slide === 'TOP_ARTISTS') return s.artists.length;
  if (slide.startsWith('ALBUM') || slide === 'ALBUMS') return s.albums.length;
  return s.songs.length;
}

export interface ReplayYear {
  year: number;
  data: ReplayYearData;
  personality: ListeningPersonality | null;
  /** The slides told, in order. */
  slides: YearSlide[];
  /** Each told slide's song, or null for one with nothing fitting to play. */
  clips: Map<YearSlide, ReplaySong | null>;
  /** The picture a slide is coloured from, or null. */
  pictureOf: (slide: YearSlide) => string | null;
}

/**
 * Plans the year story: which slides are told, and the one song each stretch of cards is about. The
 * number-one song is kept for its own reveal; neighbouring cards are not scored by the same song.
 */
export function buildReplayYear(data: ReplayYearData, options: SummaryOptions = {}): ReplayYear {
  const summary = data.summary;
  const personality = personalityOf(summary.hourOfDay);
  const slides = YEAR_SLIDES.filter((s) => eligible(s, data, personality));
  const clips = planClips(data, slides, options);
  return {
    year: data.year,
    data,
    personality,
    slides,
    clips,
    pictureOf: (slide) => pictureOf(slide, data, clips),
  };
}

function planClips(data: ReplayYearData, slides: readonly YearSlide[], options: SummaryOptions): Map<YearSlide, ReplaySong | null> {
  const summary = data.summary;
  const songs = summary.songs;
  const song = (i: number): ReplaySong | null => songs[i]?.song ?? null;
  const byArtist = (i: number): ReplaySong | null => {
    const artist = summary.artists[i]?.title;
    return artist ? topSongBy(songs, artist, new Set()) : null;
  };
  const byAlbum = (i: number): ReplaySong | null => {
    const album = summary.albums[i]?.title?.trim().toLowerCase();
    if (!album) return null;
    return songs.find((s) => s.song.albumName?.trim().toLowerCase() === album)?.song ?? null;
  };
  const topGenre = summary.genres[0]?.title;
  const genreArtist = topGenre
    ? summary.artists.find((a) => (options.genresOf?.(a.title) ?? []).includes(topGenre))?.title
    : undefined;

  // Each stretch of cards shares one song. A stretch with no song of its own takes the next one, unused.
  const stretches: [YearSlide[], ReplaySong | null][] = [
    [['OPENER', 'MINUTES_TEASE', 'MINUTES'], null],
    [['BUSIEST_DAY', 'BUSIEST_SONG'], data.busiestDaySong],
    [['CLOCK', 'PERSONALITY', 'GENRES'], genreArtist ? topSongBy(songs, genreArtist, new Set()) : null],
    [['ARTIST_TEASE'], null],
    [['ARTIST_THIRD'], byArtist(2)],
    [['ARTIST_SECOND'], byArtist(1)],
    [['ARTIST_REVEAL', 'TOP_ARTISTS'], byArtist(0)],
    [['ALBUM_TEASE'], null],
    [['ALBUM_THIRD'], byAlbum(2)],
    [['ALBUM_SECOND'], byAlbum(1)],
    [['ALBUM_REVEAL', 'ALBUMS'], byAlbum(0)],
    [['SONG_TEASE'], null],
    [['SONG_THIRD'], song(2)],
    [['SONG_SECOND'], song(1)],
    [['SONG_REVEAL', 'TOP_SONGS'], song(0)],
    [['MONTHS', 'DISCOVERY'], data.monthTops[data.monthTops.length - 1]?.song.song ?? null],
    [['SUMMARY'], song(0)],
  ];

  const used = new Set<string>();
  for (const [, own] of stretches) if (own) used.add(own.videoId);
  // Songs from further down the year, then the top five in reverse, so the top five play last.
  const rest = [...songs.slice(TOP_RESERVED).map((s) => s.song), ...songs.slice(0, TOP_RESERVED).map((s) => s.song).reverse()];
  const next = (): ReplaySong | null => {
    const fresh = rest.find((s) => !used.has(s.videoId));
    if (fresh) {
      used.add(fresh.videoId);
      return fresh;
    }
    return rest[0] ?? null;
  };

  const planned = new Map<YearSlide, ReplaySong | null>();
  for (const [cards, own] of stretches) {
    const told = cards.filter((c) => slides.includes(c));
    if (told.length === 0) continue;
    const chosen = own ?? next();
    for (const c of told) planned.set(c, chosen);
  }
  const out = new Map<YearSlide, ReplaySong | null>();
  // As the phone does: a slot with no song of its own, null included, takes the next one.
  for (const s of slides) out.set(s, planned.get(s) ?? next());
  return out;
}

/** The picture a slide is coloured from: the artist's, the sleeve's, or the card's song's. */
function pictureOf(slide: YearSlide, data: ReplayYearData, clips: Map<YearSlide, ReplaySong | null>): string | null {
  const s = data.summary;
  const shown = (() => {
    switch (slide) {
      case 'ARTIST_REVEAL':
      case 'TOP_ARTISTS':
        return s.artists[0]?.artworkUrl;
      case 'ARTIST_SECOND':
        return s.artists[1]?.artworkUrl;
      case 'ARTIST_THIRD':
        return s.artists[2]?.artworkUrl;
      case 'SONG_REVEAL':
      case 'SUMMARY':
        return s.songs[0]?.song.thumbnailUrl;
      case 'SONG_SECOND':
        return s.songs[1]?.song.thumbnailUrl;
      case 'SONG_THIRD':
        return s.songs[2]?.song.thumbnailUrl;
      case 'BUSIEST_SONG':
        return data.busiestDaySong?.thumbnailUrl;
      case 'ALBUMS':
      case 'ALBUM_REVEAL':
        return s.albums[0]?.artworkUrl;
      case 'ALBUM_SECOND':
        return s.albums[1]?.artworkUrl;
      case 'ALBUM_THIRD':
        return s.albums[2]?.artworkUrl;
      default:
        return null;
    }
  })();
  return shown ?? clips.get(slide)?.thumbnailUrl ?? s.songs[0]?.song.thumbnailUrl ?? null;
}
