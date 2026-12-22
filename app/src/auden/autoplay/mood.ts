import type { DjTrack } from '../dj/model';
import { leadArtist, leadOf } from '../dj/model';

// Port of dev/auden/autoplay/MoodEngine.kt: the pure part (families, the listener's taste, ranking).

export type MoodId = 'known' | 'popular' | 'discover' | 'obscure' | `genre:${string}`;
export interface Taste {
  artists: string[];
  genres: string[];
}
const MAX_GENRE_CHIPS = 7;

const FAMILIES: ReadonlyArray<readonly [family: string, words: readonly string[]]> = [
  ['reggaeton', ['reggaeton', 'reggaetón', 'urbano', 'dembow', 'perreo', 'latin trap', 'trap latino']],
  ['regional mexicano', ['mexican', 'mexicano', 'corrido', 'banda', 'norteñ', 'norten', 'mariachi', 'ranchera', 'sierreño', 'sierreno', 'grupero']],
  ['tropical', ['cumbia', 'salsa', 'bachata', 'merengue', 'tropical', 'vallenato']],
  ['hip hop', ['hip hop', 'hiphop', 'rap', 'trap', 'drill', 'grime']],
  ['metal', ['metal', 'hardcore', 'metalcore']],
  ['alternative', ['indie', 'alternative', 'alternativ', 'shoegaze', 'dream pop', 'bedroom', 'emo', 'grunge', 'post punk', 'lo fi', 'lofi', 'garage']],
  ['rock', ['punk', 'rock']],
  ['r&b', ['r&b', 'rnb', 'soul', 'funk', 'neo soul']],
  ['electronic', ['electro', 'edm', 'house', 'techno', 'dance', 'trance', 'dubstep', 'drum and bass', 'synthwave', 'disco']],
  ['reggae', ['reggae', 'ska', 'dancehall']],
  ['jazz', ['jazz', 'bossa', 'swing']],
  ['classical', ['classical', 'clásica', 'clasica', 'orchestra', 'opera', 'piano']],
  ['country', ['country', 'bluegrass', 'americana']],
  ['folk', ['folk', 'acoustic', 'acústic', 'cantautor']],
  ['blues', ['blues']],
  ['romantic', ['bolero', 'balada', 'ballad', 'romantic', 'romántic']],
  ['latin', ['latin', 'latino', 'latina', 'español', 'espanol', 'spanish']],
  ['pop', ['k pop', 'kpop', 'j pop', 'jpop', 'pop']],
];
const NOT_A_GENRE = ['film', 'game', 'soundtrack', 'score', 'kids', 'children', 'comedy', 'spoken', 'podcast', 'audiobook', 'singer & songwriter', 'singer songwriter'];

/** A genre as one of the broad families the chips are made of, the most particular first; null when it is none. */
export function family(raw: string): string | null {
  const g = raw.toLowerCase().replaceAll('-', ' ').trim();
  if (!g) return null;
  const has = (words: readonly string[]) => words.some((w) => g.includes(w));
  if (has(NOT_A_GENRE) && !g.includes('folk')) return null;
  return FAMILIES.find(([, words]) => has(words))?.[0] ?? null;
}

/** The families a song counts for: its own tag's, then its artist's. */
export function familiesOf(track: DjTrack, artistGenres: (artist: string) => readonly string[]): string[] {
  const all = [track.genre ? family(track.genre) : null, ...artistGenres(leadArtist(track)).map(family)];
  return [...new Set(all.filter((f): f is string => f !== null))];
}

/** The listener's artists (this month counts more) and the genres with a real share of the listening, at most seven. */
export function tasteOf(tracks: readonly DjTrack[], artistGenres: (artist: string) => readonly string[]): Taste {
  const played = tracks.filter((t) => t.plays > 0);
  const artists = new Map<string, number>();
  const weight = new Map<string, number>();
  for (const t of played) {
    const lead = leadArtist(t);
    artists.set(lead, (artists.get(lead) ?? 0) + t.plays30 * 2 + t.plays);
    familiesOf(t, artistGenres).forEach((f, i) => weight.set(f, (weight.get(f) ?? 0) + (t.plays + t.plays30) / (i + 1)));
  }
  const total = Math.max(1, [...weight.values()].reduce((a, b) => a + b, 0));
  const byValue = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]);
  return {
    artists: byValue(artists).map(([a]) => a),
    genres: byValue(weight).filter(([, w]) => w / total >= 0.02).map(([g]) => g).slice(0, MAX_GENRE_CHIPS),
  };
}

