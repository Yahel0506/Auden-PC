import type { StoredBucket, TrackRow } from '../db/schema';
import { primaryArtist } from './credit';

/** A cover the phone kept as a file of its own: nothing here can open it. */
export const isPhoneArt = (url: string | null | undefined): boolean => /^(file|content):/i.test(url ?? '');

/** No cover here: none was kept, or it stayed on the phone. */
const lacksArt = (url: string | null | undefined): boolean => !url || isPhoneArt(url);

/** YouTube's own picture of a video, for a cover that stayed on the phone. */
export const streamThumb = (id: string): string | null => (/^[A-Za-z0-9_-]{11}$/.test(id) ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null);

/**
 * The months with covers this computer can show, for display only: what is stored stays as the phone wrote it. A
 * downloaded song's cover is a path of the phone; the same song's in another month or in the library is used, then its
 * album's, then YouTube's own picture of the video. An artist kept without a picture gets a cover of theirs, too.
 */
export function withShowableArt(months: StoredBucket[], rows: readonly Pick<TrackRow, 'videoId' | 'thumbnailUrl'>[]): StoredBucket[] {
  const bySong = new Map<string, string>();
  const byAlbum = new Map<string, string>();
  const byArtist = new Map<string, string>();
  const keep = (map: Map<string, string>, key: string | null | undefined, art: string | null) => {
    if (key && art && !isPhoneArt(art) && !map.has(key)) map.set(key, art);
  };
  for (const row of rows) keep(bySong, row.videoId, row.thumbnailUrl);
  for (const m of months) for (const t of m.tracks) keep(bySong, t.id, t.art);
  const songs = months.flatMap((m) => m.tracks);
  for (const t of songs) keep(byAlbum, t.album, bySong.get(t.id) ?? null);
  const songArt = (t: StoredBucket['tracks'][number]) => bySong.get(t.id) ?? (t.album ? byAlbum.get(t.album) : undefined) ?? streamThumb(t.id);
  for (const t of songs) {
    keep(byAlbum, t.album, songArt(t));
    keep(byArtist, primaryArtist(t.artist), songArt(t));
  }
  return months.map((m) => ({
    ...m,
    tracks: m.tracks.map((t) => (lacksArt(t.art) ? { ...t, art: songArt(t) } : t)),
    artists: m.artists.map((a) => (lacksArt(a.art) ? { ...a, art: byArtist.get(primaryArtist(a.name) ?? a.name) ?? null } : a)),
    albums: m.albums.map((a) => (lacksArt(a.art) ? { ...a, art: byAlbum.get(a.name) ?? null } : a)),
  }));
}

/** True when any cover needs `withShowableArt`: the library is only read then. */
export const hasPhoneArt = (months: readonly StoredBucket[]): boolean => months.some((m) => [...m.tracks, ...m.artists, ...m.albums].some((e) => lacksArt(e.art)));
