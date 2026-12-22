import { describe, expect, it } from 'vitest';
import { blendRatioFor, gridSharedAfter } from './transition-scheduler';

describe('the outgoing song adapts, the incoming one does not', () => {
  it('closes half of a small gap', () => {
    expect(blendRatioFor(1.04)).toBeCloseTo(1.02, 9);
    expect(gridSharedAfter(1.04, blendRatioFor(1.04))).toBe(true);
  });
  it('never moves the outgoing song more than 6%, and leaves a wide gap to the filter mix', () => {
    expect(1 / blendRatioFor(1.25)).toBeCloseTo(0.94, 9);
    expect(gridSharedAfter(1.25, blendRatioFor(1.25))).toBe(false);
  });
});
