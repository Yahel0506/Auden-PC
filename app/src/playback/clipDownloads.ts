import { create } from 'zustand';
import { remoteBlocked, useNet } from '@/auden/offline/state';
import { desktop } from '@/desktop';
import { isSpotifySignedIn } from '@/extension/useSpotifyAuth';
import { queryClient } from '@/lib/queryClient';
import { downloadSpotifyCanvas } from './animatedArtDownload';
import { saveCoverForDownloaded, useDownloadSettings } from './download';
import { patchDownloadedMeta, useDownloads } from './downloadedStore';
import { trackLog } from './trackLog';

/** The two kinds of moving picture a song can have, chosen apart: Spotify's Canvas, and the animated cover. */
export type ClipKind = 'canvas' | 'cover';

interface ClipRecord {
  /** Asked for and not settled yet, with the times each one failed. */
  wanted: Record<ClipKind, Record<string, number>>;
  /** Looked for, and the song has none. */
  none: Record<ClipKind, string[]>;
}

const KEY = 'auden:clip-downloads';
/** How many times a clip is tried before the song goes without it. */
const MAX_FAILURES = 4;
/** Between one clip and the next: they are extras, and wait for nobody. */
const REST_MS = 400;

const empty = (): ClipRecord => ({ wanted: { canvas: {}, cover: {} }, none: { canvas: [], cover: [] } });

function load(): ClipRecord {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ClipRecord> | null;
    return { wanted: { ...empty().wanted, ...saved?.wanted }, none: { ...empty().none, ...saved?.none } };
  } catch {
    return empty();
  }
}

/**
 * Spotify Canvas and animated covers kept with the songs that are downloaded, so they play without a connection
 * (CanvasDownloads on the phone, AUD-70). A song that finishes downloading has its clip looked for when its switch is on;
 * the songs already there are asked about when it is turned on. One clip at a time, and it goes on where it was left.
 */
export const useClipDownloads = create<ClipRecord>()(() => load());

function update(change: (record: ClipRecord) => ClipRecord): void {
  useClipDownloads.setState(change);
  try {
    localStorage.setItem(KEY, JSON.stringify(useClipDownloads.getState()));
  } catch {
    // Storage full: what is asked for is only remembered until the app closes.
  }
}

const has = (id: string, kind: ClipKind): boolean => {
  const meta = useDownloads.getState().meta[id];
  return kind === 'canvas' ? !!meta?.hasCanvas : !!meta?.animatedArtExt;
};

/** The songs of [kind] still to come, and those that have theirs. */
export function clipCounts(kind: ClipKind, meta = useDownloads.getState().meta, record = useClipDownloads.getState()): { left: number; kept: number } {
  const songs = Object.values(meta);
  return {
    left: Object.keys(record.wanted[kind]).filter((id) => id in meta).length,
    kept: songs.filter((song) => (kind === 'canvas' ? song.hasCanvas : song.animatedArtExt)).length,
  };
}

/** The downloaded songs to ask about when [kind] is turned on: those without an answer for it. */
export function songsWithout(kind: ClipKind): string[] {
  const none = new Set(useClipDownloads.getState().none[kind]);
  return Object.keys(useDownloads.getState().downloaded).filter((id) => useDownloads.getState().meta[id] && !has(id, kind) && !none.has(id));
}

export function wantClips(kind: ClipKind, ids: string[]): void {
  update((r) => ({
    wanted: { ...r.wanted, [kind]: { ...r.wanted[kind], ...Object.fromEntries(ids.map((id) => [id, 0])) } },
    none: { ...r.none, [kind]: r.none[kind].filter((id) => !ids.includes(id)) },
  }));
  void drain();
}

/** [kind] was turned off: what has not come yet is not asked for any more. What is saved stays with its song. */
export function stopWantingClips(kind: ClipKind): void {
  update((r) => ({ ...r, wanted: { ...r.wanted, [kind]: {} } }));
}

function settle(kind: ClipKind, id: string, answer: 'kept' | 'none' | 'failed'): void {
  update((r) => {
    if (!(id in r.wanted[kind])) return r;
    const { [id]: failures = 0, ...others } = r.wanted[kind];
    const gaveUp = answer === 'none' || (answer === 'failed' && failures + 1 >= MAX_FAILURES);
    return {
      wanted: { ...r.wanted, [kind]: answer === 'failed' && !gaveUp ? { ...others, [id]: failures + 1 } : others },
      none: gaveUp ? { ...r.none, [kind]: [...r.none[kind], id] } : r.none,
    };
  });
}

