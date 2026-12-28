import { locale as appLocale } from '@/auden/backup/ui/i18n';
import { mondayOf, ReplayPeriod, type IsoDay, type RankedEntry, type ReplayLabel, type ReplaySummary } from './summary';

/**
 * The Replay's rows, cards, story pages and figures as plain data. The UI turns keys into words; numbers
 * come pre-formatted with Intl in the app's locale. Every function takes an optional locale so it can be
 * tested without the app's.
 */

type Loc = string;
const loc = (l?: Loc): Loc => l ?? appLocale;

/** A number with its grouping, as the listener's locale writes it: 1,284 or 1.284. */
export function grouped(value: number, l?: Loc): string {
  return new Intl.NumberFormat(loc(l)).format(value);
}

/** Listening minutes, grouped: the big figure on the minutes card. */
export function formatMinutes(ms: number, l?: Loc): string {
  return grouped(Math.trunc(ms / 60_000), l);
}

/** Listening time in the largest unit that still says something, with its numbers already formatted. */
export type ListeningAmount =
  | { kind: 'MINUTES'; minutes: string }
  | { kind: 'HOURS_MINUTES'; hours: string; minutes: string }
  | { kind: 'GROUPED_MINUTES'; minutes: string };

/** Minutes up to a day, then hours and minutes, then grouped minutes past that: as the phone does. */
export function formatListening(ms: number, l?: Loc): ListeningAmount {
  const minutes = Math.trunc(ms / 60_000);
  if (minutes < 60) return { kind: 'MINUTES', minutes: grouped(minutes, l) };
  if (minutes < 1_440) return { kind: 'HOURS_MINUTES', hours: grouped(Math.trunc(minutes / 60), l), minutes: grouped(minutes % 60, l) };
  return { kind: 'GROUPED_MINUTES', minutes: grouped(minutes, l) };
}

/**
 * An hour of the day as the listener's clock writes it ("3 PM", "15 h"). Intl's own wording: the phone's
 * "midnight" and "midday" are not kept as keys.
 */
export function formatHour(hour: number, l?: Loc): string {
  const text = new Intl.DateTimeFormat(loc(l), { hour: 'numeric' }).format(new Date(2000, 0, 1, hour));
  // Spanish and others give the bare number, which does not read as a time on its own.
  return /^\d+$/.test(text) ? `${text}:00` : text;
}

