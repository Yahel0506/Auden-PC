import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useSpotifySignedIn } from '@/extension/useSpotifyAuth';
import { desktop } from '@/desktop';
import { useDownloads } from '@/playback/downloadedStore';
import { usePlayer } from '@/state/player';
import { fetchCanvas } from './api';

import { reducedMotionMedia } from '@/lib/reduceMotion';
/** Spotify settings kept by this page: whether to show Canvas at all. */
export const useSpotifySettings = create<{ canvas: boolean; setCanvas: (on: boolean) => void }>()(
  persist((set) => ({ canvas: true, setCanvas: (canvas) => set({ canvas }) }), { name: 'bitchord:spotify', version: 1 }),
);

const reducedMotion = reducedMotionMedia;
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      reducedMotion?.addEventListener('change', onChange);
      return () => reducedMotion?.removeEventListener('change', onChange);
    },
    () => reducedMotion?.matches ?? false,
  );
}

/** Save-Data, or a cellular link where the browser says so (Network Information API, Chromium only). */
export function metered(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } }).connection;
  return !!connection?.saveData || connection?.type === 'cellular';
}

/**
 * The playing track's Canvas (prompt §7.1): the one saved with the song, or
 * looked up when it can be shown: signed in to Spotify and not on a metered
 * connection. Only once per track, with the setting on and no reduced motion.
 */
export function useCanvas(): string | null {
  const signedIn = useSpotifySignedIn();
  const enabled = useSpotifySettings((s) => s.canvas);
  const still = useReducedMotion();
  const track = usePlayer((s) => s.nowPlaying);
  const id = track?.videoId ?? '';
  const savedWith = useDownloads((s) => (s.meta[id]?.hasCanvas ? (s.downloaded[id] ?? null) : null));
  const allowed = enabled && !still && (!!savedWith || (signedIn && !metered()));
  const query = useQuery({
    queryKey: ['spotify', 'data', 'canvas', id, savedWith ?? ''],
    queryFn: async () => (savedWith && (await desktop?.downloads?.findCanvas?.(savedWith))) || (signedIn ? fetchCanvas(track!) : null),
    enabled: allowed && !!track?.title,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    // A saved one needs nobody's answer.
    networkMode: savedWith ? 'always' : 'online',
  });
  return allowed && track ? (query.data ?? null) : null;
}
