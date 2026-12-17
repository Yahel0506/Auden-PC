import { BridgeCallError } from '@bitchord/shared/bridge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/extension/bridge', () => ({ getBridge: () => ({ call }) }));

import { fetchSpotifyAlbums, fetchSpotifyArtists } from './api';

const album = (n: number) => ({ id: `al${n}`, name: `Album ${n}`, artist: 'Ana', imageUrl: null });
const artist = (n: number) => ({ id: `ar${n}`, name: `Artist ${n}`, imageUrl: null });

beforeEach(() => call.mockReset());
afterEach(() => vi.useRealTimers());

describe('fetchSpotifyAlbums', () => {
  it('reads every page, advancing by the raw count and stopping at the total', async () => {
    call
      .mockResolvedValueOnce({ items: [album(1), album(2)], total: 3, raw: 2 })
      .mockResolvedValueOnce({ items: [album(3)], total: 3, raw: 1 });
    const out = await fetchSpotifyAlbums();
    expect(out.map((a) => a.id)).toEqual(['al1', 'al2', 'al3']);
    expect(call).toHaveBeenNthCalledWith(1, 'spotify.albums', { offset: 0 }, expect.objectContaining({ timeoutMs: 30_000 }));
    expect(call).toHaveBeenNthCalledWith(2, 'spotify.albums', { offset: 2 }, expect.objectContaining({ timeoutMs: 30_000 }));
  });

  it('counts filtered-out entries through raw, so the offset still advances', async () => {
    call
      .mockResolvedValueOnce({ items: [], total: 4, raw: 2 })
      .mockResolvedValueOnce({ items: [album(9)], total: 4, raw: 2 });
    expect((await fetchSpotifyAlbums()).map((a) => a.id)).toEqual(['al9']);
    expect(call).toHaveBeenNthCalledWith(2, 'spotify.albums', { offset: 2 }, expect.anything());
  });

  it('retries a throttled page at the same offset, after the Retry-After', async () => {
    vi.useFakeTimers();
    call
      .mockResolvedValueOnce({ items: [album(1)], total: 2, raw: 1 })
      .mockRejectedValueOnce(new BridgeCallError('internal', 'Spotify libraryV3 failed (429)', { kind: 'rate_limited', retryAfterSec: 1 }))
      .mockResolvedValueOnce({ items: [album(2)], total: 2, raw: 1 });
    const pending = fetchSpotifyAlbums();
    await vi.advanceTimersByTimeAsync(1_000);
    expect((await pending).map((a) => a.id)).toEqual(['al1', 'al2']);
    expect(call.mock.calls.map((c) => c[1])).toEqual([{ offset: 0 }, { offset: 1 }, { offset: 1 }]);
  });

  it('does not retry a sign-out; it surfaces at once', async () => {
    call.mockRejectedValueOnce(new BridgeCallError('unauthenticated', 'Not signed in to Spotify in this browser'));
    await expect(fetchSpotifyAlbums()).rejects.toThrow('Not signed in');
    expect(call).toHaveBeenCalledTimes(1);
  });
});

describe('fetchSpotifyArtists', () => {
  it('reads the followed artists through spotify.artists', async () => {
    call.mockResolvedValueOnce({ items: [artist(1)], total: 1, raw: 1 });
    expect(await fetchSpotifyArtists()).toEqual([artist(1)]);
    expect(call).toHaveBeenCalledWith('spotify.artists', { offset: 0 }, expect.objectContaining({ timeoutMs: 30_000 }));
  });
});
