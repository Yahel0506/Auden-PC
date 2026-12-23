import { describe, expect, it } from 'vitest';
import { SPRING_OMEGA, clamp01, countAt, easeOutCubic, frameDue, lookOf, lookValues, stepSprings, swayAngle, windowOf } from './yearMath';

const close = (a: number, b: number, eps = 1e-3) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe('curves', () => {
  it('clamps and windows time into 0..1', () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(windowOf(500, 0, 1000)).toBe(0.5);
    expect(windowOf(-10, 0, 1000)).toBe(0);
    expect(windowOf(10, 0, 0)).toBe(1);
  });

  it('eases out and counts up to the target, whole numbers', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(countAt(1000, 0, 0, 2000)).toBe(0);
    expect(countAt(1000, 2000, 0, 2000)).toBe(1000);
    expect(Number.isInteger(countAt(1000, 333, 0, 2000))).toBe(true);
    expect(countAt(1000, 1000, 0, 2000)).toBeGreaterThan(800);
  });
});

describe('the liquid spring', () => {
  it('settles on its target without overshooting by much, and never runs away on a slow frame', () => {
    const values = [0];
    const velocities = [0];
    stepSprings(values, velocities, [1], 1 / 30);
    expect(values[0]).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) stepSprings(values, velocities, [1], 1 / 30);
    close(values[0]!, 1, 1e-2);
    // A two-second stall is clamped to one tenth of a second of motion: a huge dt cannot fling the spring.
    const stalled = [0];
    const stalledV = [0];
    stepSprings(stalled, stalledV, [1], 2);
    const stepped = [0];
    const steppedV = [0];
    stepSprings(stepped, steppedV, [1], 0.1);
    close(stalled[0]!, stepped[0]!, 1e-9);
  });

  it('is critically damped: no overshoot over a full settle', () => {
    const values = [0];
    const velocities = [0];
    let peak = 0;
    for (let i = 0; i < 240; i++) {
      stepSprings(values, velocities, [1], 1 / 60);
      peak = Math.max(peak, values[0]!);
    }
    expect(peak).toBeLessThan(1.02);
    expect(SPRING_OMEGA).toBeGreaterThan(0);
  });
});

const LIGHTS = [[255, 0, 51], [0, 102, 255]] as const satisfies readonly [readonly number[], readonly number[]];

describe('the look of a card', () => {
  it('gives every card its own irregular fold phase and pour level, the same for the same index', () => {
    const first = lookOf(LIGHTS, 2);
    const again = lookOf(LIGHTS, 2);
    expect(first).toEqual(again);
    expect(lookOf(LIGHTS, 3).phase).not.toBe(first.phase);
    expect(first.level).toBeGreaterThanOrEqual(0.33);
    expect(first.level).toBeLessThanOrEqual(0.33 + 4 * 0.025);
  });

  it('is lit by the picture’s two colours, and the spring moves eight numbers', () => {
    const look = lookOf(LIGHTS, 5);
    expect(look.a).toEqual([1, 0, 0.2]);
    expect(look.b).toEqual([0, 0.4, 1]);
    expect(lookValues(look)).toHaveLength(8);
  });
});

describe('the frame gate and the sway', () => {
  it('draws at 30 frames a second with one millisecond of slack for jitter', () => {
    expect(frameDue(1000 + 33, 1000, 30)).toBe(true);
    expect(frameDue(1000 + 34, 1000, 30)).toBe(true);
    expect(frameDue(1000 + 20, 1000, 30)).toBe(false);
  });

  it('loops the sway a full turn every loop, with no seam', () => {
    expect(swayAngle(0)).toBe(0);
    close(swayAngle(6_000), 0, 1e-9);
    close(swayAngle(3_000), Math.PI, 1e-9);
    close(swayAngle(60_000), swayAngle(0), 1e-9);
  });
});
