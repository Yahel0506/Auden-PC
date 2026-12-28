import { lyricsKeyFor } from '@/auden/lyrics/key';
import { lookupLyrics, type LookupOptions, type LyricsResult, type LyricsTrack } from './repository';
import { useLyricsSettings } from './settings';
import type { LyricsSourceId } from './sources';

/** The provider the listener marked as a song's favourite; null when it has none. */
export async function favoriteOf(videoId: string): Promise<LyricsSourceId | null> {
  const { favorites } = useLyricsSettings.getState();
  if (!Object.keys(favorites).length) return null;
  return favorites[await lyricsKeyFor(videoId)] ?? null;
}

/** A song's lyrics for a lookup nobody chose a provider for: its favourite's, or the best there are when it has none or it has nothing. */
export async function lookupForSong(track: LyricsTrack, options: LookupOptions = {}): Promise<LyricsResult | null> {
  const favorite = options.only ? null : await favoriteOf(track.videoId).catch(() => null);
  const found = favorite ? await lookupLyrics(track, { ...options, sequence: undefined, only: favorite }).catch(() => null) : null;
  return found ?? lookupLyrics(track, options);
}
