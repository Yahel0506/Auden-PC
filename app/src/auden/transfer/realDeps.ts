import { createPlaylist, fetchLibrary, setTrackLiked, type Paged } from '@/data/music/api';
import type { BrowsePage } from '@/data/music/types';
import { LIKED_ID, fetchSpotifyPlaylists } from '@/data/spotify/api';
import { importFiles, saveSpotifyToDevice, saveYouTubeToDevice } from '../playlists/actions';
import { importDeviceLikes } from '../library/deviceLikes';
import { cloudDeps } from '../playlists/cloudDeps';
import type { TransferDeps } from './session';
import { unitId, type Offer, type Unit } from './model';

// The real readers and writers, all of them the app's own (the Library pages, the Spotify page, "Save to device").
// Reads never change anything; the writes are createAccountPlaylist and likeInAccount, which the session only reaches
// after the listener confirmed.

/** Every page of a library section, following its continuations (a grid is one page of many). */
async function readSection(section: 'albums' | 'playlists'): Promise<Unit[]> {
  const items: Unit[] = [];
  let page: Paged<BrowsePage> | null = await fetchLibrary(section);
  for (let guard = 0; page && guard < 200; guard++) {
    for (const item of page.data.grid) {
      if (section === 'albums' && item.kind !== 'album') continue;
      if (section === 'playlists' && item.kind !== 'playlist') continue;
      // The liked-songs list is the "likes" unit, not a playlist of its own.
      if (/^(VL)?LM$/.test(item.id)) continue;
      const kind = section === 'albums' ? 'album' : 'playlist';
      items.push({ id: unitId(kind, item.id), kind, title: item.title, ref: item.id, thumbnail: item.thumbnail });
    }
    page = page.next ? await page.next() : null;
  }
  return items;
}

async function readYouTube(): Promise<Offer> {
  const unreadable = new Set<'playlist' | 'album' | 'artist'>();
  const playlists = await readSection('playlists').catch(() => (unreadable.add('playlist'), [] as Unit[]));
  const albums = await readSection('albums').catch(() => (unreadable.add('album'), [] as Unit[]));
  return { likes: true, playlists, albums, artists: [], unreadable };
}

async function readSpotifyOffer(): Promise<Offer> {
  const all = await fetchSpotifyPlaylists();
  const playlists: Unit[] = all
    .filter((p) => p.id !== LIKED_ID)
    .map((p) => ({ id: unitId('playlist', p.id), kind: 'playlist', title: p.name, ref: p.id, thumbnail: p.imageUrl }));
  return { likes: all.some((p) => p.id === LIKED_ID), playlists, albums: [], artists: [], unreadable: new Set() };
}

export const realDeps: TransferDeps = {
  readOffer: (source) => (source === 'spotify' ? readSpotifyOffer() : readYouTube()),
  saveYouTubeCopy: saveYouTubeToDevice,
  saveSpotifyCopy: saveSpotifyToDevice,
  readYouTubeLikes: async () => (await cloudDeps.youtube('VLLM')).tracks,
  likeOnDevice: importDeviceLikes,
  readSpotify: async (playlistId) => {
    const { items, complete } = await cloudDeps.spotify.tracks(playlistId);
    return { items, complete };
  },
  match: (item, index) => cloudDeps.spotify.match(item as Parameters<typeof cloudDeps.spotify.match>[0], index),
  createAccountPlaylist: (title, videoIds, note) => createPlaylist(title, videoIds, note),
  likeInAccount: (videoId) => setTrackLiked(videoId, true),
  importFile: async (file) => ({ playlistId: (await importFiles([file], { online: true })) ?? null }),
};

