import type { DayStats, NameEntry, StoredBucket, TrackEntry } from '../db/schema';
import { albumKey, primaryArtist } from '../stats/credit';

/**
 * The Replay of the phone (ListeningStats.summary, MergedBucket and ReplaySummary), over plain data.
 *
 * Input is the listening buckets as stored (one per month, Android's StoredBucket shape). Nothing here
 * reads the database, the clock or the locale: `now` is passed in, and labels come out as data for the
 * UI to translate. Week, month, year and all time follow the phone; there is no streak on the phone, so
 * none is here either.
 */

/** The unit separator the phone joins keys with. See credit.ts. */
const SEP = String.fromCharCode(31);

export const ReplayPeriod = {
  WEEK: 'WEEK',
  MONTH: 'MONTH',
  YEAR: 'YEAR',
  ALL_TIME: 'ALL_TIME',
} as const;
export type ReplayPeriod = (typeof ReplayPeriod)[keyof typeof ReplayPeriod];

/** A calendar day as `YYYY-MM-DD`, in the listener's own calendar. */
export type IsoDay = string;
/** A calendar month as `YYYY-MM`. */
export type IsoMonth = string;

export interface DayRange {
  readonly start: IsoDay;
  readonly end: IsoDay;
}

// ── Calendar maths ──────────────────────────────────────────────────────────
// Days are handled as UTC midnights of their ISO strings, so no time zone can move a day by one.

const DAY_MS = 86_400_000;
const pad2 = (n: number) => String(n).padStart(2, '0');

export function isoDay(year: number, month: number, day: number): IsoDay {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

const utcOf = (iso: IsoDay): number => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};

/** Whether [iso] is a real calendar day, so `2026-02-31` is not. */
export function isValidIsoDay(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  return new Date(utcOf(iso)).toISOString().slice(0, 10) === iso;
}

export function addDays(iso: IsoDay, n: number): IsoDay {
  return new Date(utcOf(iso) + n * DAY_MS).toISOString().slice(0, 10);
}

/** The Monday of the week [iso] falls in. */
export function mondayOf(iso: IsoDay): IsoDay {
  const dow = new Date(utcOf(iso)).getUTCDay();
  return addDays(iso, -((dow + 6) % 7));
}

