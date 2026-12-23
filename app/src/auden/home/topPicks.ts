import type { Track } from '@/data/music/types';
import { artworkAtPixels } from '@/lib/artwork';
import { sourceOf } from '@/playback/source';
import { primaryArtist } from '../stats/credit';
import type { TrackEntry } from '../db/schema';
import { mulberry32, seededShuffle } from './shelves';

/**
 * The lists Auden makes for the listener each day from what they play (the phone's GeneratedMixes.kt and TopPicks.kt):
 * up to eight, each a real list of songs. Pure: the history, the likes and the file tags come in as data, and the
 * YouTube Music radio and artist pages through [TopPickFetchers], so the rules are testable without a network.
 */

/** The kinds of list. Order is the order of the phone's Top Picks row (before it is reshuffled on each load). */
export const GeneratedKind = {
  IN_LOOP: 'IN_LOOP',
  NEW_FOR_YOU: 'NEW_FOR_YOU',
  LIKES_MIX: 'LIKES_MIX',
  BECAUSE_YOU_LIKE: 'BECAUSE_YOU_LIKE',
  GENRE_MIX: 'GENRE_MIX',
  DEEP_CUTS: 'DEEP_CUTS',
  REDISCOVER: 'REDISCOVER',
  ONE_YEAR_AGO: 'ONE_YEAR_AGO',
} as const;
export type GeneratedKind = (typeof GeneratedKind)[keyof typeof GeneratedKind];

export const GENERATED_KINDS: readonly GeneratedKind[] = [
  GeneratedKind.IN_LOOP,
  GeneratedKind.NEW_FOR_YOU,
  GeneratedKind.LIKES_MIX,
  GeneratedKind.BECAUSE_YOU_LIKE,
  GeneratedKind.GENRE_MIX,
  GeneratedKind.DEEP_CUTS,
  GeneratedKind.REDISCOVER,
  GeneratedKind.ONE_YEAR_AGO,
];

/** One list, as made for a day. `title` is the genre, the song, the artist or the year; `subtitle` the artists it is made of. */
export interface TopPick {
  kind: GeneratedKind;
  /** The local day it was made, `2026-12-17`. */
  day: string;
  title: string;
  subtitle: string;
  songs: Track[];
  /** The cover's own pictures, ahead of the songs' sleeves: a genre's artists, the song a list grew from, an artist's photograph. */
  lead?: string[];
}

/** One song of the listener's history: the stats entry and the playable track behind it. */
export interface HeardSong {
  entry: TrackEntry;
  track: Track;
}

export interface TopPickSource {
  /** Everything played, merged across the months kept, already filtered to what can play now. */
  heard: readonly HeardSong[];
  /** Songs the listener keeps (files, local playlists): they stand in the genre mix with no plays. */
  kept: readonly Track[];
  /** Liked songs; null when they could not be read, which leaves the Likes Mix out and the build incomplete. */
  likes: readonly Track[] | null;
  /** Genre tags by lower-case lead artist, from the files' own tags. */
  tags: ReadonlyMap<string, readonly string[]>;
  /** Offline: the ids that play with no connection. Omitted when online. */
  offline?: ReadonlySet<string>;
}

/** The YouTube Music calls the lists need: a station after a song, and an artist's songs. */
export interface TopPickFetchers {
  radio(videoId: string): Promise<Track[]>;
  artistSongs(artistId: string): Promise<{ name: string; songs: Track[]; image?: string | null }>;
  /** The photograph of the artist called exactly [name], for a genre's cover. */
  artistImage?(name: string): Promise<string | null>;
}

export interface TopPickBuild {
  picks: TopPick[];
  /** False when a list that needs YouTube Music could not be made: the day is then not kept, and is tried again. */
  complete: boolean;
}

