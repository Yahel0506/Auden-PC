// The song's own audio for the story video, read apart from the player so what is playing is never touched.

import type { Track } from '@/data/music/types';

/** The whole file: this computer's copy first (library or downloads), else fetched as a download would be. Null if neither. */
export async function loadSongAudio(track: Track, signal: AbortSignal): Promise<ArrayBuffer | null> {
  try {
    const { resolveFile } = await import('@/auden/library/localResolver');
    const file = await resolveFile(track).catch(() => null);
    if (file) return await file.arrayBuffer();
    const { fetchTrackAudio } = await import('@/playback/automix/fetchAudio');
    const { bytes } = await fetchTrackAudio(track.videoId, signal);
    return bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).slice().buffer;
  } catch {
    return null;
  }
}
