import { describe, expect, it } from 'vitest';
import { springAt, springEasing } from './popup';

describe('popup springs', () => {
  it('a menu never passes its size; an alert hardly does', () => {
    const over = (d: number, k: number) => Math.max(...Array.from({ length: 500 }, (_, i) => springAt(i / 500, d, k)));
    expect(over(1, 600)).toBeLessThanOrEqual(1);
    expect(over(0.82, 1500)).toBeGreaterThan(1);
    expect(over(0.82, 1500)).toBeLessThan(1.02);
  });
  it('is an easing from 0 to 1 that has settled by its end', () => {
    const { easing, duration } = springEasing(1, 600);
    expect(easing).toMatch(/^linear\(0\.0000,/);
    expect(easing).toMatch(/,1\.0000\)$/);
    expect(springAt(duration / 1000, 1, 600)).toBeGreaterThan(0.998);
  });
});
