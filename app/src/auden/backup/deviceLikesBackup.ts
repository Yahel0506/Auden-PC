import type { Track } from '@/data/music/types';
import { notifyStores } from '../db/notify';
import type { TrackRow } from '../db/schema';
import { isPhoneArt } from '../stats/phoneArt';
import { parseDurationText } from '../library/identity';
import { replaceDeviceLiked } from '../library/deviceLikes';
import type { PrefValue } from './format';
import { forgetHeldOffline, holdOffline } from './passthrough';

/**
 * The phone's Liked list (OfflinePlaylists.kt: `playlists_json` is a JSON array of `{id, title, songs}`, Liked has
 * id "liked", newest first) and the PC's. A phone song is a stream (a video id, no `localUri`: playable here) or a
 * file (a `content://` uri: only the phone can play it). The files cannot be shown here but must come back, so the
 * whole raw store is held and only the "liked" list is rewritten on export.
 */
export const PHONE_PLAYLISTS_KEY = 'playlists_json';
export const PHONE_LIKED_ID = 'liked';

export type PhoneSong = Record<string, unknown>;
type PhonePlaylist = { id?: unknown; title?: unknown; songs?: unknown } & Record<string, unknown>;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** The phone's playlists, or null when the value is missing or is not what encode() writes. */
function readPlaylists(prefs: Record<string, PrefValue> | undefined): PhonePlaylist[] | null {
  const raw = prefs?.[PHONE_PLAYLISTS_KEY];
  if (!raw || raw.type !== 'string' || typeof raw.value !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw.value);
    return Array.isArray(parsed) ? parsed.filter(isObj) : null;
  } catch {
    return null;
  }
}

/** The songs of the phone's Liked list, in its order; null when there is nothing readable. */
export function phoneLiked(prefs: Record<string, PrefValue> | undefined): PhoneSong[] | null {
  const liked = readPlaylists(prefs)?.find((p) => p.id === PHONE_LIKED_ID);
  if (!liked || !Array.isArray(liked.songs)) return null;
  return liked.songs.filter(isObj);
}

const isFile = (s: PhoneSong): boolean => text(s.localUri) !== null;

/** A phone stream as a track the library understands; null for a file or a song with no video id. */
export function trackOfPhoneSong(s: PhoneSong): Track | null {
  if (isFile(s)) return null;
  const videoId = text(s.videoId);
  if (!videoId) return null;
  const artist = typeof s.artist === 'string' ? s.artist : '';
  const albumName = text(s.albumName);
  return {
    videoId,
    title: typeof s.title === 'string' ? s.title : '',
    artists: artist ? [{ name: artist, id: text(s.artistId) }] : [],
    album: albumName ? { name: albumName, id: text(s.albumId) } : null,
    durationSec: parseDurationText(text(s.durationText)),
    explicit: false,
    // A downloaded song's cover is a file of the phone: YouTube's own picture stands in for it.
    thumbnail: isPhoneArt(text(s.thumbnailUrl)) ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : text(s.thumbnailUrl),
    index: null,
    plays: null,
  };
}

/**
 * Holds [prefs] for the next export and makes the PC's Liked list the phone's streams, in the phone's order. Never
 * throws: the device playlists are a courtesy, not a reason to fail a restore. The store is held only when its likes
 * are really here: holding one that could not be read or applied would make the next export hand the phone a Liked
 * list without its songs. With nothing held the export leaves the field out, and the phone keeps its own.
 */
export async function applyOfflinePlaylists(prefs: Record<string, PrefValue>, capturedAt: string): Promise<void> {
  try {
    forgetHeldOffline();
    if (!readPlaylists(prefs)) return;
    const liked = phoneLiked(prefs) ?? [];
    const tracks = liked.map(trackOfPhoneSong).filter((t): t is Track => t !== null);
    await replaceDeviceLiked(tracks);
    holdOffline(prefs, capturedAt);
    notifyStores('playlist', 'playlist_entry', 'track');
  } catch {
    // The restore already committed.
  }
}

/** A library row as the phone's Song JSON (`toJson()`); null for a song with no video id, which cannot travel. A downloaded song travels as its stream. */
export function phoneSongOfRow(row: TrackRow): PhoneSong | null {
  if (!row.videoId) return null;
  const durationText = row.durationText ?? (row.durationMs ? `${Math.floor(row.durationMs / 60000)}:${String(Math.floor((row.durationMs % 60000) / 1000)).padStart(2, '0')}` : null);
  const song: PhoneSong = { videoId: row.videoId, title: row.title ?? '', artist: row.artist ?? '' };
  if (row.thumbnailUrl && !row.thumbnailUrl.startsWith('auden-art://') && !row.thumbnailUrl.startsWith('blob:')) song.thumbnailUrl = row.thumbnailUrl;
  if (durationText) song.durationText = durationText;
  if (row.artistId) song.artistId = row.artistId;
  if (row.albumId) song.albumId = row.albumId;
  if (row.album) song.albumName = row.album;
  return song;
}

/**
 * The held store with its "liked" list brought up to date with the PC's [pcLiked] (newest first): the PC decides which
 * streams are liked and in what order, the phone's files stay where they were, anything else in the store is untouched.
 */
export function mergeLiked(held: Record<string, PrefValue>, pcLiked: PhoneSong[]): Record<string, PrefValue> {
  const playlists = readPlaylists(held) ?? [];
  const at = playlists.findIndex((p) => p.id === PHONE_LIKED_ID);
  const before = at >= 0 && Array.isArray(playlists[at]!.songs) ? (playlists[at]!.songs as unknown[]).filter(isObj) : [];

  const songs: PhoneSong[] = [...pcLiked];
  before.forEach((song, index) => {
    if (isFile(song)) songs.splice(Math.min(index, songs.length), 0, song);
  });

  const liked: PhonePlaylist = { ...(at >= 0 ? playlists[at]! : { id: PHONE_LIKED_ID, title: 'Liked' }), songs };
  const next = at >= 0 ? playlists.map((p, i) => (i === at ? liked : p)) : [liked, ...playlists];
  return { ...held, [PHONE_PLAYLISTS_KEY]: { type: 'string', value: JSON.stringify(next) } };
}