export const SIZE = 30;
export const MIN_SONGS = 6;
const TOP_ARTISTS = 40;
const SAME_GENRE_OVERLAP = 0.7;
const ARTISTS_POOL = 14;
const ARTISTS_IN_MIX = 6;
const LIKES_SIZE = 50;
const REDISCOVER_AFTER_DAYS = 45;
const DAY_MS = 86_400_000;
const IGNORED_TAGS = new Set(['seen live', 'favorites', 'favourites', 'albums i own', 'all', 'under 2000 listeners', 'spotify']);

const pad = (n: number) => String(n).padStart(2, '0');

/** A local calendar day, `2026-12-17`: the same day gives the same lists. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** [day] moved by [n] days, on the calendar. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** [day] a year earlier; February 29 falls back to February 28, as java.time does. */
export function minusYear(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y - 1, m, 0)).getUTCDate();
  return `${y - 1}-${pad(m)}-${pad(Math.min(d, last))}`;
}

/** Java's String.hashCode, so the seed of a day is the same as the phone's. */
export function javaHash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return h;
}

/** The seed a day's choices are drawn from: the hash of its date, made non-negative. */
export function daySeed(day: string): number {
  return Math.abs(javaHash(day));
}

/** A generator for a day's choices, with the seed scrambled first: neighbouring days must not draw alike. */
export function rngFor(seed: number): () => number {
  let z = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d);
  z = Math.imul(z ^ (z >>> 12), 0x297a2d39);
  return mulberry32(z ^ (z >>> 15));
}

/** A play count over the days of an entry that fall on or after [from] (`YYYY-MM-DD`). */
function playsSince(entry: TrackEntry, from: string): number {
  let sum = 0;
  for (const [day, stats] of Object.entries(entry.days ?? {})) if (day >= from) sum += stats.plays;
  return sum;
}

/** Plays over the days from [from] to [to], inclusive. */
function playsBetween(entry: TrackEntry, from: string, to: string): number {
  let sum = 0;
  for (const [day, stats] of Object.entries(entry.days ?? {})) if (day >= from && day <= to) sum += stats.plays;
  return sum;
}

/** An id YouTube Music knows: eleven letters, digits, `_` or `-`. */
export const isStreamId = (id: string): boolean => /^[A-Za-z0-9_-]{11}$/.test(id);

const artistOf = (track: Track): string => primaryArtist(track.artists.map((a) => a.name).join(', ')) ?? '';

/**
 * Picks [count] values out of a list the way the genre mix does: the first from each genre in order of [rank], the
 * genres kept apart when they are the same listening under another name.
 */
export function chooseGenres(weight: ReadonlyMap<string, number>, members: ReadonlyMap<string, readonly string[]>, rng: () => number): string[] {
  const ranked = [...weight.entries()]
    .filter(([genre]) => (members.get(genre)?.length ?? 0) >= 2)
    .sort((a, b) => b[1] - a[1]);
  const distinct: string[] = [];
  for (const [genre] of ranked) {
    const mine = new Set(members.get(genre));
    const same = distinct.some((other) => {
      const theirs = new Set(members.get(other));
      let shared = 0;
      for (const artist of mine) if (theirs.has(artist)) shared++;
      return shared / Math.min(mine.size, theirs.size) >= SAME_GENRE_OVERLAP;
    });
    if (!same) distinct.push(genre);
  }
  // Few separate genres: whatever the listener has, in its own variants, rather than one forever.
  const pool = distinct.length >= 3 ? distinct : ranked.map(([genre]) => genre);
  // Weighted draw without replacement: the smallest of -ln(u)/sqrt(w) comes first.
  return pool
    .map((genre) => ({ genre, key: -Math.log(1 - rng()) / Math.sqrt(Math.max(1, weight.get(genre) ?? 1)) }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.genre);
}

/** Up to six of a genre's artists: the one played most always, the rest drawn from the others so the faces change daily. */
export function chooseArtists(inGenre: readonly string[], rng: () => number): string[] {
  const pool = [...new Set(inGenre)].slice(0, ARTISTS_POOL);
  if (pool.length <= ARTISTS_IN_MIX) return pool;
  const rest = pool.slice(1);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j] as string, rest[i] as string];
  }
  return [pool[0] as string, ...rest.slice(0, ARTISTS_IN_MIX - 1)];
}

