// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const bridge = vi.hoisted(() => ({ saveCanvas: vi.fn(), canvas: vi.fn(), cover: vi.fn(), signedIn: true }));
vi.mock('@/extension/useSpotifyAuth', () => ({ isSpotifySignedIn: async () => bridge.signedIn }));
vi.mock('@/desktop', async (load) => ({ ...(await load<object>()), desktop: { downloads: { saveCanvas: bridge.saveCanvas } } }));
vi.mock('./animatedArtDownload', () => ({ downloadSpotifyCanvas: bridge.canvas }));
vi.mock('./download', async () => ({
  saveCoverForDownloaded: bridge.cover,
  useDownloadSettings: { getState: () => ({ downloadCanvas: true, downloadAnimatedArt: true }) },
}));

import { useNet } from '@/auden/offline/state';
import { clipCounts, drain, songsWithout, stopWantingClips, useClipDownloads, wantClips } from './clipDownloads';
import { useDownloads } from './downloadedStore';

const song = (videoId: string) => ({ track: { videoId, title: videoId, artists: [{ id: null, name: 'A' }], album: null, durationSec: 100 }, ext: 'm4a', sizeBytes: 1, downloadedAt: 1 });
const signIn = (signedIn: boolean) => {
  bridge.signedIn = signedIn;
};

beforeEach(() => {
  vi.useFakeTimers();
  bridge.saveCanvas.mockReset().mockResolvedValue('/music/thumbnails/a.canvas.mp4');
  bridge.canvas.mockReset().mockResolvedValue({ bytes: new Uint8Array([1]), ext: 'mp4' });
  bridge.cover.mockReset().mockResolvedValue('mp4');
  useNet.setState({ network: true, reachable: true, manual: false });
  signIn(true);
  useClipDownloads.setState({ wanted: { canvas: {}, cover: {} }, none: { canvas: [], cover: [] } });
  useDownloads.setState({ downloaded: { a: '/music/songs/a.m4a', b: '/music/songs/b.m4a' }, meta: { a: song('a'), b: song('b') } } as never);
});

const round = async () => {
  const done = drain();
  await vi.runAllTimersAsync();
  await done;
};

describe('clips kept with downloaded songs', () => {
  it('saves each song its Canvas, once', async () => {
    expect(songsWithout('canvas')).toEqual(['a', 'b']);
    wantClips('canvas', songsWithout('canvas'));
    await round();
    expect(bridge.saveCanvas.mock.calls.map((call) => call[0])).toEqual(['/music/songs/a.m4a', '/music/songs/b.m4a']);
    expect(clipCounts('canvas')).toEqual({ left: 0, kept: 2 });
    expect(songsWithout('canvas')).toEqual([]);
  });

  it('does not ask again for a song that has none', async () => {
    bridge.canvas.mockResolvedValue(null);
    wantClips('canvas', ['a']);
    await round();
    expect(songsWithout('canvas')).toEqual(['b']);
    expect(clipCounts('canvas')).toEqual({ left: 0, kept: 0 });
  });

  it('waits for Spotify and for the network, and gives up on a clip that keeps failing', async () => {
    signIn(false);
    wantClips('canvas', ['a']);
    await round();
    expect(bridge.canvas).not.toHaveBeenCalled();
    signIn(true);
    useNet.setState({ network: false });
    await round();
    expect(clipCounts('canvas').left).toBe(1);
    useNet.setState({ network: true });
    bridge.canvas.mockRejectedValue(new Error('HTTP 500'));
    for (let i = 0; i < 4; i++) await round();
    expect(clipCounts('canvas').left).toBe(0);
    expect(bridge.canvas).toHaveBeenCalledTimes(4);
  });

  it('keeps the two kinds apart, and forgets what was asked for when one is turned off', async () => {
    signIn(false);
    wantClips('canvas', ['a']);
    wantClips('cover', ['a']);
    await round();
    expect(useDownloads.getState().meta.a).toMatchObject({ animatedArtExt: 'mp4' });
    expect(useDownloads.getState().meta.a!.hasCanvas).toBeUndefined();
    stopWantingClips('canvas');
    expect(clipCounts('canvas')).toEqual({ left: 0, kept: 0 });
    expect(clipCounts('cover')).toEqual({ left: 0, kept: 1 });
  });
});