export function moodIds(tracks: readonly DjTrack[], taste: Taste): MoodId[] {
  const base: MoodId[] = tracks.some((t) => t.plays > 0) ? ['known', 'popular', 'discover', 'obscure'] : [];
  return [...base, ...taste.genres.map((g): MoodId => `genre:${g}`)];
}

/** Songs already played, close to the playing artist and the listener's habits; one of each artist in turn. */
export function knownIds(tracks: readonly DjTrack[], seedArtist: string, now: number, random: () => number = Math.random): string[] {
  const seed = leadOf(seedArtist).toLowerCase();
  const byArtist = new Map<string, Array<{ id: string; score: number }>>();
  for (const t of tracks) {
    if (t.plays <= 0 || t.localUri) continue;
    const days = Math.max(0, (now - t.lastPlayedAt) / 86_400_000);
    const lead = leadArtist(t);
    const score = t.plays + t.plays30 * 2 + (lead.toLowerCase() === seed ? 6 : 0) + random() * 8 - Math.min(days, 60) / 30;
    byArtist.set(lead, [...(byArtist.get(lead) ?? []), { id: t.id, score }]);
  }
  const lists = [...byArtist.values()].map((l) => l.sort((a, b) => b.score - a.score)).sort((a, b) => b[0]!.score - a[0]!.score);
  const out: string[] = [];
  for (let round = 0; round < 3; round++) for (const l of lists) if (l[round]) out.push(l[round]!.id);
  return out.slice(0, 80);
}

/** One from each list in turn, no artist more than [perArtist] times. */
export function interleave<T>(lists: ReadonlyArray<readonly T[]>, artistOf: (item: T) => string, perArtist: number): T[] {
  const out: T[] = [];
  const count = new Map<string, number>();
  for (let round = 0; round < Math.max(0, ...lists.map((l) => l.length)); round++) {
    for (const l of lists) {
      const item = l[round];
      if (item === undefined) continue;
      const lead = leadOf(artistOf(item)).toLowerCase();
      if ((count.get(lead) ?? 0) >= perArtist) continue;
      count.set(lead, (count.get(lead) ?? 0) + 1);
      out.push(item);
    }
  }
  return out;
}

/**
 * Songs not heard yet, from several radios: what more of them agree on first. [obscure]: only what a single radio
 * offered, from deep in it, by an artist the listener does not play.
 */
export function discoverFrom<T extends { videoId: string }>(
  radios: ReadonlyArray<readonly T[]>,
  heard: readonly DjTrack[],
  skip: ReadonlySet<string>,
  artistOf: (item: T) => string,
  obscure: boolean,
  random: () => number = Math.random,
): T[] {
  const heardIds = new Set(heard.map((t) => t.id));
  const known = new Set(heard.map((t) => leadArtist(t).toLowerCase()));
  const found = new Map<string, { item: T; seen: number; depth: number }>();
  for (const radio of radios) {
    radio.forEach((item, i) => {
      if (!item.videoId || heardIds.has(item.videoId) || skip.has(item.videoId)) return;
      const f = found.get(item.videoId) ?? { item, seen: 0, depth: 0 };
      f.seen++;
      f.depth = Math.max(f.depth, i / radio.length);
      found.set(item.videoId, f);
    });
  }
  return [...found.values()]
    .filter((f) => !obscure || (f.seen === 1 && !known.has(leadOf(artistOf(f.item)).toLowerCase())))
    .map((f) => ({ item: f.item, score: obscure ? f.depth + random() * 0.3 : f.seen + random() * 0.5 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 60)
    .map((f) => f.item);
}