export function lastDayOf(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The listener's local calendar day at [now]. */
export function todayOf(now: Date): IsoDay {
  return isoDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export const monthOf = (iso: IsoDay): IsoMonth => iso.slice(0, 7);

/** Months since year 0, so two months can be subtracted. */
const monthIndex = (ym: IsoMonth): number => {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return y * 12 + (m - 1);
};

/** Whether the calendar month [month] has any day in [range]. */
export function monthOverlaps(month: IsoMonth, range: DayRange): boolean {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = isoDay(y, m, 1);
  const last = isoDay(y, m, lastDayOf(y, m));
  return !(last < range.start || first > range.end);
}

// ── Periods ─────────────────────────────────────────────────────────────────

/**
 * The inclusive days a period covers, [offset] stretches back (0 = the current one, -1 the one before).
 * Null for ALL_TIME. A current week ends today, as on the phone; a current month or year ends at its own end.
 */
export function periodRange(period: ReplayPeriod, today: IsoDay, offset = 0): DayRange | null {
  switch (period) {
    case ReplayPeriod.WEEK: {
      const start = addDays(mondayOf(today), 7 * offset);
      return { start, end: offset === 0 ? today : addDays(start, 6) };
    }
    case ReplayPeriod.MONTH: {
      const idx = monthIndex(monthOf(today)) + offset;
      const y = Math.floor(idx / 12);
      const m = idx - y * 12 + 1;
      return { start: isoDay(y, m, 1), end: isoDay(y, m, lastDayOf(y, m)) };
    }
    case ReplayPeriod.YEAR: {
      const y = Number(today.slice(0, 4)) + offset;
      return { start: isoDay(y, 1, 1), end: isoDay(y, 12, 31) };
    }
    case ReplayPeriod.ALL_TIME:
      return null;
  }
}

/**
 * What a period is called, as data. The UI turns it into words in the listener's language.
 * MONTH's `month` is 1..12.
 */
export type ReplayLabel =
  | { kind: 'THIS_WEEK' }
  | { kind: 'WEEK_OF'; start: IsoDay }
  | { kind: 'MONTH'; year: number; month: number }
  | { kind: 'YEAR'; year: number }
  | { kind: 'ALL_TIME' };

export function labelOf(period: ReplayPeriod, today: IsoDay, offset = 0): ReplayLabel {
  switch (period) {
    case ReplayPeriod.WEEK:
      return offset === 0 ? { kind: 'THIS_WEEK' } : { kind: 'WEEK_OF', start: periodRange(period, today, offset)!.start };
    case ReplayPeriod.MONTH: {
      const idx = monthIndex(monthOf(today)) + offset;
      const year = Math.floor(idx / 12);
      return { kind: 'MONTH', year, month: idx - year * 12 + 1 };
    }
    case ReplayPeriod.YEAR:
      return { kind: 'YEAR', year: Number(today.slice(0, 4)) + offset };
    case ReplayPeriod.ALL_TIME:
      return { kind: 'ALL_TIME' };
  }
}

/**
 * How many stretches back a period can reach, given the first day with anything in it. Mirrors maxBack on
 * the phone: weeks counted between Mondays (up to 52), months (up to 24), years (no cap). 0 with no data.
 */
export function maxBack(period: ReplayPeriod, earliest: IsoDay | null, today: IsoDay): number {
  if (!earliest) return 0;
  switch (period) {
    case ReplayPeriod.WEEK:
      return clamp(Math.trunc(daysBetween(mondayOf(earliest), mondayOf(today)) / 7), 0, 52);
    case ReplayPeriod.MONTH:
      return clamp(monthIndex(monthOf(today)) - monthIndex(monthOf(earliest)), 0, 24);
    case ReplayPeriod.YEAR:
      return Math.max(0, Number(today.slice(0, 4)) - Number(earliest.slice(0, 4)));
    case ReplayPeriod.ALL_TIME:
      return 0;
  }
}

/** The first day of the earliest month in [months], or null with none. */
export function earliestDay(months: readonly IsoMonth[]): IsoDay | null {
  let first: IsoMonth | null = null;
  for (const m of months) if (first === null || m < first) first = m;
  return first === null ? null : `${first}-01`;
}

export function daysBetween(a: IsoDay, b: IsoDay): number {
  return Math.round((utcOf(b) - utcOf(a)) / DAY_MS);
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

// ── The summary ─────────────────────────────────────────────────────────────

export interface ReplaySong {
  videoId: string;
  title: string;
  artist: string;
  thumbnailUrl: string | null;
  artistId: string | null;
  albumId: string | null;
  albumName: string | null;
}

export interface RankedSong {
  song: ReplaySong;
  ms: number;
  plays: number;
}

export interface RankedEntry {
  title: string;
  subtitle: string | null;
  artworkUrl: string | null;
  browseId: string | null;
  ms: number;
  plays: number;
}

/** Everything a Replay draws, worked out once. Charts are already sorted. */
export interface ReplaySummary {
  period: ReplayPeriod;
  label: ReplayLabel;
  /** 0 is the current stretch, -1 the one before it, and so on. */
  offset: number;
  rangeStart: IsoDay | null;
  rangeEnd: IsoDay | null;
  totalMs: number;
  totalPlays: number;
  songs: RankedSong[];
  artists: RankedEntry[];
  albums: RankedEntry[];
  genres: RankedEntry[];
  /** Milliseconds per hour of the day, 0..23. All zero for a week: the phone keeps hours per month only. */
  hourOfDay: number[];
  /** `YYYY-MM-DD` of the day with the most listening, or null. */
  busiestDay: IsoDay | null;
  busiestDayMs: number;
  /** Discovery: how many different songs, artists and albums the period holds. */
  distinctSongs: number;
  distinctArtists: number;
  distinctAlbums: number;
  /** The earliest month with anything in the period, `YYYY-MM`. Null for a week, as on the phone. */
  since: IsoMonth | null;
  /** The hour with the most listening, or null if nothing was heard in any hour. */
  peakHour: number | null;
  minutes: number;
  hours: number;
  /** True with no songs at all. One track is enough to be a Replay. */
  isEmpty: boolean;
}

export interface SummaryOptions {
  /** The genres an artist is tagged with. The PC keeps none of its own, so the default is none. */
  genresOf?: (artist: string) => readonly string[];
}

// ── Accumulation ────────────────────────────────────────────────────────────

/** The months merged so far, as the phone's MergedBucket holds them. */
export interface Accumulator {
  tracks: Map<string, TrackEntry>;
  artists: Map<string, NameEntry>;
  albums: Map<string, NameEntry>;
  hours: number[];
  days: Map<IsoDay, number>;
  since: IsoMonth | null;
}

export function newAccumulator(): Accumulator {
  return {
    tracks: new Map(),
    artists: new Map(),
    albums: new Map(),
    hours: new Array<number>(24).fill(0),
    days: new Map(),
    since: null,
  };
}

/** A local file's id is a path that means something only on the device that played it, so it folds by name. */
export function trackKey(t: TrackEntry): string {
  return t.id.startsWith('content://') || t.id.startsWith('file://')
    ? 'local' + SEP + t.title.toLowerCase() + SEP + t.artist.toLowerCase()
    : t.id;
}

function copyDays(days: Record<string, DayStats>): Record<string, DayStats> {
  const out: Record<string, DayStats> = {};
  for (const [k, v] of Object.entries(days)) out[k] = { ms: v.ms, plays: v.plays };
  return out;
}

function absorbDays(into: Record<string, DayStats>, from: Record<string, DayStats>): void {
  for (const [k, v] of Object.entries(from)) {
    const d = (into[k] ??= { ms: 0, plays: 0 });
    d.ms += v.ms;
    d.plays += v.plays;
  }
}

const copyTrack = (t: TrackEntry): TrackEntry => ({ ...t, days: copyDays(t.days) });
const copyName = (n: NameEntry): NameEntry => ({ ...n, days: copyDays(n.days) });

function absorbTrack(into: TrackEntry, from: TrackEntry): void {
  into.ms += from.ms;
  into.plays += from.plays;
  into.last = Math.max(into.last, from.last);
  into.album ??= from.album;
  into.albumId ??= from.albumId;
  into.artistId ??= from.artistId;
  into.art ??= from.art;
  absorbDays(into.days, from.days);
}

function absorbName(into: NameEntry, from: NameEntry): void {
  into.ms += from.ms;
  into.plays += from.plays;
  into.art ??= from.art;
  into.id ??= from.id;
  absorbDays(into.days, from.days);
}

function mergeEntry<T>(map: Map<string, T>, key: string, incoming: T, absorb: (into: T, from: T) => void): void {
  const have = map.get(key);
  if (have) absorb(have, incoming);
  else map.set(key, incoming);
}

/**
 * Adds one month's bucket. With [week], only the days inside it are counted, and the hours are left out
 * as the phone leaves them out of a week.
 */
export function addBucket(acc: Accumulator, bucket: StoredBucket, week: DayRange | null): void {
  for (const t of bucket.tracks) mergeEntry(acc.tracks, trackKey(t), copyTrack(t), absorbTrack);
  for (const a of bucket.artists) {
    // The lead artist, as the phone files them: a stored whole credit folds into its first name.
    const lead = primaryArtist(a.name) ?? a.name;
    mergeEntry(acc.artists, lead.toLowerCase(), { ...copyName(a), name: lead }, absorbName);
  }
  for (const a of bucket.albums) mergeEntry(acc.albums, albumKey(a.id, a.name, a.sub ?? ''), copyName(a), absorbName);

  if (week) {
    for (const [dom, ms] of Object.entries(bucket.days)) {
      const iso = `${bucket.month}-${pad2(Number(dom))}`;
      if (!isValidIsoDay(iso) || iso < week.start || iso > week.end) continue;
      acc.days.set(iso, (acc.days.get(iso) ?? 0) + ms);
    }
    return;
  }
  for (let h = 0; h < 24; h++) acc.hours[h] = (acc.hours[h] ?? 0) + (bucket.hours[h] ?? 0);
  for (const [dom, ms] of Object.entries(bucket.days)) {
    const iso = `${bucket.month}-${pad2(Number(dom))}`;
    acc.days.set(iso, (acc.days.get(iso) ?? 0) + ms);
  }
  if (acc.since === null || bucket.month < acc.since) acc.since = bucket.month;
}

/** A song's or entity's totals: for a week, the sum of its days inside it (the whole total when it has no days). */
function totalsIn(
  days: Record<string, DayStats>,
  whole: { ms: number; plays: number },
  week: DayRange | null,
): { ms: number; plays: number } {
  if (!week) return whole;
  const keys = Object.keys(days);
  if (keys.length === 0) return whole; // Legacy data kept no per-day entries: the whole total is all there is.
  let ms = 0;
  let plays = 0;
  for (const [iso, stats] of Object.entries(days)) {
    if (!isValidIsoDay(iso) || iso < week.start || iso > week.end) continue;
    ms += stats.ms;
    plays += stats.plays;
  }
  return { ms, plays };
}

const byMsThenPlays = <T extends { ms: number; plays: number }>(a: T, b: T) => b.ms - a.ms || b.plays - a.plays;

/** Songs ranked by listening. A week keeps only the songs heard inside it. */
export function rankSongs(acc: Accumulator, week: DayRange | null = null): RankedSong[] {
  return [...acc.tracks.values()]
    .map((t) => ({ t, ...totalsIn(t.days, { ms: t.ms, plays: t.plays }, week) }))
    .filter((x) => week === null || x.ms > 0)
    .sort(byMsThenPlays)
    .map(({ t, ms, plays }) => ({
      song: {
        videoId: t.id,
        title: t.title,
        artist: t.artist,
        thumbnailUrl: t.art,
        artistId: t.artistId,
        albumId: t.albumId,
        albumName: t.album,
      },
      ms,
      plays,
    }));
}

/** Albums filed under two keys (by name before the id was known, by id after) folded into one row. */
export function foldAlbums(albums: readonly NameEntry[]): NameEntry[] {
  const sorted = [...albums].sort((a, b) => Number(b.id !== null) - Number(a.id !== null) || b.ms - a.ms);
  const folded = new Map<string, NameEntry>();
  for (const entry of sorted) {
    const key = albumKey(null, entry.name, entry.sub ?? '');
    const have = folded.get(key);
    if (have) absorbName(have, entry);
    else folded.set(key, copyName(entry));
  }
  return [...folded.values()];
}

/** The whole summary for what [acc] holds. [range] is the period's days (null for all time). */
export function summarizeAccumulator(
  acc: Accumulator,
  period: ReplayPeriod,
  today: IsoDay,
  offset: number,
  options: SummaryOptions = {},
): ReplaySummary {
  const range = periodRange(period, today, offset);
  const week = period === ReplayPeriod.WEEK ? range : null;

  const songs = rankSongs(acc, week);

  const artists = [...acc.artists.values()]
    .map((a) => ({ a, ...totalsIn(a.days, { ms: a.ms, plays: a.plays }, week) }))
    .filter((x) => week === null || x.ms > 0)
    .sort(byMsThenPlays)
    .map(({ a, ms, plays }): RankedEntry => ({
      title: a.name,
      subtitle: a.sub,
      artworkUrl: a.art,
      browseId: a.id,
      ms,
      plays,
    }));

  const albums = foldAlbums([...acc.albums.values()])
    .map((a) => ({ a, ...totalsIn(a.days, { ms: a.ms, plays: a.plays }, week) }))
    .filter((x) => week === null || x.ms > 0)
    .sort(byMsThenPlays)
    .map(({ a, ms, plays }): RankedEntry => ({
      title: a.name,
      subtitle: a.sub,
      artworkUrl: a.art,
      browseId: a.id,
      ms,
      plays,
    }));

  // Genres are not stored: each artist votes for its genres with its own time, as on the phone. An artist
  // with no genres does not vote, so this can be empty on a page whose other charts are full.
  const genreAcc = new Map<string, RankedEntry>();
  for (const artist of artists) {
    for (const genre of options.genresOf?.(artist.title) ?? []) {
      const have = genreAcc.get(genre);
      if (have) {
        have.ms += artist.ms;
        have.plays += artist.plays;
        have.artworkUrl ??= artist.artworkUrl;
      } else {
        genreAcc.set(genre, { title: genre, subtitle: null, artworkUrl: artist.artworkUrl, browseId: null, ms: artist.ms, plays: artist.plays });
      }
    }
  }
  const genres = [...genreAcc.values()].sort((a, b) => b.ms - a.ms);

  let busiestDay: IsoDay | null = null;
  let busiestDayMs = 0;
  for (const [day, ms] of acc.days) {
    if (busiestDay === null || ms > busiestDayMs) {
      busiestDay = day;
      busiestDayMs = ms;
    }
  }

  let peakHour: number | null = null;
  let best = 0;
  for (let hour = 0; hour < 24; hour++) {
    const ms = acc.hours[hour] ?? 0;
    if (ms > best) {
      best = ms;
      peakHour = hour;
    }
  }

  const totalMs = songs.reduce((sum, s) => sum + s.ms, 0);
  return {
    period,
    label: labelOf(period, today, offset),
    offset,
    rangeStart: range?.start ?? null,
    rangeEnd: range?.end ?? null,
    totalMs,
    totalPlays: songs.reduce((sum, s) => sum + s.plays, 0),
    songs,
    artists,
    albums,
    genres,
    hourOfDay: [...acc.hours],
    busiestDay,
    busiestDayMs,
    distinctSongs: songs.length,
    distinctArtists: artists.length,
    distinctAlbums: albums.length,
    since: week ? null : acc.since,
    peakHour,
    minutes: Math.trunc(totalMs / 60_000),
    hours: Math.trunc(totalMs / 3_600_000),
    isEmpty: songs.length === 0,
  };
}

/**
 * The Replay for [period] stretches back from [now]. [buckets] are every stored month, in any order: the
 * ones the period touches are picked out here.
 */
export function computeSummary(
  buckets: readonly StoredBucket[],
  period: ReplayPeriod,
  offset = 0,
  now: Date = new Date(),
  options: SummaryOptions = {},
): ReplaySummary {
  const today = todayOf(now);
  const range = periodRange(period, today, offset);
  const acc = newAccumulator();
  const included = buckets
    .filter((b) => range === null || monthOverlaps(b.month, range))
    .sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0));
  for (const bucket of included) addBucket(acc, bucket, period === ReplayPeriod.WEEK ? range : null);
  return summarizeAccumulator(acc, period, today, offset, options);
}

// ── Milestones ──────────────────────────────────────────────────────────────

export type MilestoneKind = 'MINUTES' | 'SONGS' | 'ARTISTS';

/** A ring that fills towards [next], the next round number above [value]. */
export interface Milestone {
  kind: MilestoneKind;
  value: number;
  next: number;
}

const MILESTONE_TIERS: Record<MilestoneKind, readonly number[]> = {
  MINUTES: [60, 100, 250, 500, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000],
  SONGS: [10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000],
  ARTISTS: [5, 10, 25, 50, 100, 250, 500, 1_000],
};

export function nextTier(value: number, tiers: readonly number[]): number {
  return tiers.find((t) => t > value) ?? tiers[tiers.length - 1]!;
}

/** The three rings on the Replay page: minutes, songs (plays) and artists. */
export function milestonesOf(summary: ReplaySummary): Milestone[] {
  const values: Record<MilestoneKind, number> = {
    MINUTES: summary.minutes,
    SONGS: summary.totalPlays,
    ARTISTS: summary.distinctArtists,
  };
  return (Object.keys(MILESTONE_TIERS) as MilestoneKind[]).map((kind) => ({
    kind,
    value: values[kind],
    next: nextTier(values[kind], MILESTONE_TIERS[kind]),
  }));
}
