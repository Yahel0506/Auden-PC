import { describe, expect, it } from 'vitest';
import type { TrackAnalysis } from '../analysis/types';
import { availableMixes, gestureOf, resolveMix } from './gestures';

const song = (bpm: number | null, over: Partial<TrackAnalysis> = {}): TrackAnalysis =>
  ({
    fileKey: `song-${bpm}`,
    durationSec: 200,
    bpm,
    beatIntervalSec: bpm ? 60 / bpm : null,
    firstDownbeatSec: bpm ? 0 : null,
    gridConfidence: bpm ? 0.8 : 0,
    ...over,
  }) as TrackAnalysis;

describe('the transition a pair gets', () => {
  it('leaves Automix deciding as it always did', () => {
    expect(resolveMix('AUTO', song(120), song(121), true)).toBe('LOOP');
    expect(resolveMix('AUTO', song(120), song(121), false)).toBe('BLEND');
    expect(resolveMix('AUTO', song(120), song(150), false)).toBe('FILTER');
    expect(resolveMix('AUTO', song(null), song(120), false)).toBe('CROSSFADE');
  });
  it('gives what was asked for, loop or not', () => {
    for (const c of ['BLEND', 'FILTER', 'BASS', 'ECHO', 'CROSSFADE', 'NONE'] as const) expect(resolveMix(c, song(120), song(121), true)).toBe(c);
  });
  it('answers one the pair can’t take as Automix would', () => {
    expect(resolveMix('BLEND', song(120), song(150), false)).toBe('FILTER');
    expect(resolveMix('ECHO', song(null), song(120), false)).toBe('CROSSFADE');
    expect(resolveMix('LOOP', song(120), song(121), false)).toBe('BLEND');
  });
  it('offers only what the pair can take', () => {
    expect(availableMixes(song(120), song(121), true)).toHaveLength(8);
    expect(availableMixes(song(120), song(150), false)).toEqual(['AUTO', 'FILTER', 'BASS', 'ECHO', 'CROSSFADE', 'NONE']);
    expect(availableMixes(song(null), song(150), false)).toEqual(['AUTO', 'CROSSFADE', 'NONE']);
    expect(availableMixes(null, null, false)).toEqual(['AUTO', 'CROSSFADE', 'NONE']);
  });
});

describe('the bass swap and the echo', () => {
  it('start with one song whole and end with the other', () => {
    for (const kind of ['BASS', 'ECHO'] as const) {
      const g = gestureOf(kind, 8);
      expect([g.outGain(0), g.inGain(0)]).toEqual([1, 0]);
      expect(g.outGain(1)).toBeCloseTo(0, 6);
      expect(g.inGain(1)).toBeCloseTo(1, 6);
      expect(g.outHighpass(0)).toBeCloseTo(20, 6);
      expect(g.inHighpass(1)).toBeCloseTo(20, 6);
    }
  });
  it('never leaves both low ends open in the bass swap', () => {
    const g = gestureOf('BASS', 8);
    for (let p = 0; p <= 1; p += 1 / 512) expect(Math.max(g.outHighpass(p), g.inHighpass(p))).toBeGreaterThan(60);
    expect(g.swapAt * 8).toBe(3);
  });
  it('kills the dry song a bar after the echo takes its last beat', () => {
    const g = gestureOf('ECHO', 8);
    expect(g.echoAt).toBe(0.5);
    expect(g.echoFrom).toBeCloseTo(0.5 - 1 / 32);
    expect(g.outGain(0.5)).toBe(1);
    expect(g.outGain(0.5 + 4 / 32)).toBeCloseTo(0, 6);
  });
});