/**
 * The day's lists. Every list is made from the same inputs for the same day, so the day is stable; the lists that
 * need YouTube Music are left out when [fetchers] is null (no extension, or offline), and the build is then incomplete.
 */
export async function buildTopPicks(src: TopPickSource, now: number, fetchers: TopPickFetchers | null): Promise<TopPickBuild> {
  const day = dayKey(now);
  const seed = daySeed(day);
  const offline = src.offline;
  const playable = (track: Track): boolean => !offline || offline.has(track.videoId) || sourceOf(track) === 'local';
  const cutoff = addDays(day, -30);
  const since = now - REDISCOVER_AFTER_DAYS * DAY_MS;
  let failed = src.likes === null || (!offline && fetchers === null);

  const heard = src.heard.filter((h) => h.entry.title.trim() !== '' && h.entry.plays > 0 && playable(h.track));
  const heardIds = new Set(src.heard.map((h) => h.track.videoId));
  const ranked = [...heard].sort((a, b) => playsSince(b.entry, cutoff) - playsSince(a.entry, cutoff) || b.entry.plays - a.entry.plays);
  const picks: Partial<Record<GeneratedKind, TopPick>> = {};
  const made = (kind: GeneratedKind, title: string, subtitle: string, songs: Track[], lead: readonly (string | null | undefined)[] = []): void => {
    if (songs.length < MIN_SONGS) return;
    const pictures = lead.filter((url): url is string => !!url);
    picks[kind] = { kind, day, title, subtitle, songs, ...(pictures.length > 0 ? { lead: pictures } : {}) };
  };

  // In loop: the songs played most over the last thirty days; the most repeated of all time stands in when there are few.
  {
    const thirty = ranked.filter((h) => playsSince(h.entry, cutoff) >= 2).slice(0, SIZE);
    const list = thirty.length >= MIN_SONGS ? thirty : heard.filter((h) => h.entry.plays >= 2).sort((a, b) => b.entry.plays - a.entry.plays).slice(0, SIZE);
    made(GeneratedKind.IN_LOOP, '', '', seededShuffle(list.map((h) => h.track), seed + 1));
  }

  // Likes Mix: every like, in another order each day.
  if (src.likes) {
    const liked = src.likes.filter((t) => t.title.trim() !== '' && playable(t));
    made(GeneratedKind.LIKES_MIX, '', '', seededShuffle(liked, seed + 2).slice(0, LIKES_SIZE));
  }

  // Rediscover: played a lot once, and not for a while.
  {
    const pool = heard
      .filter((h) => h.entry.plays >= 4 && h.entry.last >= 1 && h.entry.last < since)
      .sort((a, b) => b.entry.plays - a.entry.plays)
      .slice(0, SIZE * 2);
    made(GeneratedKind.REDISCOVER, '', '', seededShuffle(pool.map((h) => h.track), seed + 3).slice(0, SIZE));
  }

  // One year ago: what was played the fortnight around this day last year, the most played first.
  {
    const then = minusYear(day);
    const from = addDays(then, -7);
    const to = addDays(then, 7);
    const played = heard
      .map((h) => ({ h, plays: playsBetween(h.entry, from, to) }))
      .filter((x) => x.plays > 0)
      .sort((a, b) => b.plays - a.plays)
      .slice(0, SIZE)
      .map((x) => x.h.track);
    made(GeneratedKind.ONE_YEAR_AGO, then.slice(0, 4), '', played);
  }

  // Genre mix: the artists the listener has the most of, by genre, and only their songs.
  {
    const library = new Map<string, Map<string, { track: Track; plays: number }>>();
    const add = (track: Track, plays: number): void => {
      if (!track.title.trim() || !track.videoId || !playable(track)) return;
      const artist = artistOf(track);
      if (!artist || artist.toLowerCase().startsWith('<unknown')) return;
      const bucket = library.get(artist) ?? new Map<string, { track: Track; plays: number }>();
      const own = bucket.get(track.videoId);
      if (own) own.plays = Math.max(own.plays, plays);
      else bucket.set(track.videoId, { track, plays });
      library.set(artist, bucket);
    };
    for (const h of heard) add(h.track, h.entry.plays);
    for (const t of src.kept) add(t, 0);
    for (const t of src.likes ?? []) add(t, 0);
    const presence = (songs: Map<string, { plays: number }>) => songs.size + 0.25 * [...songs.values()].reduce((s, x) => s + x.plays, 0);
    const top = [...library.entries()].sort((a, b) => presence(b[1]) - presence(a[1])).slice(0, TOP_ARTISTS);

    const weight = new Map<string, number>();
    const members = new Map<string, string[]>();
    for (const [artist, songs] of top) {
      const share = Math.max(1, Math.trunc(presence(songs)));
      const genres = [...new Set((src.tags.get(artist.toLowerCase()) ?? []).map((g) => g.trim().toLowerCase()))]
        .filter((g) => g !== '' && !IGNORED_TAGS.has(g))
        .slice(0, 3);
      for (const genre of genres) {
        weight.set(genre, (weight.get(genre) ?? 0) + share);
        members.set(genre, [...(members.get(genre) ?? []), artist]);
      }
    }
    const rng = rngFor(seed);
    for (const genre of chooseGenres(weight, members, rng)) {
      const artists = chooseArtists(members.get(genre) ?? [], rng);
      const queues = artists.map((artist) => {
        const own = [...(library.get(artist)?.values() ?? [])].sort((a, b) => b.plays - a.plays);
        return [...seededShuffle(own.slice(0, 6), Math.floor(rng() * 2 ** 31)), ...own.slice(6)];
      });
      const picked: Track[] = [];
      while (picked.length < SIZE && queues.some((q) => q.length > 0)) {
        for (const q of queues) {
          const next = q.shift();
          if (next && picked.length < SIZE) picked.push(next.track);
        }
      }
      if (picked.length < MIN_SONGS) continue;
      const title = genre
        .split(/[ -]/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      // Three portraits first: the cover's strips. Without a photograph a strip shows a sleeve.
      const faces: (string | null)[] = [];
      if (fetchers?.artistImage && !offline) {
        for (const artist of artists) {
          if (faces.length === 3) break;
          const face = await fetchers.artistImage(artist).catch(() => null);
          if (face && !faces.includes(face)) faces.push(face);
        }
      }
      made(GeneratedKind.GENRE_MIX, title, artists.slice(0, 3).join(', '), picked, faces);
      break;
    }
  }

  // The lists that ask YouTube Music, as nobody, for songs like the ones played: none offline.
  const seeds = ranked.filter((h) => isStreamId(h.track.videoId) && h.entry.plays >= 2).slice(0, 8);
  const becauseSeed = seeds.length > 0 ? seeds[seed % Math.min(3, seeds.length)] : undefined;
  if (fetchers && !offline) {
    const radio = async (videoId: string): Promise<Track[]> => {
      try {
        return await fetchers.radio(videoId);
      } catch {
        failed = true;
        return [];
      }
    };

    if (becauseSeed) {
      const id = becauseSeed.track.videoId;
      const similar = (await radio(id)).filter((t) => t.videoId !== id && t.videoId.trim() !== '');
      const unique = [...new Map(similar.map((t) => [t.videoId, t] as const)).values()].slice(0, SIZE);
      made(GeneratedKind.BECAUSE_YOU_LIKE, becauseSeed.entry.title, becauseSeed.entry.artist, unique, [becauseSeed.track.thumbnail]);
    }

    const newSeeds = seeds.filter((h) => h.track.videoId !== becauseSeed?.track.videoId);
    if (newSeeds.length > 0) {
      const start = seed % newSeeds.length;
      const chosen = Array.from({ length: Math.min(3, newSeeds.length) }, (_, i) => newSeeds[(start + i) % newSeeds.length] as HeardSong);
      const lists: Track[][] = [];
      for (const seedSong of chosen) lists.push(await radio(seedSong.track.videoId));
      const seen = new Set<string>();
      const songs: Track[] = [];
      for (let index = 0; songs.length < SIZE && lists.some((l) => index < l.length); index++) {
        for (const list of lists) {
          const song = list[index];
          if (song && songs.length < SIZE && !heardIds.has(song.videoId) && !seen.has(song.videoId)) {
            seen.add(song.videoId);
            songs.push(song);
          }
        }
      }
      made(GeneratedKind.NEW_FOR_YOU, '', '', songs);
    }

    // Deep cuts: the artist the listener plays most (one of the first three, a different one daily), the songs not yet played.
    const artists = [...new Map(ranked.flatMap((h) => (h.entry.artistId?.startsWith('UC') ? [[h.entry.artistId, h.entry.artist] as const] : []))).entries()].slice(0, 3);
    if (artists.length > 0) {
      const [artistId, fallbackName] = artists[seed % artists.length] as [string, string];
      try {
        const page = await fetchers.artistSongs(artistId);
        const songs = page.songs.filter((t) => t.videoId.trim() !== '' && !heardIds.has(t.videoId));
        const unique = [...new Map(songs.map((t) => [t.videoId, t] as const)).values()].slice(0, SIZE);
        made(GeneratedKind.DEEP_CUTS, page.name.trim() || fallbackName, '', unique, [page.image]);
      } catch {
        failed = true;
      }
    }
  }

  const order = GENERATED_KINDS.flatMap((kind) => {
    const pick = picks[kind];
    if (!pick) return [];
    // Offline, what is kept is only what plays with no connection.
    const songs = offline ? pick.songs.filter(playable) : pick.songs;
    return songs.length >= MIN_SONGS ? [{ ...pick, songs }] : [];
  });
  return { picks: order, complete: !failed };
}

/** How large a cover's pictures are asked for (COVER_PX). */
const COVER_PX = 544;

/** The songs' sleeves, large and each once. */
const sleeves = (songs: readonly Track[], count: number): string[] =>
  [...new Set(songs.flatMap((t) => (t.thumbnail ? [artworkAtPixels(t.thumbnail, COVER_PX)] : [])))].slice(0, count);

/** The pictures a list's cover is made of, as many and in the order the phone gives each kind. */
export function topPickImages(pick: TopPick): string[] {
  const lead = (pick.lead ?? []).map((url) => artworkAtPixels(url, COVER_PX));
  const only = (images: string[], count: number) => [...new Set(images)].slice(0, count);
  switch (pick.kind) {
    case GeneratedKind.LIKES_MIX:
    case GeneratedKind.NEW_FOR_YOU:
      return sleeves(pick.songs, 12);
    case GeneratedKind.BECAUSE_YOU_LIKE:
      return only([...lead, ...sleeves(pick.songs, 6)], 7);
    case GeneratedKind.GENRE_MIX:
      return only([...lead, ...sleeves(pick.songs, 4 - lead.length)], 4);
    default:
      return only([...lead, ...sleeves(pick.songs, 4)], 4);
  }
}

// ---- Kept for the day -------------------------------------------------------------------------------------------

// The second form of the lists: with the pictures their covers are made of.
const STORE_KEY = 'auden:top-picks:2';

/** The day's lists kept on this device, or null when they were made on another day (or not at all). */
export function readStoredPicks(day: string): TopPick[] | null {
  try {
    const raw = globalThis.localStorage?.getItem(STORE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as { day?: unknown; picks?: unknown };
    return stored.day === day && Array.isArray(stored.picks) ? (stored.picks as TopPick[]) : null;
  } catch {
    return null;
  }
}

/** Keeps the day's lists until the next day; a storage that refuses (private mode, full) keeps nothing. */
export function writeStoredPicks(day: string, picks: readonly TopPick[]): void {
  try {
    globalThis.localStorage?.setItem(STORE_KEY, JSON.stringify({ day, picks }));
  } catch {
    // Nothing kept: the lists are made again the next time.
  }
}
