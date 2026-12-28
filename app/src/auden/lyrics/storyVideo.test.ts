import { describe, expect, it } from 'vitest';
import { shareTimeline, songMsAt, videoType } from './storyVideo';

describe('the story video', () => {
  it('lays the picked lines end to end and lights each in turn', () => {
    const t = shareTimeline([1000, 3000, 6000, 9000], new Set([2, 0]));
    expect(t).toEqual({ windows: [{ line: 0, fromMs: 0, toMs: 2000, atMs: 1000 }, { line: 2, fromMs: 2000, toMs: 5000, atMs: 6000 }], durationMs: 5000 });
    expect(shareTimeline([0, 0], new Set([0]))).toBeNull();
  });
  it('cuts the audio where the listener hears the line', () => {
    expect(shareTimeline([1000, 3000], new Set([0]), [], 250)!.windows[0]!.atMs).toBe(1250);
  });
  it('moves the words by the song\'s own clock, stretch by stretch', () => {
    const t = shareTimeline([1000, 3000, 6000, 9000], new Set([2, 0]), [], 250)!;
    expect(songMsAt(t, 500, 250)).toBe(1500);
    expect(songMsAt(t, 2500, 250)).toBe(6500);
    expect(songMsAt(t, 9_999, 250)).toBe(9000);
  });
  it('prefers MP4', () => {
    expect(videoType(() => true)).toBe('video/mp4;codecs=avc1');
    expect(videoType((t) => t.startsWith('video/webm'))).toBe('video/webm;codecs=vp9');
    expect(videoType(() => false)).toBeNull();
  });
});
