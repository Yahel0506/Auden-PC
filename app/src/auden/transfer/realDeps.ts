import { createPlaylist, fetchLibrary, fetchSubscriptions, setTrackLiked, type Paged } from '@/data/music/api';
import type { BrowsePage } from '@/data/music/types';
import { LIKED_ID, fetchSpotifyAlbums, fetchSpotifyArtists, fetchSpotifyPlaylists } from '@/data/spotify/api';
import { importFiles, saveSpotifyToDevice, saveYouTubeToDevice } from '../playlists/actions';
import { matchAll } from '../playlists/matchAll';
import { importDeviceLikes } from '../library/deviceLikes';
import { followArtists, followedArtists, isYouTubeArtist } from '../library/followedArtists';
import { cloudDeps } from '../playlists/cloudDeps';
import { findAlbum, findArtistPage } from './catalogMatch';
import type { TransferDeps } from './session';
import { unitId, type Offer, type SourceId, type Unit } from './model';

// The real readers and writers, all of them the app's own (the Library pages, the Spotify page, "Save to device").
// Reads never change anything; the writes are createAccountPlaylist and likeInAccount, which the session only reaches
// after the listener confirmed.

type Category = 'playlist' | 'album' | 'artist';

/** Every page of a library section, following its continuations (a grid is one page of many). */
async function readSection(kind: Category, first: Promise<Paged<BrowsePage>>): Promise<Unit[]> {
  const items = new Map<string, Unit>();
  let page: Paged<BrowsePage> | null = await first;
  for (let guard = 0; page && guard < 200; guard++) {
    for (const item of page.data.grid) {
      if (item.kind !== kind) continue;
      // The liked-songs list is the "likes" unit, not a playlist of its own.
      if (/^(VL)?LM$/.test(item.id)) continue;
      const id = unitId(kind, item.id);
      items.set(id, { id, kind, title: item.title, ref: item.id, thumbnail: item.thumbnail, subtitle: kind === 'artist' ? null : item.subtitle });
    }
    page = page.next ? await page.next() : null;
  }
  return [...items.values()];
}

/** Reads the categories one after the other; one that fails is marked unreadable and the rest are still offered. */
async function offerFrom(readers: Record<Category, () => Promise<Unit[]>>): Promise<Offer> {
  const unreadable = new Set<Category>();
  const read = (kind: Category) =>
    readers[kind]().catch((error: unknown) => {
      console.error(`Auden transfer: could not read the ${kind} list`, error);
      unreadable.add(kind);
      return [] as Unit[];
    });
  const playlists = await read('playlist');
  const albums = await read('album');
  const artists = await read('artist');
  // The likes need no listing, but a source that answered nothing at all is not offering them.
  return { likes: unreadable.size < 3, playlists, albums, artists, unreadable };
}

const readYouTube = (): Promise<Offer> =>
  offerFrom({
    playlist: () => readSection('playlist', fetchLibrary('playlists')),
    album: () => readSection('album', fetchLibrary('albums')),
    artist: () => readSection('artist', fetchSubscriptions()),
  });

const readSpotifyOffer = (): Promise<Offer> =>
  offerFrom({
    playlist: async () =>
      (await fetchSpotifyPlaylists())
        .filter((p) => p.id !== LIKED_ID)
        .map((p) => ({ id: unitId('playlist', p.id), kind: 'playlist', title: p.name, subtitle: p.owner, ref: p.id, thumbnail: p.imageUrl })),
    album: async () => (await fetchSpotifyAlbums()).map((a) => ({ id: unitId('album', a.id), kind: 'album', title: a.name, subtitle: a.artist, ref: a.id, thumbnail: a.imageUrl })),
    artist: async () => (await fetchSpotifyArtists()).map((a) => ({ id: unitId('artist', a.id), kind: 'artist', title: a.name, ref: a.id, thumbnail: a.imageUrl })),
  });

/** Into the artists followed in Auden: YouTube's as they are, Spotify's by their YouTube Music page when there is one. */
async function follow(artists: readonly Unit[], source: SourceId, { signal, onProgress }: Parameters<TransferDeps['followArtists']>[2]): Promise<number> {
  const service = source === 'spotify' ? 'SPOTIFY' : 'YT_MUSIC';
  const known = new Map(followedArtists().filter((a) => a.originService === service && isYouTubeArtist(a.id)).map((a) => [a.originId, a.id]));
  const pages =
    source === 'spotify'
      ? (await matchAll(artists, async (a) => known.get(a.ref) ?? findArtistPage(a.title), { signal, onProgress: (done, total) => onProgress?.({ stage: 'matching', done, total }) })).found
      : artists.map((a) => a.ref);
  signal?.throwIfAborted();
  const now = Date.now();
  followArtists(
    artists.map((a, i) => ({
      // Kept under its Spotify id when no page was found: still followed, by name.
      id: pages[i] ?? `spotify:artist:${a.ref}`,
      name: a.title,
      thumb: a.thumbnail ?? null,
      originService: service,
      originId: a.ref,
      // Newest first, as the source listed them.
      addedAt: now - i,
    })),
  );
  return artists.length;
}

export const realDeps: TransferDeps = {
  readOffer: (source) => (source === 'spotify' ? readSpotifyOffer() : readYouTube()),
  saveYouTubeCopy: saveYouTubeToDevice,
  saveSpotifyCopy: saveSpotifyToDevice,
  findAlbum,
  followArtists: follow,
  readYouTubeLikes: async () => (await cloudDeps.youtube('VLLM')).tracks,
  likeOnDevice: importDeviceLikes,
  readSpotify: async (playlistId, options) => {
    const { items, complete } = await cloudDeps.spotify.tracks(playlistId, options);
    return { items, complete };
  },
  match: (item, index) => cloudDeps.spotify.match(item as Parameters<typeof cloudDeps.spotify.match>[0], index),
  createAccountPlaylist: (title, videoIds, note) => createPlaylist(title, videoIds, note),
  likeInAccount: (videoId) => setTrackLiked(videoId, true),
  importFile: async (file) => ({ playlistId: (await importFiles([file], { online: true })) ?? null }),
};

