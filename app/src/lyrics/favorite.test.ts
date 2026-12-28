// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const lookupLyrics = vi.fn();
vi.mock('./repository', () => ({ lookupLyrics: (...a: unknown[]) => lookupLyrics(...a) }));
vi.mock('@/auden/lyrics/key', () => ({ lyricsKeyFor: async (id: string) => id }));

import { lookupForSong } from './favorite';
import { useLyricsSettings } from './settings';

const track = { videoId: 'v', title: 'T', artist: 'A', durationMs: 1, album: null };

describe('a song’s favourite provider', () => {
  beforeEach(() => {
    lookupLyrics.mockReset();
    useLyricsSettings.setState({ favorites: { v: 'kugou' } });
  });
  it('is the one asked, alone, when it has the lyrics', async () => {
    lookupLyrics.mockResolvedValueOnce({ source: 'kugou' });
    expect(await lookupForSong(track, { ignoreLocal: true })).toEqual({ source: 'kugou' });
    expect(lookupLyrics.mock.calls).toEqual([[track, { ignoreLocal: true, sequence: undefined, only: 'kugou' }]]);
  });
  it('gives way to the usual lookup when it has nothing', async () => {
    lookupLyrics.mockResolvedValueOnce(null).mockResolvedValueOnce({ source: 'lrclib' });
    expect(await lookupForSong(track)).toEqual({ source: 'lrclib' });
    expect(lookupLyrics.mock.calls[1]).toEqual([track, {}]);
  });
  it('does not get in the way of a provider picked by hand, nor of other songs', async () => {
    lookupLyrics.mockResolvedValue({ source: 'genius' });
    await lookupForSong(track, { only: 'genius' });
    await lookupForSong({ ...track, videoId: 'other' });
    expect(lookupLyrics.mock.calls).toEqual([[track, { only: 'genius' }], [{ ...track, videoId: 'other' }, {}]]);
  });
});
