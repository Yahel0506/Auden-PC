// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { FlexSpring, rubber, RUBBER_LIMIT } from './flexSpring';
import { lensStretch, LiquidLens } from './liquidLens';

const lens = (small = true) => {
  const it = new LiquidLens(small, 1, () => {});
  it.moveTo(20, { width: 37, height: 24 }, 0.3, 1);
  return it;
};
const pass = (it: LiquidLens, seconds: number) => {
  let moving = true;
  for (let t = 0; t < seconds; t += 1 / 120) moving = it.advance(1 / 120);
  return moving;
};

describe('LiquidLens', () => {
  it('swells into a drop while held, and comes home to a plain fill', () => {
    const it = lens();
    it.lift();
    pass(it, 1);
    expect(it.pose().lift).toBeCloseTo(1, 2);
    expect(it.pose().width).toBeCloseTo(58, 0);
    expect(it.pose().height).toBeCloseTo(38.3, 0);
    it.drop();
    expect(pass(it, 3)).toBe(false);
    expect(it.pose()).toEqual({ x: 20, width: 37, height: 24, lift: 0 });
    it.stop();
  });

  it('a click is up long enough to be seen', () => {
    const it = lens();
    it.lift();
    it.drop();
    pass(it, 0.2);
    expect(it.pose().lift).toBeGreaterThan(0.8);
    it.stop();
  });

  it('is the same whatever the frames', () => {
    const [a, b] = [new FlexSpring(0), new FlexSpring(0)];
    for (let i = 0; i < 60; i++) a.advance(1 / 120, 1, 0.3, 0.7);
    b.advance(0.5, 1, 0.3, 0.7);
    expect(a.value).toBeCloseTo(b.value, 6);
  });
});

it('lengthens as it gathers speed and shortens as it loses it', () => {
  const size = { width: 58, height: 38 };
  expect(lensStretch(0, size)).toEqual([1, 1]);
  expect(lensStretch(2000, size)[0]).toBeGreaterThan(1.05);
  expect(lensStretch(-2000, size)[0]).toBeLessThan(0.95);
});

it('gives less and less past an end', () => {
  expect(rubber(0)).toBe(0);
  expect(rubber(1000)).toBeLessThan(RUBBER_LIMIT);
  expect(rubber(-10)).toBeCloseTo(-rubber(10), 6);
});
