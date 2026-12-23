// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

// The engine is faked: this checks the volume the player gives each element for the loudness figure of its song.
const figures: Record<string, number | null> = { 'auden:local:1': 6, 'auden:local:2': -6, 'auden:local:3': null };
const elements: HTMLAudioElement[] = [];

vi.mock('@/playback/youtube/engine', () => ({
  YouTubeEngine: class {
    onFatal = () => {};
    onRecovered = () => {};
    onMergeSource = () => {};
    constructor(readonly audio: HTMLAudioElement) {
      elements.push(audio);
    }
    async load(videoId: string, options: { meta?: { track?: Track | null } | null } = {}) {
      return {
        videoId,
        title: options.meta ? 'Mine' : '',
        author: 'Me',
        durationSec: 180,
        thumbnails: [],
        client: 'Local Storage',
        format: 'FLAC',
        stream: { codec: 'FLAC', itag: null, bitrateKbps: null, sampleRateHz: null, channels: 2, mode: 'local' },
        loudnessDb: figures[videoId] ?? null,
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
import { useAudioDsp } from './audioDsp';

const song = (rowId: number): Track => ({
  videoId: `auden:local:${rowId}`,
  source: 'local',
  title: `Song ${rowId}`,
  artists: [{ id: null, name: 'Me' }],
  album: null,
  durationSec: 180,
  explicit: false,
  thumbnail: null,
  index: null,
  plays: null,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));
const play = async (rowId: number) => {
  usePlayer.getState().playTracks([song(rowId)], 0, { type: 'library', id: 'local', title: 'On this device' } as never);
  await flush();
};

beforeEach(() => {
  useAudioDsp.getState().set({ loudnessNormalization: true });
  usePlayer.getState().setVolume(0.5);
});

describe('volume normalisation in the player', () => {
  it('turns a loud song down, lifts a quiet one up to +3 dB, and leaves one without a figure alone', async () => {
    await play(1);
    expect(elements[0]!.volume).toBeCloseTo(0.5 * 10 ** -0.3, 3);
    await play(2);
    expect(elements[0]!.volume).toBeCloseTo(0.5 * 10 ** 0.15, 3);
    await play(3);
    expect(elements[0]!.volume).toBeCloseTo(0.5, 3);
  });

  it('follows the setting at once and never asks an element for more than full volume', async () => {
    await play(2);
    usePlayer.getState().setVolume(1);
    expect(elements[0]!.volume).toBe(1);
    await play(1);
    useAudioDsp.getState().set({ loudnessNormalization: false });
    expect(elements[0]!.volume).toBe(1);
    useAudioDsp.getState().set({ loudnessNormalization: true });
    expect(elements[0]!.volume).toBeCloseTo(10 ** -0.3, 3);
  });
});
