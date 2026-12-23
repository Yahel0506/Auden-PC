import { describe, expect, it } from 'vitest';
import { loudnessGain } from './loudness';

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
