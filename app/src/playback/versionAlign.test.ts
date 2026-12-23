import { describe, expect, it } from 'vitest';
import { crossCorrelate, energyEnvelope, HOP_MS, offsetFromEnvelopes } from './versionAlign';

/** A deterministic rhythm of bursts, as an envelope sampled every hop. */
function rhythm(frames: number, shift = 0): Float32Array {
  const env = new Float32Array(frames);
  let seed = 7;
  const bursts: [number, number][] = [];
  for (let at = 100; at < 4000; at += 40 + ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 90)) bursts.push([at, 5 + (seed % 20)]);
  for (const [at, len] of bursts) for (let i = 0; i < len; i++) if (at + i + shift >= 0 && at + i + shift < frames) env[at + i + shift] = 1 - i / len;
  return env;
}

describe('version alignment', () => {
  it('finds the shift between two envelopes of the same rhythm', () => {
    const a = rhythm(4400);
    const b = rhythm(4400, 250);
    expect(offsetFromEnvelopes(a, b)).toBe(250 * HOP_MS);
    expect(offsetFromEnvelopes(b, a)).toBe(-250 * HOP_MS);
  });

  it('refuses unrelated material (confidence below 0.40)', () => {
    const a = rhythm(4400);
    const noise = new Float32Array(4400);
    let s = 99;
    for (let i = 0; i < noise.length; i++) noise[i] = ((s = (s * 48271) % 2147483647) % 1000) / 1000;
    expect(crossCorrelate(a, noise).confidence).toBeLessThan(0.4);
    expect(offsetFromEnvelopes(a, noise)).toBeNull();
  });

  it('gives nothing for empty input', () => {
    expect(offsetFromEnvelopes(new Float32Array(), rhythm(4400))).toBeNull();
  });

  it('energyEnvelope is the RMS per 40 ms window every 10 ms', () => {
    const sr = 1000;
    const env = energyEnvelope(new Float32Array(sr).fill(0.5), sr);
    expect(env.length).toBe(Math.floor((1000 - 40) / 10));
    expect(env[0]).toBeCloseTo(0.5, 5);
  });
});
