import { reasonOf, useNet, type OfflineReason } from './state';
import { useOfflineSettings } from './settings';

// What offline mode's two switches decide (AppSettings.offlineLyrics / offlineTopPicks and their readers on Android).

export interface OfflinePolicyInput {
  reason: OfflineReason;
  lyricsWhenOffline: boolean;
  topPicksOfflineOnly: boolean;
}

const offline = (reason: OfflineReason): boolean => reason !== 'ONLINE';

/**
 * Whether the lyrics providers may be asked by themselves for the song now playing. Offline, only what is on the
 * device (a saved variant, a download's sidecar) is lyrics, unless the mode was chosen by hand and the switch is on:
 * then they are looked up as usual. With no network (not chosen) nothing is asked, which spares the timeouts.
 */
export function mayLookUpLyrics({ reason, lyricsWhenOffline }: OfflinePolicyInput): boolean {
  return !offline(reason) || (lyricsWhenOffline && reason === 'MANUAL');
}

/** Whether Top Picks are made only of songs that play with no connection: offline mode, and the switch on. */
export function topPicksOfflineOnly({ reason, topPicksOfflineOnly: on }: OfflinePolicyInput): boolean {
  return offline(reason) && on;
}

/** The policy as of now, for code that is not a component. */
export function currentOfflinePolicy(): OfflinePolicyInput {
  const { lyricsWhenOffline, topPicksOfflineOnly: top } = useOfflineSettings.getState();
  return { reason: reasonOf(useNet.getState()), lyricsWhenOffline, topPicksOfflineOnly: top };
}
