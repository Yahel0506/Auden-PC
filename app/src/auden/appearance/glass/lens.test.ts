import { describe, expect, it } from 'vitest';
import { buildLensMaps, decode, DISPERSION_TAPS, lensPoint, neutralBias, type LensSpec } from './lens';

const bar: LensSpec = { width: 300, height: 56, radius: 28, refractionHeight: 9.6, refractionAmount: 38.4, chromaticStrength: 1 };

describe('lens', () => {
  it('leaves the centre alone and bends only near the edge', () => {
    expect(lensPoint(bar, 150, 28)).toEqual({ dx: 0, dy: 0, intensity: 0 });
    expect(lensPoint(bar, 150, 20)).toEqual({ dx: 0, dy: 0, intensity: 0 });
    const top = lensPoint(bar, 150, 0.5);
    expect(top.dy).toBeGreaterThan(25); // reads from inside (below), nearly the full amount at the rim
    expect(Math.abs(top.dx)).toBeLessThan(1);
  });
  it('reads inward on every side', () => {
    expect(lensPoint(bar, 150, 55.5).dy).toBeLessThan(-25);
    expect(lensPoint(bar, 0.5, 28).dx).toBeGreaterThan(25);
    expect(lensPoint(bar, 299.5, 28).dx).toBeLessThan(-25);
  });
  it('has the bending fall off as circleMap does', () => {
    const at = (t: number) => lensPoint(bar, 150, t).dy;
    expect(at(2)).toBeCloseTo(38.4 * (1 - Math.sqrt(1 - (1 - 2 / 9.6) ** 2)), 1);
    expect(at(1)).toBeGreaterThan(at(2));
    expect(at(2)).toBeGreaterThan(at(5));
  });
  it('dispersion grows with x*y and flips by quadrant', () => {
    const corner = lensPoint(bar, 20, 4);
    const other = lensPoint(bar, 280, 4);
    expect(Math.sign(corner.intensity)).toBe(1);
    expect(Math.sign(other.intensity)).toBe(-1);
    expect(Math.abs(lensPoint(bar, 150, 0.5).intensity)).toBeLessThan(0.01);
  });
  it('weights of the seven taps sum to 1 per channel', () => {
    for (let c = 0; c < 4; c++) expect(DISPERSION_TAPS.reduce((s, t) => s + t.w[c]!, 0)).toBeCloseTo(1, 10);
  });
  it('encodes displacements the way feDisplacementMap decodes them', () => {
    const maps = buildLensMaps({ ...bar, width: 120, chromaticStrength: 0 });
    expect(maps).toHaveLength(1);
    const m = maps[0]!;
    const i = (0 * 120 + 60) * 4;
    const wanted = lensPoint({ ...bar, width: 120, chromaticStrength: 0 }, 60.5, 0.5).dy;
    expect(decode(m.data[i + 1]!, m.scale) - neutralBias(m.scale)).toBeCloseTo(wanted, 0);
    expect(m.data[(28 * 120 + 60) * 4]).toBe(128);
  });
  it('builds seven maps with dispersion', () => {
    expect(buildLensMaps({ ...bar, width: 80 })).toHaveLength(7);
  });
});
