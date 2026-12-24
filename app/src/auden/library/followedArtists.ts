import { useSyncExternalStore } from 'react';
import type { FollowedArtist } from '../backup/format';
import { readHeldExtras, setHeldFollowed } from '../backup/passthrough';

/**
 * The artists followed in Auden (FollowedArtists.kt): the listener's own list, on this device, shown in Library ›
 * Artists. It is the list the phone's backup brings and takes back; following here writes nothing to any account.
 */

const listeners = new Set<() => void>();
let held: { raw: string; list: FollowedArtist[] } = { raw: '[]', list: [] };

/** The same array until the list changes, as useSyncExternalStore needs. */
export function followedArtists(): FollowedArtist[] {
  const list = readHeldExtras().followedArtists ?? [];
  const raw = JSON.stringify(list);
  if (raw !== held.raw) held = { raw, list };
  return held.list;
}

function save(list: FollowedArtist[]): void {
  setHeldFollowed(list);
  listeners.forEach((l) => l());
}

export const isYouTubeArtist = (id: string): boolean => id.startsWith('UC');

/** Follows those not followed yet, returning how many were new. One kept by its service's id until a page was found takes the page. */
export function followArtists(artists: readonly FollowedArtist[]): number {
  let list = [...followedArtists()];
  const before = new Set(list.map((a) => a.id));
  let added = 0;
  for (const artist of artists) {
    if (list.some((a) => a.id === artist.id)) continue;
    const sameOrigin = (a: FollowedArtist) => !!artist.originId && a.originId === artist.originId && a.originService === artist.originService;
    const stand = list.find(sameOrigin);
    if (stand && (isYouTubeArtist(stand.id) || !isYouTubeArtist(artist.id))) continue;
    if (stand) list = list.map((a) => (a === stand ? { ...artist, addedAt: stand.addedAt } : a));
    else {
      list.push(artist);
      if (!before.has(artist.id)) added++;
    }
  }
  save(list);
  return added;
}

export function unfollowArtist(id: string): void {
  save(followedArtists().filter((a) => a.id !== id && a.originId !== id));
}

/** Makes the list exactly [artists]: what linked devices agreed on. */
export const setFollowedArtists = (artists: FollowedArtist[]): void => save(artists);

export function subscribeToFollowed(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useFollowedArtists(): FollowedArtist[] {
  return useSyncExternalStore(subscribeToFollowed, followedArtists);
}