async function next(passed: Set<string>): Promise<{ kind: ClipKind; id: string } | null> {
  for (const kind of ['canvas', 'cover'] as const) {
    const id = Object.keys(useClipDownloads.getState().wanted[kind]).find((song) => !passed.has(`${kind}:${song}`));
    // Spotify answers nothing without the listener's session: its clips stay asked for until there is one.
    if (id && (kind === 'cover' || (await isSpotifySignedIn()))) return { kind, id };
  }
  return null;
}

async function fetchClip(kind: ClipKind, id: string): Promise<void> {
  const { downloaded, meta } = useDownloads.getState();
  const [path, track] = [downloaded[id], meta[id]?.track];
  // Removed since it was asked for, or it came with another song of its album.
  if (!path || !track || has(id, kind)) return settle(kind, id, 'kept');
  const signal = new AbortController().signal;
  try {
    if (kind === 'cover') {
      const animatedArtExt = await saveCoverForDownloaded(track, path, signal);
      // Nobody answering because there is no way out is not the song having none.
      if (!animatedArtExt && remoteBlocked()) return;
      if (animatedArtExt) patchDownloadedMeta(id, { animatedArtExt });
      return settle(kind, id, animatedArtExt ? 'kept' : 'none');
    }
    const clip = await downloadSpotifyCanvas(track, signal);
    if (!clip) return settle(kind, id, 'none');
    if (!(await desktop!.downloads!.saveCanvas!(path, clip.ext, clip.bytes))) throw new Error('the app refused the clip');
    patchDownloadedMeta(id, { hasCanvas: true });
    void queryClient.invalidateQueries({ queryKey: ['spotify', 'data', 'canvas', id] });
    settle(kind, id, 'kept');
  } catch (error) {
    if (remoteBlocked()) return;
    trackLog.w(`download: ${kind} not saved: ${String(error)}`, id);
    settle(kind, id, 'failed');
  }
}

let draining: Promise<void> | null = null;

/** Fetches what is wanted, one clip at a time, each tried once a round. */
export function drain(): Promise<void> {
  draining ??= (async () => {
    const passed = new Set<string>();
    while (desktop?.downloads?.saveCanvas && !remoteBlocked()) {
      const one = await next(passed);
      if (!one) return;
      passed.add(`${one.kind}:${one.id}`);
      await fetchClip(one.kind, one.id);
      await new Promise((resolve) => setTimeout(resolve, REST_MS));
    }
  })().finally(() => {
    draining = null;
  });
  return draining;
}

const FIRST_LOOK_MS = 20_000;
const AGAIN_MS = 15 * 60_000;

/** Songs that finish downloading have their Canvas asked for, and what was left goes on. Mounted once in AppShell. */
export function startClipDownloads(): () => void {
  if (!desktop?.downloads?.saveCanvas) return () => {};
  let known = new Set(Object.keys(useDownloads.getState().downloaded));
  const stops = [
    useDownloads.subscribe((state, before) => {
      if (state.downloaded === before.downloaded) return;
      const ids = Object.keys(state.downloaded);
      const come = ids.filter((id) => !known.has(id) && state.meta[id] && !id.startsWith('disk:'));
      known = new Set(ids);
      const { downloadCanvas, downloadAnimatedArt } = useDownloadSettings.getState();
      // The cover is looked for along with the song itself (download.ts): here, only when it did not come with it.
      for (const [kind, on] of [['canvas', downloadCanvas], ['cover', downloadAnimatedArt]] as const) {
        const without = on ? come.filter((id) => !has(id, kind)) : [];
        if (without.length) wantClips(kind, without);
      }
    }),
    // Connecting Spotify, or the network coming back, is what some were waiting on.
    queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.query.queryKey[0] === 'spotify' && event.query.queryKey[1] === 'auth' && event.query.state.data?.signedIn && !draining) void drain();
    }),
    useNet.subscribe(() => void (remoteBlocked() || drain())),
  ];
  const timers = [setTimeout(() => void drain(), FIRST_LOOK_MS), setInterval(() => void drain(), AGAIN_MS)];
  return () => {
    stops.forEach((stop) => stop());
    timers.forEach(clearTimeout);
  };
}
