import { fetchSearchFiltered } from '@/data/music/api';
import type { MusicItem } from '@/data/music/types';
import { isExactArtistMatch, normalizedArtistName } from '@/lib/artistCredits';

const normalize = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** "Abbey Road (Remastered 2019)", "Views - Deluxe" → the title without the edition. */
const withoutEdition = (title: string): string => title.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+-\s+.*$/, '').trim();

/**
 * Which YouTube Music album search result is a given Spotify album (AlbumMatch): the same title once editions and
 * punctuation are set aside, by an artist the result names. Strict on purpose: a wrong album copied whole is worse than
 * one reported as not found.
 */
export function pickAlbum(candidates: readonly MusicItem[], title: string, artist: string): MusicItem | null {
  const wanted = normalize(title);
  if (!wanted) return null;
  const bare = normalize(withoutEdition(title));
  const artists = artist.split(/[,&]/).map(normalize).filter(Boolean);
  const albums = candidates.filter((item) => {
    if (item.kind !== 'album' || !item.id.startsWith('MPREb')) return false;
    const byline = normalize([item.subtitle, ...item.artists.map((a) => a.name)].join(' '));
    return !artists.length || artists.some((a) => byline.includes(a));
  });
  // The very title first; only then the same title under another edition, and a live album is never the studio one.
  const live = (t: string) => /(^| )live( |$)/.test(normalize(t));
  return albums.find((a) => normalize(a.title) === wanted) ?? albums.find((a) => normalize(withoutEdition(a.title)) === bare && live(a.title) === live(title)) ?? null;
}

/** The YouTube Music album that is [title] by [artist], or null. */
export async function findAlbum(title: string, artist: string): Promise<MusicItem | null> {
  const { data } = await fetchSearchFiltered([title, artist].filter((s) => s.trim()).join(' '), 'albums');
  return pickAlbum(data, title, artist);
}

/** The YouTube Music page of the artist called exactly [name], or null. */
export async function findArtistPage(name: string): Promise<string | null> {
  if (!normalizedArtistName(name)) return null;
  const { data } = await fetchSearchFiltered(name, 'artists');
  return data.find((a) => a.kind === 'artist' && a.id.startsWith('UC') && isExactArtistMatch(a.title, name))?.id ?? null;
}
