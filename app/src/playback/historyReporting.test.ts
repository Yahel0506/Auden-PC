// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';

const pings: string[] = [];
const ended = new Set<() => void>();
const audio: { currentTime: number; ended?: boolean } = { currentTime: 0, ended: false };
let restoredPlayback = false;
let mirrored = false;
const player = create<{ nowPlaying: { videoId: string } | null; status: string }>()(() => ({ nowPlaying: null, status: 'idle' }));

vi.mock('@/state/player', () => ({
  usePlayer: player,
  getAudio: () => audio,
  isMirrored: () => mirrored,
  isRestoredPlayback: () => restoredPlayback,
  onTrackEnded: (listener: () => void) => {
    ended.add(listener);
    return () => ended.delete(listener);
  },
}));
vi.mock('@/extension/bridge', () => ({
  getBridge: () => ({
    call: async (_: string, { url }: { url: string }) => {
      pings.push(url);
      return { status: 204 };
    },
  }),
}));
vi.mock('@/extension/useExtension', () => ({ extensionQueryKey: ['extension'] }));
vi.mock('@/extension/useYtAuth', () => ({ ensureYtAuth: async () => ({ signedIn: true }) }));
vi.mock('@/lib/queryClient', () => ({
  queryClient: { getQueryData: () => ({ info: { capabilities: ['yt.stats'] } }), invalidateQueries: async () => {} },
}));
vi.mock('youtubei.js/web', () => ({ Constants: { CLIENTS: { YTMUSIC: { VERSION: '1.0' } } } }));
vi.mock('./youtube/innertube', () => ({
  getSignedInnertube: async () => ({
    session: { player: { signature_timestamp: 1 }, context: { client: { hl: 'en', gl: 'US', visitorData: 'v' } } },
    actions: {
      execute: async () => ({
        data: {
          playbackTracking: {
            videostatsPlaybackUrl: { baseUrl: 'https://s.youtube.com/api/stats/playback' },
            videostatsWatchtimeUrl: { baseUrl: 'https://s.youtube.com/api/stats/watchtime' },
          },
        },
      }),
    },
  }),
}));

const { useNet } = await import('@/auden/offline/state');
const { keptListens, startHistoryReporting } = await import('./historyReporting');
const playbacks = () => pings.filter((u) => u.includes('/playback')).length;

describe('history reporting', () => {
  let stop: (() => void) | null = null;
  afterEach(() => {
    vi.useRealTimers();
    stop?.();
    stop = null;
    pings.length = 0;
    audio.currentTime = 0;
    audio.ended = false;
    restoredPlayback = false;
    mirrored = false;
    player.setState({ nowPlaying: null, status: 'idle' });
  });

  it('closes a play that ran to its end, so a repeat-one loop is a new play', async () => {
    stop = startHistoryReporting();
    player.setState({ nowPlaying: { videoId: 'abcdefghijk' }, status: 'playing' });
    await vi.waitFor(() => expect(playbacks()).toBe(1));

    audio.currentTime = 212;
    ended.forEach((listener) => listener());
    await vi.waitFor(() => expect(pings.some((u) => u.includes('/watchtime') && u.includes('final=1') && u.includes('et=212'))).toBe(true));

    // Repeat one: the same video starts over.
    audio.currentTime = 0;
    player.setState({ status: 'buffering' });
    player.setState({ status: 'playing' });
    await vi.waitFor(() => expect(playbacks()).toBe(2));
  });

  it('does not register a duplicate play when the audio element already ended while advancing', async () => {
    vi.useFakeTimers();
    try {
      stop = startHistoryReporting();
      player.setState({ nowPlaying: { videoId: 'abcdefghijk' }, status: 'playing' });
      await vi.advanceTimersByTimeAsync(100);
      expect(playbacks()).toBe(1);

      audio.currentTime = 212;
      audio.ended = true;
      ended.forEach((listener) => listener());
      await vi.advanceTimersByTimeAsync(11_000);

      expect(playbacks()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not re-register a restored track when resumed from saved playback or sync', async () => {
    restoredPlayback = true;
    stop = startHistoryReporting();
    player.setState({ nowPlaying: { videoId: 'abcdefghijk' }, status: 'playing' });
    await Promise.resolve();
    await Promise.resolve();
    expect(playbacks()).toBe(0);
  });

  it('does not register a mirrored play, including when mirroring starts during auth', async () => {
    stop = startHistoryReporting();
    player.setState({ nowPlaying: { videoId: 'abcdefghijk' }, status: 'playing' });
    mirrored = true;
    await Promise.resolve();
    await Promise.resolve();
    expect(playbacks()).toBe(0);
  });

  it('closes a registered play when mirroring starts', async () => {
    vi.useFakeTimers();
    stop = startHistoryReporting();
    player.setState({ nowPlaying: { videoId: 'abcdefghijk' }, status: 'playing' });
    await vi.advanceTimersByTimeAsync(100);
    expect(playbacks()).toBe(1);

    audio.currentTime = 42;
    // The reporter closes using its last sampled position, rather than reading
    // an audio position that may already belong to the mirrored device.
    await vi.advanceTimersByTimeAsync(5_000);
    mirrored = true;
    player.setState({ status: 'buffering' });
    await vi.advanceTimersByTimeAsync(100);
    expect(pings.some((u) => u.includes('/watchtime') && u.includes('final=1') && u.includes('et=42'))).toBe(true);
  });

  it('keeps what is heard with no connection and tells it with the next one', async () => {
    vi.useFakeTimers();
    useNet.setState({ network: false });
    stop = startHistoryReporting();
    player.setState({ nowPlaying: { videoId: 'abcdefghijk' }, status: 'playing' });
    audio.currentTime = 95;
    await vi.advanceTimersByTimeAsync(5_000);
    player.setState({ nowPlaying: { videoId: 'skippedsong' } });
    await Promise.resolve();
    audio.currentTime = 8;
    await vi.advanceTimersByTimeAsync(5_000);
    player.setState({ nowPlaying: null, status: 'idle' });
    expect(keptListens()).toEqual([{ videoId: 'abcdefghijk', seconds: 95 }]);
    expect(pings).toHaveLength(0);

    useNet.setState({ network: true });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(playbacks()).toBe(1);
    expect(pings.some((u) => u.includes('/watchtime') && u.includes('final=1') && u.includes('et=95'))).toBe(true);
    expect(keptListens()).toEqual([]);
  });
});