/** `2026-08-14` as "14 August", or "14 Aug" when [short]. Read in UTC so no time zone can move the day. */
export function formatDay(iso: IsoDay, l?: Loc, short = false): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(loc(l), {
    day: 'numeric',
    month: short ? 'short' : 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/**
 * A short name for the stretch [offset] back, for the period row: "3 Nov – 9 Nov" for a past week, "nov" for a
 * month, "2025" for a year. Null where the UI should use the period's own name (this week, all time).
 */
export function periodShort(period: ReplayPeriod, offset: number, startOfPeriod: IsoDay | null, l?: Loc): string | null {
  switch (period) {
    case ReplayPeriod.WEEK: {
      if (offset === 0 || !startOfPeriod) return null;
      const end = addDaysIso(startOfPeriod, 6);
      return `${formatDay(startOfPeriod, l, true)} – ${formatDay(end, l, true)}`;
    }
    case ReplayPeriod.MONTH: {
      if (!startOfPeriod) return null;
      const [y, m] = startOfPeriod.split('-').map(Number) as [number, number];
      return new Intl.DateTimeFormat(loc(l), { month: 'short', timeZone: 'UTC' })
        .format(new Date(Date.UTC(y, m - 1, 1)))
        .replace(/\.$/, '')
        .toLocaleLowerCase(loc(l));
    }
    case ReplayPeriod.YEAR:
      return startOfPeriod ? startOfPeriod.slice(0, 4) : null;
    case ReplayPeriod.ALL_TIME:
      return null;
  }
}

function addDaysIso(iso: IsoDay, n: number): IsoDay {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The Monday a week starting at [offset] begins on, for [periodShort]. */
export const weekStartFor = (today: IsoDay, offset: number): IsoDay => {
  const monday = mondayOf(today);
  return addDaysIso(monday, 7 * offset);
};

// ── Chart rows ──────────────────────────────────────────────────────────────

/** One line of one chart, with the four categories on a common shape. [rank] is carried on the row. */
export interface ReplayRow {
  key: string;
  rank: number;
  title: string;
  subtitle: string | null;
  artworkUrl: string | null;
  ms: number;
  plays: number;
}

export function songRows(summary: ReplaySummary, limit: number): ReplayRow[] {
  return summary.songs.slice(0, limit).map((entry, index) => ({
    key: entry.song.videoId,
    rank: index + 1,
    title: entry.song.title,
    subtitle: entry.song.artist.trim() ? entry.song.artist : null,
    artworkUrl: entry.song.thumbnailUrl,
    ms: entry.ms,
    plays: entry.plays,
  }));
}

function entityRows(entries: readonly RankedEntry[], limit: number, keyOf: (e: RankedEntry) => string, withArt: boolean, withSubtitle: boolean): ReplayRow[] {
  return entries.slice(0, limit).map((entry, index) => ({
    key: keyOf(entry),
    rank: index + 1,
    title: entry.title,
    subtitle: withSubtitle ? entry.subtitle : null,
    artworkUrl: withArt ? entry.artworkUrl : null,
    ms: entry.ms,
    plays: entry.plays,
  }));
}

export function artistRows(summary: ReplaySummary, limit: number): ReplayRow[] {
  return entityRows(summary.artists, limit, (e) => e.title, true, false);
}

export function albumRows(summary: ReplaySummary, limit: number): ReplayRow[] {
  return entityRows(summary.albums, limit, (e) => `${e.title}|${e.subtitle ?? ''}`, true, true);
}

/** Genres with no artwork: an artist's cover is not a picture of the genre. */
export function genreRows(summary: ReplaySummary, limit: number): ReplayRow[] {
  return entityRows(summary.genres, limit, (e) => e.title, false, false);
}

// ── Hero cards ──────────────────────────────────────────────────────────────

export const ReplayStoryPage = {
  INTRO: 'INTRO',
  MINUTES: 'MINUTES',
  ARTISTS: 'ARTISTS',
  SONGS: 'SONGS',
  ALBUMS: 'ALBUMS',
  GENRES: 'GENRES',
  HABITS: 'HABITS',
  SUMMARY: 'SUMMARY',
} as const;
export type ReplayStoryPage = (typeof ReplayStoryPage)[keyof typeof ReplayStoryPage];

/** The story pages in order. A page's ordinal is its place here. */
export const STORY_PAGES: readonly ReplayStoryPage[] = Object.values(ReplayStoryPage);

/** The pages a story shows for [summary]. A category with nothing in it has no page. */
export function storyPages(summary: ReplaySummary): ReplayStoryPage[] {
  return STORY_PAGES.filter((page) => {
    if (page === ReplayStoryPage.ALBUMS) return summary.albums.length > 0;
    if (page === ReplayStoryPage.GENRES) return summary.genres.length > 0;
    return true;
  });
}

/** Where a page's palette sits on the colour wheel, in degrees. Irregular on purpose. */
export function storyHue(page: ReplayStoryPage): number {
  switch (page) {
    case 'INTRO': return 0;
    case 'MINUTES': return 40;
    case 'SONGS': return 95;
    case 'ARTISTS': return 145;
    case 'ALBUMS': return 195;
    case 'GENRES': return 240;
    case 'HABITS': return 285;
    case 'SUMMARY': return 325;
  }
}

/**
 * The cover a page is washed in: the page's own artwork where it is about one thing, else a walk through
 * everything on the Replay so consecutive cards are lit by different records.
 */
export function storyArtwork(summary: ReplaySummary, page: ReplayStoryPage): string | null {
  const pinned = (() => {
    switch (page) {
      case 'SONGS': return summary.songs[0]?.song.thumbnailUrl ?? null;
      case 'ARTISTS': return summary.artists[0]?.artworkUrl ?? null;
      case 'ALBUMS': return summary.albums[0]?.artworkUrl ?? null;
      default: return null;
    }
  })();
  if (pinned) return pinned;
  const pool = [
    ...summary.songs.map((s) => s.song.thumbnailUrl),
    ...summary.artists.map((a) => a.artworkUrl),
    ...summary.albums.map((a) => a.artworkUrl),
  ].filter((u): u is string => u !== null);
  const unique = [...new Set(pool)];
  if (unique.length === 0) return null;
  return unique[STORY_PAGES.indexOf(page) % unique.length] ?? null;
}

/** Each card on the Replay page / Library, in their navigation order. */
export interface ReplayHeroCard {
  kind: 'MINUTES' | 'TOP_SONG' | 'TOP_ARTIST' | 'TOP_ALBUM';
  page: ReplayStoryPage;
  /** The big text: the minutes figure, or the title of the top item. */
  value: string;
  details: CardDetail[];
  artworkUrl: string | null;
}

/** One part of a card's detail line; the UI joins them with its own separator. */
export type CardDetail =
  | { kind: 'TEXT'; text: string }
  | { kind: 'PLAYS'; count: number; value: string }
  | { kind: 'LISTENING'; amount: ListeningAmount }
  | { kind: 'LABEL'; label: ReplayLabel };

/** The four headline facts in order: minutes, top song, top artist, top album. Empty categories are left out. */
export function cardsOf(summary: ReplaySummary, l?: Loc): ReplayHeroCard[] {
  const cards: ReplayHeroCard[] = [
    {
      kind: 'MINUTES',
      page: ReplayStoryPage.MINUTES,
      value: formatMinutes(summary.totalMs, l),
      details: [
        { kind: 'PLAYS', count: summary.totalPlays, value: grouped(summary.totalPlays, l) },
        { kind: 'LABEL', label: summary.label },
      ],
      artworkUrl: summary.songs[0]?.song.thumbnailUrl ?? null,
    },
  ];
  const song = summary.songs[0];
  if (song) {
    cards.push({
      kind: 'TOP_SONG',
      page: ReplayStoryPage.SONGS,
      value: song.song.title,
      details: [
        { kind: 'TEXT', text: song.song.artist },
        { kind: 'PLAYS', count: song.plays, value: grouped(song.plays, l) },
      ],
      artworkUrl: song.song.thumbnailUrl,
    });
  }
  const artist = summary.artists[0];
  if (artist) {
    cards.push({
      kind: 'TOP_ARTIST',
      page: ReplayStoryPage.ARTISTS,
      value: artist.title,
      details: [
        { kind: 'LISTENING', amount: formatListening(artist.ms, l) },
        { kind: 'PLAYS', count: artist.plays, value: grouped(artist.plays, l) },
      ],
      artworkUrl: artist.artworkUrl,
    });
  }
  const album = summary.albums[0];
  if (album) {
    const details: CardDetail[] = [];
    if (album.subtitle) details.push({ kind: 'TEXT', text: album.subtitle });
    details.push({ kind: 'LISTENING', amount: formatListening(album.ms, l) });
    cards.push({ kind: 'TOP_ALBUM', page: ReplayStoryPage.ALBUMS, value: album.title, details, artworkUrl: album.artworkUrl });
  }
  return cards;
}

// ── Story headlines ─────────────────────────────────────────────────────────

/** A value a headline key is filled with. Numbers are pre-formatted in `value`; `label` is a period's name as data. */
export type HeadlineParam = string | number | ReplayLabel;
export type HeadlineParams = Record<string, HeadlineParam>;

/**
 * One run of a headline: either a fixed piece of text (a space, a name, a full stop), or a translation key with
 * its parameters. `bold` marks the emphasised figure.
 */
export type HeadlineRun =
  | { bold: boolean; literal: string }
  | { bold: boolean; key: string; params: HeadlineParams };

const lit = (text: string, bold = false): HeadlineRun => ({ bold, literal: text });
const say = (key: string, params: HeadlineParams = {}, bold = false): HeadlineRun => ({ bold, key, params });
const SPACE = lit(' ');

/** A count with its plural form, as the phone's replayCount: the UI picks the form from `count`. */
function count(key: string, n: number, l: Loc | undefined, bold = true): HeadlineRun {
  return say(key, { count: n, value: grouped(n, l) }, bold);
}

/** The sentence at the top of [page]. Keys are the phone's string names, so the UI can look them up. */
export function storyHeadline(summary: ReplaySummary, page: ReplayStoryPage, l?: Loc): HeadlineRun[] {
  const week = summary.period === ReplayPeriod.WEEK;
  switch (page) {
    case 'INTRO':
      return [say('replay_intro_start'), SPACE, lit('Auden Rewind', true), SPACE, say('replay_intro_end')];
    case 'MINUTES':
      return [
        say('replay_minutes_start'),
        SPACE,
        say('replay_minutes_unit', { count: Math.trunc(summary.totalMs / 60_000), value: formatMinutes(summary.totalMs, l) }, true),
        SPACE,
        say('replay_minutes_end'),
      ];
    case 'SONGS':
      return [
        say('replay_songs_start'),
        SPACE,
        count('replay_song_count', summary.totalPlays, l),
        SPACE,
        say(week ? 'replay_songs_end_week' : 'replay_songs_end'),
      ];
    case 'ARTISTS':
      return [
        say(week ? 'replay_artist_start_week' : 'replay_artist_start'),
        SPACE,
        say('replay_artist_focus', {}, true),
        SPACE,
        say('replay_artist_end'),
      ];
    case 'ALBUMS':
      return [say('replay_album_start'), SPACE, say('replay_album_focus', {}, true), SPACE, say('replay_album_end')];
    case 'GENRES':
      return [say('replay_genre_start'), SPACE, say('replay_genre_focus', {}, true), SPACE, say('replay_genre_end')];
    case 'HABITS':
      return [
        say('replay_habits_start'),
        SPACE,
        count('replay_song_count', summary.distinctSongs, l),
        SPACE,
        say('replay_habits_middle'),
        SPACE,
        count('replay_artist_count', summary.distinctArtists, l),
        lit('.'),
      ];
    case 'SUMMARY':
      return [
        say('replay_summary_start'),
        SPACE,
        week ? say('replay_summary_end_week', {}, true) : say('replay_label', { label: summary.label }, true),
        SPACE,
        say('replay_in_music'),
      ];
  }
}
