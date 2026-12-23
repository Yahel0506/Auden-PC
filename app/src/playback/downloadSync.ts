import type { Track } from '@/data/music/types';
import { desktop } from '@/desktop';
import { addToDownloadedList, loadDownloadedLists, useDownloads, type DownloadedList } from '@/playback/downloadedStore';
import { downloadTrack, folderBridge, useDownloadSettings } from '@/playback/download';
import { trackLog } from '@/playback/trackLog';

/**
 * Keeps downloaded playlists up to date (the phone's PlaylistSync): a playlist that was downloaded whole and then
 * gains songs in the library downloads those too, while the setting is on.
 *
 * Only the library is looked at, never YouTube Music or Spotify. What is new is worked out fresh on every check and
 * nothing about it is stored until it has been dealt with, so a check that is lost halfway (the window closes, a
 * download fails) simply finds the rest again next time. Only ever ADDS: a song that leaves the playlist keeps its
 * file, and a song the listener deleted is still named by the record, so it does not come back.
 */
export const SYNC_PERIOD_MS = 12 * 60 * 60 * 1000;
const STORE_DEBOUNCE_MS = 2_000;

export interface SyncDeps {
  /** The songs the library holds for [list] now; null when it has no library playlist to follow. */
  tracksOf(list: DownloadedList): Promise<Track[] | null>;
  download(track: Track): Promise<boolean>;
  isOnline(): boolean;
  /** False while the download folder is on a disk that is not there. */
  folderAvailable(): Promise<boolean>;
  enabled(): boolean;
  concurrency(): number;
}

const downloadable = (t: Track): boolean =>
  Boolean(t.videoId) && !t.unavailable && (t.source === undefined || t.source === 'youtube');

/** One check. Returns how many songs were downloaded. */
export async function checkDownloadedLists(deps: SyncDeps): Promise<number> {
  if (!deps.enabled() || !deps.isOnline() || !(await deps.folderAvailable())) return 0;
  let added = 0;
  for (const list of Object.values(loadDownloadedLists())) {
    // As on the phone: a library playlist, or a YouTube Music one through its library copy. A Spotify list or an
    // album is left as it is.
    if (list.source !== 'playlist' && list.source !== 'youtube') continue;
    let tracks: Track[] | null;
    try {
      tracks = await deps.tracksOf(list);
    } catch {
      continue;
    }
    // No copy, or an empty read (the playlist is gone, or could not be read), never means "do something".
    if (!tracks?.length) continue;
    const known = new Set(list.trackIds);
    const seen = new Set<string>();
    const fresh = tracks.filter((t) => {
      if (known.has(t.videoId) || seen.has(t.videoId) || !downloadable(t)) return false;
      seen.add(t.videoId);
      return true;
    });
    let next = 0;
    const worker = async () => {
      while (next < fresh.length) {
        const track = fresh[next++]!;
        if (!deps.isOnline()) return;
        const have = track.videoId in useDownloads.getState().downloaded;
        const ok = have || (await deps.download(track));
        if (!ok) continue;
        if (!have) added++;
        addToDownloadedList(list.id, [track.videoId]);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(deps.concurrency(), fresh.length || 1)) }, worker));
  }
  return added;
}

let running = false;
let again = false;

/** Runs a check unless one is running (then one more follows it). */
export async function runDownloadSync(deps: SyncDeps = realDeps): Promise<number> {
  if (running) {
    again = true;
    return 0;
  }
  running = true;
  let total = 0;
  try {
    do {
      again = false;
      total += await checkDownloadedLists(deps);
    } while (again);
  } catch (error) {
    trackLog.w(`download sync: ${String(error)}`);
  } finally {
    running = false;
  }
  return total;
}

const realDeps: SyncDeps = {
  tracksOf: async (list) => {
    const store = await import('@/auden/playlists/store');
    if (list.source === 'playlist') return store.playlistTracks(list.id);
    const { youtubeSourceId } = await import('@/auden/playlists/cloudSaver');
    const copy = (await store.listPlaylists()).find((s) => s.playlist.sourceId === youtubeSourceId(list.id));
    return copy ? store.playlistTracks(copy.playlist.id) : null;
  },
  download: (track) => downloadTrack(track, { silent: true }),
  isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
  folderAvailable: async () => {
    const status = await folderBridge()?.folderStatus?.().catch(() => null);
    return !status || status.currentAvailable;
  },
  enabled: () => useDownloadSettings.getState().syncDownloadedLists,
  concurrency: () => useDownloadSettings.getState().concurrency,
};

/**
 * Checks now, then every 12 hours while the app is open, when the library's playlists change (a list gained songs)
 * and when the connection comes back. Returns the function that stops it.
 */
export function startDownloadListSync(deps: SyncDeps = realDeps): () => void {
  if (!desktop?.downloads) return () => {};
  let debounce: ReturnType<typeof setTimeout> | undefined;
  const run = () => void runDownloadSync(deps);
  const soon = () => {
    clearTimeout(debounce);
    debounce = setTimeout(run, STORE_DEBOUNCE_MS);
  };
  run();
  const interval = setInterval(run, SYNC_PERIOD_MS);
  window.addEventListener('online', soon);
  let unsubscribe = () => {};
  void import('@/auden/db/notify').then((m) => {
    unsubscribe = m.subscribeToStores((stores) => {
      if (stores.includes('playlist_entry') || stores.includes('playlist')) soon();
    });
  });
  return () => {
    clearInterval(interval);
    clearTimeout(debounce);
    window.removeEventListener('online', soon);
    unsubscribe();
  };
}
