import { describe, expect, it } from 'vitest';
import { FLAT_CURVE, LAYOUT, manualCurve, presetMatching, PRESETS, SLOTS, toneCurve } from './curve';

describe('equaliser curve (the phone\'s)', () => {
  it('has ten slots: seven manual bands, then the tone pad\'s three', () => {
    expect(LAYOUT).toHaveLength(SLOTS);
    expect(LAYOUT[0]).toEqual({ kind: 'lowShelf', hz: 60 });
    expect(LAYOUT[6]).toEqual({ kind: 'highShelf', hz: 14_000 });
    expect(LAYOUT[8]).toEqual({ kind: 'bell', hz: 1_000 });
  });

  it('flat has no gain and no preamp', () => {
    expect(FLAT_CURVE.preampDb).toBeCloseTo(0, 6);
    expect(manualCurve(PRESETS.FLAT).gainsDb.every((g) => g === 0)).toBe(true);
  });

  it('a boost takes half its peak off as preamp', () => {
    const bass = manualCurve(PRESETS.BASS_BOOST);
    expect(bass.preampDb).toBeLessThan(-2);
    expect(bass.gainsDb[0]).toBe(6);
  });

  it('clamps a manual band to 12 dB', () => {
    expect(manualCurve([30, -30, 0, 0, 0, 0, 0]).gainsDb.slice(0, 2)).toEqual([12, -12]);
  });

  it('tone: x tilts the lows against the highs, y lifts the middle, focus narrows the Q', () => {
    const wide = toneCurve(5, 0, false);
    expect(wide.gainsDb[7]).toBeCloseTo(-6);
    expect(wide.gainsDb[9]).toBeCloseTo(6);
    expect(wide.qs[8]).toBe(0.7);
    expect(toneCurve(0, 5, true).qs[8]).toBe(2.2);
    expect(toneCurve(0, 5, true).gainsDb[8]).toBeCloseTo(6);
  });

  it('names the preset the bands are, within 0.05 dB, else custom', () => {
    expect(presetMatching(PRESETS.ROCK)).toBe('ROCK');
    expect(presetMatching([...PRESETS.ROCK].map((v, i) => (i === 0 ? v + 0.04 : v)))).toBe('ROCK');
    expect(presetMatching([1, 0, 0, 0, 0, 0, 0])).toBe('CUSTOM');
  });
});
