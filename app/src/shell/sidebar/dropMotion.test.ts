import { describe, expect, it } from 'vitest';
import { DropMotion, MAX_DEFORMATION, SquashModel, rimOf, springStep } from './dropMotion';

function run(m: DropMotion, seconds: number, onFrame?: (t: number) => void): number {
  let now = 0;
  const dt = 1 / 120;
  for (let t = 0; t < seconds; t += dt) {
    now += dt;
    m.tick(dt, now);
    onFrame?.(now);
    if (m.isFlat) return now;
  }
  return now;
}

describe('springStep', () => {
  it('settles on the target without overshoot at the travel damping', () => {
    let x = 0;
    let v = 0;
    let max = 0;
    for (let i = 0; i < 240; i++) {
      [x, v] = springStep(x, v, 1, 1 / 120, 280, 31.4);
      max = Math.max(max, x);
    }
    expect(x).toBeCloseTo(1, 3);
    expect(max).toBeLessThan(1.001);
  });
});

describe('DropMotion', () => {
  it('travels to a row, lifted along the way, and ends flat at rest', () => {
    const m = new DropMotion(0);
    m.stepPx = 38;
    m.animateTo(3);
    let peakMaterial = 0;
    const end = run(m, 3, () => (peakMaterial = Math.max(peakMaterial, m.material)));
    expect(m.position).toBe(3);
    expect(m.isFlat).toBe(true);
    expect(peakMaterial).toBeGreaterThan(0.9);
    expect(m.material).toBe(0);
    expect(m.deviation).toBe(0);
    expect(end).toBeLessThan(1.6);
  });

  it('holds the lift until 92 % of the way and then releases it', () => {
    const m = new DropMotion(0);
    m.stepPx = 38;
    m.animateTo(4);
    let liftedAtHalf = -1;
    run(m, 3, () => {
      if (liftedAtHalf < 0 && m.position > 3.2) liftedAtHalf = m.material;
    });
    expect(liftedAtHalf).toBeGreaterThan(0.95);
  });

  it('a new target mid-travel keeps position and velocity', () => {
    const m = new DropMotion(0);
    m.stepPx = 38;
    m.animateTo(5);
    let now = 0;
    for (let i = 0; i < 20; i++) m.tick(1 / 120, (now += 1 / 120));
    const p = m.position;
    m.animateTo(1);
    expect(m.position).toBe(p);
    m.tick(1 / 120, (now += 1 / 120));
    // Still moving up first (velocity kept), not jumping back.
    expect(m.position).toBeGreaterThan(p - 0.01);
    run(m, 4);
    expect(m.position).toBe(1);
  });

  it('shift moves position and target together, with no jump', () => {
    const m = new DropMotion(2);
    m.stepPx = 38;
    m.animateTo(6);
    m.tick(1 / 120, 1 / 120);
    const before = m.position;
    m.shift(1);
    expect(m.position).toBeCloseTo(before + 1, 9);
    run(m, 4);
    expect(m.position).toBe(7);
  });

  it('squash stays within 17 % and keeps one sense for the trip', () => {
    const m = new DropMotion(0);
    m.stepPx = 38;
    m.animateTo(8);
    const signs = new Set<number>();
    run(m, 4, () => {
      expect(Math.abs(m.deviation)).toBeLessThanOrEqual(MAX_DEFORMATION + 1e-9);
      if (Math.abs(m.deviation) > 0.01) signs.add(Math.sign(m.deviation));
    });
    expect(signs.size).toBe(1);
  });

  it('reduced motion snaps with no lift', () => {
    const m = new DropMotion(0);
    m.reduceMotion = true;
    m.animateTo(4);
    expect(m.position).toBe(4);
    expect(m.isFlat).toBe(true);
    expect(m.material).toBe(0);
  });

  it('liveSize stretches along the travel axis (height) and narrows across it', () => {
    const m = new DropMotion(0);
    m.deviation = 0.1;
    const s = m.liveSize({ w: 100, h: 36 }, { w: 115, h: 51 });
    expect(s.h).toBeCloseTo(39.6);
    expect(s.w).toBeCloseTo(90);
  });
});

describe('SquashModel and rim', () => {
  it('is zero at constant speed', () => {
    const q = new SquashModel();
    q.start();
    let v = 0;
    for (let i = 0; i < 60; i++) v = q.track(i * 4, i / 120, 1 / 120);
    expect(Math.abs(v)).toBeLessThan(1e-6);
  });
  it('rim is gone at 45 % presence and full at 1', () => {
    expect(rimOf(0.45)).toBe(0);
    expect(rimOf(1)).toBe(1);
    expect(rimOf(0)).toBe(0);
  });
});
