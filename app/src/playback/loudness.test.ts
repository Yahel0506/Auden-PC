import { describe, expect, it } from 'vitest';
import { loudnessGain, loudnessOf } from './loudness';

describe('loudnessGain', () => {
  it('is exactly 1 when off, unknown or not a number', () => {
    expect(loudnessGain(-8, false)).toBe(1);
    expect(loudnessGain(null, true)).toBe(1);
    expect(loudnessGain(undefined, true)).toBe(1);
    expect(loudnessGain(Number.NaN, true)).toBe(1);
  });
  it('takes a loud track down by its figure and a quiet one up', () => {
    expect(loudnessGain(6, true)).toBeCloseTo(10 ** (-6 / 20), 5);
    expect(loudnessGain(-2, true)).toBeCloseTo(10 ** (2 / 20), 5);
  });
  it('is bounded to -15 dB and +3 dB, as the phone', () => {
    expect(loudnessGain(40, true)).toBeCloseTo(10 ** (-15 / 20), 5);
    expect(loudnessGain(-40, true)).toBeCloseTo(10 ** (3 / 20), 5);
  });
});

describe('loudnessOf', () => {
  const audio = (bitrate: number, loudness_db?: number) => ({ has_audio: true, has_video: false, bitrate, loudness_db });
  it("reads the best audio format's own figure when the song has none", () => {
    const info = { streaming_data: { adaptive_formats: [audio(48, 3.7), audio(128, 3.73), { has_audio: true, has_video: true, bitrate: 900, loudness_db: 9 }] }, player_config: { audio_config: {} } };
    expect(loudnessOf(info)).toBe(3.73);
  });
  it("falls back to the song's figure, and to none", () => {
    expect(loudnessOf({ streaming_data: { adaptive_formats: [audio(128)] }, player_config: { audio_config: { loudness_db: -2 } } })).toBe(-2);
    expect(loudnessOf({})).toBeNull();
  });
});
