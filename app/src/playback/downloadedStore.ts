import { create } from 'zustand';
import type { Track } from '@/data/music/types';
import { desktop } from '@/desktop';

const DOWNLOADED_KEY = 'bitchord:downloaded-tracks';
const DOWNLOADED_META_KEY = 'bitchord:downloaded-meta';

export interface DownloadedTrackMeta {
  track: Track;
  ext: string;
  sizeBytes: number;
  downloadedAt: number;
  lyricsExt?: 'ttml' | 'lrc' | null;
  animatedArtExt?: string | null;
  /** The song's Spotify Canvas is saved with it. */
  hasCanvas?: boolean;
}

export interface CollectionDownload {
  albumId: string;
  title: string;
  total: number;
  completed: number;
  failed: number;
  trackIds: string[];
}

export interface ResolvedLocalDownload {
  videoId: string;
  path: string;
  url: string;
  ext: string;
  meta: DownloadedTrackMeta | null;
}

/** Tracks being saved, completed paths, rich metadata, failure reasons, and active album batches. */
export interface DownloadsState {
  active: Record<string, number>;
  activeMeta: Record<string, Track>;
  downloaded: Record<string, string>;
  meta: Record<string, DownloadedTrackMeta>;
  failed: Record<string, string>;
  collections: Record<string, CollectionDownload>;
}

function loadDownloaded(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(DOWNLOADED_KEY) ?? '{}') as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function persistDownloaded(downloaded: Record<string, string>): void {
  try {
    localStorage.setItem(DOWNLOADED_KEY, JSON.stringify(downloaded));
  } catch {
    // Storage full or unavailable.
  }
}

function loadDownloadedMeta(): Record<string, DownloadedTrackMeta> {
  try {
    const parsed = JSON.parse(localStorage.getItem(DOWNLOADED_META_KEY) ?? '{}') as Record<string, unknown>;
    const out: Record<string, DownloadedTrackMeta> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === 'object' && 'track' in v) {
        out[k] = v as DownloadedTrackMeta;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function persistDownloadedMeta(meta: Record<string, DownloadedTrackMeta>): void {
  try {
    localStorage.setItem(DOWNLOADED_META_KEY, JSON.stringify(meta));
  } catch {
    // Storage full or unavailable.
  }
}

export const useDownloads = create<DownloadsState>()(() => ({
  active: {},
  activeMeta: {},
  downloaded: loadDownloaded(),
  meta: loadDownloadedMeta(),
  failed: {},
  collections: {},
}));

export function setDownloadedEntry(videoId: string, path: string | null, entryMeta?: DownloadedTrackMeta): void {
  useDownloads.setState((s) => {
    const downloaded = { ...s.downloaded };
    const meta = { ...s.meta };
    if (path === null) {
      delete downloaded[videoId];
      delete meta[videoId];
    } else {
      downloaded[videoId] = path;
      if (entryMeta) meta[videoId] = entryMeta;
    }
    persistDownloaded(downloaded);
    persistDownloadedMeta(meta);
    return { downloaded, meta };
  });
}

/** Adds to what is known of a song that is saved; nothing for one that has been removed since. */
export function patchDownloadedMeta(videoId: string, patch: Partial<DownloadedTrackMeta>): void {
  useDownloads.setState((s) => {
    const known = s.meta[videoId];
    if (!known) return s;
    const meta = { ...s.meta, [videoId]: { ...known, ...patch } };
    persistDownloadedMeta(meta);
    return { meta };
  });
}

/**
 * Custom scheme URL served by the desktop main process from a managed songs folder. It carries the full path (the
 * main process checks it lies inside a managed folder): two albums can both hold "01 - Intro.flac". An old record
 * that holds only a bare file name still resolves by name.
 */
export function localDownloadUrlForPath(savedPath: string): string {
  return `bitchord-local://track/${encodeURIComponent(savedPath)}`;
}

/** Fast synchronous check for whether [videoId] has a local downloaded copy on desktop. */
export function hasLocalDownload(videoId: string): boolean {
  return Boolean(desktop?.downloads && videoId in useDownloads.getState().downloaded);
}

/**
 * Resolves a verified local downloaded file URL for offline/local-first playback.
 * Clears stale entries if the user removed the file outside the app.
 */
export async function resolveLocalDownload(videoId: string): Promise<ResolvedLocalDownload | null> {
  if (!desktop?.downloads) return null;
  const savedPath = useDownloads.getState().downloaded[videoId];
  if (!savedPath) return null;
  if (desktop.downloads.exists) {
    const stillThere = await desktop.downloads.exists(savedPath).catch(() => true);
    if (!stillThere) {
      setDownloadedEntry(videoId, null);
      return null;
    }
  }
  const meta = useDownloads.getState().meta[videoId] ?? null;
  const extFromPath = savedPath.split('.').pop()?.toLowerCase() ?? 'm4a';
  return {
    videoId,
    path: savedPath,
    url: localDownloadUrlForPath(savedPath),
    ext: meta?.ext || extFromPath,
    meta,
  };
}

const DOWNLOADED_LISTS_KEY = 'bitchord:downloaded-lists';

/** A list whose every song finished downloading: what "Keep downloaded lists in sync" follows. */
export interface DownloadedList {
  id: string;
  title: string;
  /**
   * A playlist of the library, or a YouTube Music one (both followed by the sync, the YouTube one through its library
   * copy as on the phone); a Spotify list or an album (kept for the record, never followed).
   */
  source: 'playlist' | 'youtube' | 'spotify' | 'album';
  /** The songs of the list that were dealt with: downloaded, or already downloaded. Only ever grows. */
  trackIds: string[];
  completedAt: number;
}

export function loadDownloadedLists(): Record<string, DownloadedList> {
  try {
    const parsed = JSON.parse(localStorage.getItem(DOWNLOADED_LISTS_KEY) ?? '{}') as Record<string, unknown>;
    const out: Record<string, DownloadedList> = {};
    for (const [id, value] of Object.entries(parsed)) {
      const v = value as Partial<DownloadedList> | null;
      if (v && typeof v === 'object' && Array.isArray(v.trackIds) && typeof v.title === 'string') {
        out[id] = {
          id,
          title: v.title,
          source: v.source === 'youtube' || v.source === 'spotify' || v.source === 'album' ? v.source : 'playlist',
          trackIds: v.trackIds.filter((t): t is string => typeof t === 'string'),
          completedAt: typeof v.completedAt === 'number' ? v.completedAt : 0,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveDownloadedLists(lists: Record<string, DownloadedList>): void {
  try {
    localStorage.setItem(DOWNLOADED_LISTS_KEY, JSON.stringify(lists));
  } catch {
    // Storage full or unavailable.
  }
}

/** Remembers that [list] finished downloading whole. */
export function recordDownloadedList(list: DownloadedList): void {
  saveDownloadedLists({ ...loadDownloadedLists(), [list.id]: list });
}

/** Adds songs to a record; it never removes any, so a song that leaves the list is not forgotten and not re-fetched. */
export function addToDownloadedList(id: string, trackIds: string[]): void {
  const lists = loadDownloadedLists();
  const list = lists[id];
  if (!list) return;
  saveDownloadedLists({ ...lists, [id]: { ...list, trackIds: Array.from(new Set([...list.trackIds, ...trackIds])) } });
}
