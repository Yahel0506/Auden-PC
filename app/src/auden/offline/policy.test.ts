import { describe, expect, it } from 'vitest';
import { mayLookUpLyrics, topPicksOfflineOnly } from './policy';

const base = { lyricsWhenOffline: true, topPicksOfflineOnly: false } as const;

describe('lyrics offline', () => {
  it('are looked up as usual while online, whatever the switch says', () => {
    expect(mayLookUpLyrics({ ...base, reason: 'ONLINE', lyricsWhenOffline: false })).toBe(true);
  });
  it('are asked for only when offline mode was chosen by hand and the switch is on', () => {
    expect(mayLookUpLyrics({ ...base, reason: 'MANUAL' })).toBe(true);
    expect(mayLookUpLyrics({ ...base, reason: 'MANUAL', lyricsWhenOffline: false })).toBe(false);
  });
  it('are not asked for when the network is simply down', () => {
    expect(mayLookUpLyrics({ ...base, reason: 'NO_NETWORK' })).toBe(false);
    expect(mayLookUpLyrics({ ...base, reason: 'UNREACHABLE' })).toBe(false);
  });
});

describe('Top Picks offline', () => {
  it('are limited to what plays offline only offline and with the switch on', () => {
    expect(topPicksOfflineOnly({ ...base, reason: 'ONLINE', topPicksOfflineOnly: true })).toBe(false);
    expect(topPicksOfflineOnly({ ...base, reason: 'MANUAL', topPicksOfflineOnly: true })).toBe(true);
    expect(topPicksOfflineOnly({ ...base, reason: 'NO_NETWORK', topPicksOfflineOnly: true })).toBe(true);
    expect(topPicksOfflineOnly({ ...base, reason: 'MANUAL' })).toBe(false);
  });
});
