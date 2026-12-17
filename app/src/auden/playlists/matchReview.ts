import type { SpotifyTrack } from '@bitchord/shared/bridge';
import { create } from 'zustand';
import { spotifyMatches } from '../db/dao';
import type { PlaylistRow } from '../db/schema';
import { clearManualMatch, forgetMissingMatch, MatchStatus, resolveSpotifyTrack } from '@/data/spotify/matches';
import { cloudDeps } from './cloudDeps';
import { isSpotifySource, type SaveOutcome } from './cloudSaver';
import { dropSpotifyEntries, replaceSpotifyMatch } from './manualMatch';
import { entriesOf, type PlaylistEntry } from './store';

/**
 * Review the YouTube Music match of every song in a saved Spotify copy: which one plays, whether the listener picked
 * it, and what to do about the ones not found. The dialog is in ui/MatchReviewDialog.tsx, mounted once in the shell.
 */

/** Which playlist's matches are being reviewed (null: none). Opened from the playlist's menu. */
interface MatchReviewState {
  playlistId: string | null;
  open: (playlistId: string) => void;
  hide: () => void;
}

export const useMatchReview = create<MatchReviewState>()((set) => ({
  playlistId: null,
  open: (playlistId) => set({ playlistId }),
  hide: () => set({ playlistId: null }),
}));

/** Whether a playlist is a saved Spotify copy, so its matches can be reviewed (its menu gets "Review matches"). */
export function canReviewMatches(playlist: Pick<PlaylistRow, 'sourceId'> | null | undefined): boolean {
  return !!playlist?.sourceId && isSpotifySource(playlist.sourceId);
}

export type ReviewStatus = 'matched' | 'fixed' | 'missing';

export interface ReviewRow {
  spotifyId: string;
  title: string;
  artist: string;
  /** The Spotify playlist still lists the song (false: only the saved copy has it). */
  listed: boolean;
  /** The YouTube Music song the copy plays for it, when the copy has one. */
  ytTitle: string | null;
  ytArtist: string | null;
  status: ReviewStatus;
  /** The Spotify track as it was read; Undo and retry need it. Null when the list could not be read. */
  spotify: SpotifyTrack | null;
}

type EntryRef = { entry: Pick<PlaylistEntry, 'fromSpotifyId'>; row: { title: string; artist: string } | null };

/**
 * The rows of the review, in the Spotify playlist's order, then the copy's songs the list no longer shows. Status:
 * fixed when the listener picked the match, matched when the copy holds a song for it, missing otherwise.
 */
export function reviewRows(
  items: readonly SpotifyTrack[],
  entries: readonly EntryRef[],
  matches: ReadonlyMap<string, { status: string }>,
): ReviewRow[] {
  const copyOf = new Map<string, EntryRef>();
  for (const e of entries) {
    const id = e.entry.fromSpotifyId;
    if (id && !copyOf.has(id)) copyOf.set(id, e);
  }
  const listed = new Map(items.map((item) => [item.id, item] as const));
  const ids = [...new Set([...listed.keys(), ...copyOf.keys()])];
  return ids.map((spotifyId) => {
    const item = listed.get(spotifyId) ?? null;
    const copy = copyOf.get(spotifyId);
    const status: ReviewStatus = matches.get(spotifyId)?.status === MatchStatus.MANUAL ? 'fixed' : copy ? 'matched' : 'missing';
    return {
      spotifyId,
      title: item?.title ?? copy?.row?.title ?? '',
      artist: item?.artist ?? copy?.row?.artist ?? '',
      listed: item !== null,
      ytTitle: copy?.row?.title ?? null,
      ytArtist: copy?.row?.artist ?? null,
      status,
      spotify: item,
    };
  });
}

/** The Spotify playlist as it is listed now, or null when it cannot be read (offline, the extension is off). */
export async function readSpotifyList(playlistId: string): Promise<SpotifyTrack[] | null> {
  try {
    return (await cloudDeps.spotify.tracks(playlistId)).items;
  } catch {
    return null;
  }
}

/** The rows, from the database only (the list is read once, by readSpotifyList). */
export async function readReviewRows(playlistId: string, items: readonly SpotifyTrack[] | null): Promise<ReviewRow[]> {
  const entries = await entriesOf(playlistId);
  const ids = new Set<string>([...(items ?? []).map((i) => i.id), ...entries.flatMap((e) => (e.entry.fromSpotifyId ? [e.entry.fromSpotifyId] : []))]);
  const matches = new Map<string, { status: string }>();
  await Promise.all(
    [...ids].map(async (id) => {
      const row = await spotifyMatches.get(id);
      if (row) matches.set(id, row);
    }),
  );
  return reviewRows(items ?? [], entries, matches);
}

/** A callback that brings the saved copy up to date with its Spotify playlist (the sync: adds and drops entries). */
export type Resave = () => Promise<SaveOutcome>;
const succeeded = (outcome: SaveOutcome): boolean => !('failed' in outcome);

/**
 * Undo the listener's pick for a song: the pick is forgotten, the automatic match is looked up again, the copy takes
 * it (or drops the song when none is found), and the copy is brought up to date. False when there was no pick to
 * undo, the lookup failed, or the sync failed.
 */
export async function undoPick(row: ReviewRow, resave: Resave): Promise<boolean> {
  if (!row.spotify) return false;
  if (!(await clearManualMatch(row.spotifyId))) return false;
  const result = await resolveSpotifyTrack(row.spotify);
  if (result.status === 'error') return false;
  if (result.status === 'found') await replaceSpotifyMatch(row.spotifyId, result.track);
  else await dropSpotifyEntries(row.spotifyId);
  return succeeded(await resave());
}

/**
 * "Retry not found": each song not found is looked for again now (its remembered "not found" is forgotten), and the
 * copy is brought up to date with what turns up. False when the sync failed.
 */
export async function retryMissing(rows: readonly ReviewRow[], resave: Resave): Promise<boolean> {
  for (const row of rows) if (row.status === 'missing' && row.spotify) await forgetMissingMatch(row.spotifyId);
  return succeeded(await resave());
}
