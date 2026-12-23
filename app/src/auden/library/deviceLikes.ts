import { useQuery } from '@tanstack/react-query';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import type { Track } from '@/data/music/types';
import { CLIP_ID_PREFIX, LOCAL_ID_PREFIX } from '@/playback/source';
import { notifyStores } from '../db/notify';
import { audenKey } from '../db/queries';
import { openAudenDb } from '../db/schema';
import { addTracks, entriesOf, LIKED_PLAYLIST_ID, moveEntry, removeEntry } from '../playlists/store';

/**
 * Likes kept on this device (Android's OfflinePlaylists "Liked"): a built-in playlist in the Library's playlists,
 * newest first. A heart is Auden's own, so nothing here is sent to an account. It is what a guest, a local file, a
 * download or an addon song is liked with; a YouTube song liked while signed in still goes to the account (see
 * `usesDeviceLikes`). The playlist is made on the first like, so an empty library shows no empty "Liked songs".
 */
export { LIKED_PLAYLIST_ID };

/** True for the songs a heart is kept on the device for: no account to like against, or nothing an account has. */
export function usesDeviceLikes(videoId: string | null | undefined, signedIn: boolean): boolean {
  if (!videoId || videoId.startsWith(CLIP_ID_PREFIX)) return false;
  return !signedIn || videoId.startsWith(LOCAL_ID_PREFIX) || videoId.startsWith('src:');
}

async function ensureLikedPlaylist(): Promise<void> {
  const db = await openAudenDb();
  if (await db.get('playlist', LIKED_PLAYLIST_ID)) return;
  const now = Date.now();
  try {
    await db.add('playlist', { id: LIKED_PLAYLIST_ID, title: translateUi('device_likes.title'), createdAt: now, updatedAt: now, pinned: false, sourceId: null, coverUrl: null });
  } catch {
    // Made by another tab in the meantime.
  }
  notifyStores('playlist');
}

/** The ids a liked row answers to: its video id, and the synthetic id of its file. */
async function likedKeys(): Promise<Array<{ entryId: number; keys: string[] }>> {
  const out: Array<{ entryId: number; keys: string[] }> = [];
  for (const { entry, row } of await entriesOf(LIKED_PLAYLIST_ID)) {
    if (!row) continue;
    const keys: string[] = [];
    if (row.videoId) keys.push(row.videoId);
    if (row.id != null) keys.push(`${LOCAL_ID_PREFIX}${row.id}`);
    out.push({ entryId: entry.entryId, keys });
  }
  return out;
}

export async function isDeviceLiked(videoId: string): Promise<boolean> {
  return (await likedKeys()).some((e) => e.keys.includes(videoId));
}

/** Likes or unlikes [track] on the device. A like goes to the top of the list; false when the song cannot be kept. */
export async function setDeviceLiked(track: Track, liked: boolean): Promise<boolean> {
  if (!liked) {
    for (const e of await likedKeys()) if (e.keys.includes(track.videoId)) await removeEntry(e.entryId);
    return true;
  }
  await ensureLikedPlaylist();
  const result = await addTracks(LIKED_PLAYLIST_ID, [track], { exact: true });
  if (result.skipped) return false;
  if (result.added) {
    const entries = await entriesOf(LIKED_PLAYLIST_ID);
    const added = entries[entries.length - 1];
    const first = entries[0];
    if (added && first && added.entry.entryId !== first.entry.entryId) await moveEntry(LIKED_PLAYLIST_ID, added.entry.entryId, first.entry.entryId);
  }
  return true;
}

/** Whether [videoId] is liked on the device; kept fresh as the liked list changes. */
export function useDeviceLiked(videoId: string | null | undefined) {
  return useQuery({
    queryKey: audenKey('playlist_entry', 'device-liked'),
    queryFn: async () => new Set((await likedKeys()).flatMap((e) => e.keys)),
    staleTime: Infinity,
    select: (keys) => (videoId ? keys.has(videoId) : false),
  });
}

/** Makes the liked list exactly [tracks], in that order (newest first): what a restore of the phone's Liked does. */
export async function replaceDeviceLiked(tracks: readonly Track[]): Promise<void> {
  await ensureLikedPlaylist();
  for (const { entry } of await entriesOf(LIKED_PLAYLIST_ID)) await removeEntry(entry.entryId);
  if (tracks.length) await addTracks(LIKED_PLAYLIST_ID, tracks, { exact: true });
}
