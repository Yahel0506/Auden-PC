// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

// The engine is faked: this checks what the player asks of it for a library file, not how the file plays
// (that is playback/localPlayback.test.ts). The YouTube resolver must never be reached for one.
const loads: Array<{ videoId: string; meta: { track?: Track | null } | null }> = [];
const resolvePlayer = vi.fn();

vi.mock('@/playback/youtube/resolver', () => ({ resolvePlayer: (...args: unknown[]) => resolvePlayer(...args) }));

vi.mock('@/playback/youtube/engine', () => ({
  YouTubeEngine: class {
    onFatal = () => {};
    onRecovered = () => {};
    onMergeSource = () => {};
    constructor(readonly audio: HTMLAudioElement) {}
    async load(videoId: string, options: { meta?: { track?: Track | null } | null } = {}) {
      loads.push({ videoId, meta: options.meta ?? null });
      return {
        videoId,
        title: options.meta ? 'Mine' : '',
        author: 'Me',
        durationSec: 180,
        thumbnails: [],
        client: 'Local Storage',
        format: 'FLAC',
        stream: { codec: 'FLAC', itag: null, bitrateKbps: null, sampleRateHz: null, channels: 2, mode: 'local' },
        loudnessDb: null,
      };
    }
    async stop() {}
    async loadAddonStream() {
      throw new Error('no addon stream for a library file');
    }
    isPaused() {
      return false;
    }
    isLoading() {
      return false;
    }
    isExclusiveActive() {
      return false;
    }
    durationSec() {
      return 180;
    }
    currentTimeSec() {
      return 0;
    }
    promotePrefetched() {}
    playControl() {}
    pauseControl() {}
    seekControl() {}
    clearExclusiveSession() {}
    syncExclusiveSnapshot() {}
    async upgradeNow() {}
    async revertToOriginal() {}
  },
}));

import { usePlayer } from './player';
import { localTrackId } from '@/playback/source';

const libraryTrack = (rowId: number): Track => ({
  videoId: localTrackId(rowId),
  source: 'local',
  title: 'Mine',
  artists: [{ id: null, name: 'Me' }],
  album: null,
  durationSec: 180,
  explicit: false,
  thumbnail: null,
  index: null,
  plays: null,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  loads.length = 0;
  resolvePlayer.mockReset();
});

describe('the player with a library file', () => {
  it('starts a library track through the engine with its track, with no YouTube extension and no YouTube lookup', async () => {
    const track = libraryTrack(3);
    usePlayer.getState().playTracks([track], 0, { type: 'library', id: 'local', title: 'On this device' } as never);
    await flush();

    const state = usePlayer.getState();
    expect(state.error).toBeNull();
    expect(state.status).not.toBe('error');
    expect(loads.map((l) => l.videoId)).toContain('auden:local:3');
    const loaded = loads.find((l) => l.videoId === 'auden:local:3');
    expect(loaded?.meta?.track).toMatchObject({ videoId: 'auden:local:3', source: 'local' });
    expect(resolvePlayer).not.toHaveBeenCalled();
  });
});
