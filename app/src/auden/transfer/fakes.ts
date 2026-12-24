import { vi } from 'vitest';
import type { Track } from '@/data/music/types';
import type { SaveOptions } from '../playlists/cloudSaver';
import type { TransferDeps } from './session';
import type { Offer, Unit } from './model';
import { unitId } from './model';

/** Fakes for the transfer's tests: nothing here reads or writes anything real, and every write is a spy to assert on. */
export const track = (id: string): Track => ({ videoId: id, title: id, artists: [{ name: 'A', id: null }], album: null, durationSec: 1, explicit: false, thumbnail: null, index: null, plays: null });

export const unit = (kind: Unit['kind'], ref: string, title = ref): Unit => ({ id: unitId(kind, ref), kind, title, ref });

export const offerOf = (over: Partial<Offer> = {}): Offer => ({ likes: true, playlists: [unit('playlist', 'p1', 'One'), unit('playlist', 'p2', 'Two')], albums: [unit('album', 'MPREb_a', 'Album')], artists: [], unreadable: new Set(), ...over });

export function fakeDeps(over: Partial<TransferDeps> = {}) {
  const deps = {
    readOffer: vi.fn(async () => offerOf()),
    saveYouTubeCopy: vi.fn(async (_id: string, title: string, _thumb?: string | null, _o?: SaveOptions) => ({ playlistId: `copy-${title}`, created: true, added: 3, removed: 0, name: title, unmatched: 0 })),
    saveSpotifyCopy: vi.fn(async (_id: string, title: string, _cover?: string | null, _o?: SaveOptions) => ({ playlistId: `copy-${title}`, created: true, added: 2, removed: 0, name: title, unmatched: 1, matched: 2, missing: ['Lost · Band'] })),
    findAlbum: vi.fn(async (title: string): Promise<{ id: string; title: string; thumbnail: string | null } | null> => ({ id: `MPREb_${title}`, title, thumbnail: null })),
    followArtists: vi.fn(async (artists: readonly Unit[]) => artists.length),
    readSpotify: vi.fn(async () => ({ items: [{ id: 's1', title: 'S1' }, { id: 's2', title: 'S2' }, { id: 's3', title: 'S3', artist: 'Nobody' }], complete: true })),
    match: vi.fn(async (item: { id: string }) => (item.id === 's3' ? null : track(`yt-${item.id}`))),
    readYouTubeLikes: vi.fn(async () => [track('l1'), track('l2')]),
    likeOnDevice: vi.fn(async (_tracks: Track[]) => 'liked'),
    createAccountPlaylist: vi.fn(async () => 'PL-new'),
    likeInAccount: vi.fn(async () => undefined),
    importFile: vi.fn(async () => ({ playlistId: 'imported' })),
    ...over,
  } satisfies TransferDeps;
  return deps;
}
