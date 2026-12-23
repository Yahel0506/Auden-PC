import { lyricsGet, urlWith } from '@/lyrics/http';

// Port of data/AppleArtistGenres.kt: an artist's main genre as Apple's catalogue files it, off the public artist
// search (no key, no account). What the genre mix is grouped by when the files' own tags say nothing.

const STORE = 'auden:apple-genres';

/** Case, accents, "$" as "s" and everything that is not a letter or digit dropped (AppleCatalogue.matchKey). */
export const matchKey = (name: string): string => name.toLowerCase().replace(/\$/g, 's').normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');

/** The genre of the result whose name is [name]'s; '' when Apple answered with no such artist; null when the body is unusable. */
export function genreFromSearch(body: string, name: string): string | null {
  let results: unknown;
  try {
    results = (JSON.parse(body) as { results?: unknown }).results;
  } catch {
    return null;
  }
  if (!Array.isArray(results)) return null;
  const key = matchKey(name);
  const hit = results.find((r): r is { artistName: string; primaryGenreName?: unknown } => !!r && typeof r === 'object' && matchKey(String((r as { artistName?: unknown }).artistName ?? '')) === key);
  const genre = typeof hit?.primaryGenreName === 'string' ? hit.primaryGenreName.trim() : '';
  return genre;
}

export type GenreGet = (url: string) => Promise<string | null>;

const known = new Map<string, string>();
let loaded = false;

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    const stored = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, unknown>;
    // Empty answers are not kept across runs: a build that could not reach Apple once wrote every artist down as
    // genre-less, and that stuck for good.
    for (const [k, v] of Object.entries(stored)) if (typeof v === 'string' && v) known.set(k, v);
  } catch {
    /* no storage: answers last as long as the page */
  }
}

function save(): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(Object.fromEntries([...known].filter(([, v]) => v))));
  } catch {
    /* full or unavailable */
  }
}

/** Forgets what was learnt (tests). */
export function resetArtistGenres(): void {
  known.clear();
  loaded = false;
}

/**
 * [artist]'s genre, or null when Apple has no artist by that name. A failed request is not remembered; Apple
 * answering without that artist is, for the page's life.
 */
export async function appleGenreOf(artist: string, get: GenreGet = (url) => lyricsGet(url)): Promise<string | null> {
  load();
  const key = matchKey(artist);
  if (!key) return null;
  const cached = known.get(key);
  if (cached !== undefined) return cached || null;
  const country = (typeof navigator === 'undefined' ? '' : (navigator.language.split('-')[1] ?? '')).toLowerCase();
  const body = await get(urlWith('https://itunes.apple.com/search', { term: artist, entity: 'musicArtist', limit: 5, country: /^[a-z]{2}$/.test(country) ? country : 'us' })).catch(() => null);
  if (body == null) return null;
  const genre = genreFromSearch(body, artist);
  if (genre == null) return null;
  known.set(key, genre);
  save();
  return genre || null;
}

/**
 * Genres for [artists] that have none, four lookups at a time: lower-case artist -> [genre]. Artists Apple does not
 * know, and lookups that failed, are left out.
 */
export async function appleGenres(artists: readonly string[], get?: GenreGet, signal?: AbortSignal): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, artists.length) }, async () => {
      while (next < artists.length && !signal?.aborted) {
        const artist = artists[next++]!;
        const genre = await appleGenreOf(artist, get);
        if (genre) out.set(artist.toLowerCase(), [genre]);
      }
    }),
  );
  return out;
}
