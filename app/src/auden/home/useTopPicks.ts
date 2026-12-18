import { useQuery } from '@tanstack/react-query';
import type { Track } from '@/data/music/types';
import { useSignedIn, useYouTubeReady } from '@/data/music/queries';
import { useOnline } from '@/lib/useOnline';
import { hasOfflineCopy } from '../offline/kept';
import { openAudenDb } from '../db/schema';
import type { TrackRow } from '../db/schema';
import { listPlaylists, playlistTracks, trackFromRow } from '../playlists/store';
import { hasLink, useLinkVersion } from '../library/linkIndex';
import { useLocalArt } from '../library/ui/data';
import { primaryArtist } from '../stats/credit';
import { listeningMonths } from '../stats/listening';
import { mergeHistory, playableNow, trackOfHistoryEntry } from './data';
import {
  buildTopPicks,
  dayKey,
  readStoredPicks,
  writeStoredPicks,
  type HeardSong,
  type TopPick,
  type TopPickFetchers,
  type TopPickSource,
} from './topPicks';

const hasFile = (track: Track): boolean => hasLink(track) || hasOfflineCopy(track.videoId);

/** The YouTube Music calls the lists need, made through the app's own API module (loaded only when a list asks). */
async function youTubeFetchers(): Promise<TopPickFetchers> {
  const api = await import('@/data/music/api');
  return {
    radio: async (videoId) => (await api.fetchRadio(videoId)).candidates.map((c) => c.track),
    artistSongs: async (artistId) => {
      const page = await api.fetchArtist(artistId);
      return { name: page.name, songs: page.topSongs };
    },
  };
}

/** The first page of the listener's liked songs; null when it could not be read. */
async function likedSongs(): Promise<Track[] | null> {
  try {
    const api = await import('@/data/music/api');
    return (await api.fetchLibrary('songs')).data.tracks;
  } catch {
    return null;
  }
}

/** What the lists are made of, from this device: the history that can play now, the files and playlists, the file tags. */
async function loadSource(art: ReadonlyMap<string, string>, online: boolean, likes: Track[] | null): Promise<TopPickSource> {
  const db = await openAudenDb();
  const [months, rows, playlists] = await Promise.all([listeningMonths(), db.getAll('track'), listPlaylists()]);
  const rowById = new Map(rows.filter((r): r is TrackRow & { id: number } => r.id != null).map((r) => [r.id, r] as const));

  const heard: HeardSong[] = [];
  for (const entry of mergeHistory(months)) {
    const track = trackOfHistoryEntry(entry, rowById, art);
    if (track && playableNow(track, online, hasFile)) heard.push({ entry, track });
  }

  const kept: Track[] = [];
  const tags = new Map<string, string[]>();
  for (const row of rows) {
    if (row.genre && row.artist) {
      const key = (primaryArtist(row.artist) ?? '').toLowerCase();
      if (key) tags.set(key, [...(tags.get(key) ?? []), row.genre]);
    }
    if (!row.localUri) continue;
    const track = trackFromRow(row, art);
    if (track && playableNow(track, online, hasFile)) kept.push(track);
  }
  for (const summary of playlists) {
    if (summary.count === 0) continue;
    kept.push(...(await playlistTracks(summary.playlist.id, art)).filter((t) => playableNow(t, online, hasFile)));
  }
  return { heard, kept, likes, tags };
}

/**
 * The day's lists (Top Picks). Kept on this device for the day once they are complete, so Home does not make them again;
 * built again when a list that needs YouTube Music could not be made (offline, no extension), until it can.
 */
export function useTopPicks(): { picks: TopPick[]; loading: boolean } {
  const { ready } = useYouTubeReady();
  const signedIn = useSignedIn();
  const online = useOnline();
  const art = useLocalArt();
  const linkVersion = useLinkVersion((s) => s.v);
  const day = dayKey(Date.now());

  const query = useQuery({
    queryKey: ['auden', 'top-picks', day, ready, signedIn, online, art.size, linkVersion],
    queryFn: async (): Promise<TopPick[]> => {
      const stored = readStoredPicks(day);
      if (stored) return stored;
      const now = Date.now();
      const likes = ready && signedIn ? await likedSongs() : [];
      const source = await loadSource(art, online, likes);
      const fetchers = ready && online ? await youTubeFetchers() : null;
      const { picks, complete } = await buildTopPicks(source, now, fetchers);
      if (complete && picks.length > 0) writeStoredPicks(day, picks);
      return picks;
    },
    staleTime: 60_000,
  });
  return { picks: query.data ?? [], loading: query.isPending };
}
