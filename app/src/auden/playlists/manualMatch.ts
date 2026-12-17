import type { Track } from '@/data/music/types';
import { onManualMatch } from '@/data/spotify/matches';
import { notifyStores } from '../db/notify';
import { openAudenDb } from '../db/schema';
import { ensureTrackRow } from './store';

/**
 * The listener fixed a Spotify song's YouTube Music match by hand: every saved copy that holds the wrong one for that
 * Spotify id now holds the right one, in the same place. If the copy already has the right song, the wrong entry goes
 * instead. Only entries a sync put there (they carry `fromSpotifyId`) are touched; a song added by hand is theirs.
 */
export async function replaceSpotifyMatch(spotifyId: string, track: Track): Promise<number> {
  let rowId: number;
  try {
    rowId = await ensureTrackRow(track);
  } catch {
    return 0; // a track that can't be stored (synthetic id) is not a replacement
  }
  const db = await openAudenDb();
  const tx = db.transaction('playlist_entry', 'readwrite');
  const store = tx.objectStore('playlist_entry');
  const all = await store.getAll();
  let changed = 0;
  for (const entry of all) {
    if (entry.fromSpotifyId !== spotifyId || entry.trackId === rowId) continue;
    const already = all.some((e) => e.playlistId === entry.playlistId && e.trackId === rowId);
    if (already) await store.delete(entry.entryId!);
    else await store.put({ ...entry, trackId: rowId });
    changed++;
  }
  await tx.done;
  if (changed) notifyStores('playlist_entry', 'playlist');
  return changed;
}

/**
 * A Spotify song with no YouTube Music song any more (its pick undone, or no match found): the saved copies drop the
 * entries the sync put there for it. A song added by hand is not one of them. Returns how many entries went.
 */
export async function dropSpotifyEntries(spotifyId: string): Promise<number> {
  const db = await openAudenDb();
  const tx = db.transaction('playlist_entry', 'readwrite');
  const store = tx.objectStore('playlist_entry');
  let removed = 0;
  for (const entry of await store.getAll()) {
    if (entry.fromSpotifyId !== spotifyId) continue;
    await store.delete(entry.entryId!);
    removed++;
  }
  await tx.done;
  if (removed) notifyStores('playlist_entry', 'playlist');
  return removed;
}

/** Applies manual matches to saved copies as they happen. Returns the cleanup. */
export function startManualMatchSync(): () => void {
  return onManualMatch((spotifyId, track) => void replaceSpotifyMatch(spotifyId, track).catch(() => undefined));
}
