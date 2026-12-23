// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { shapeElement } from './observe';
import { CORNER_SMOOTHING, PILL_SMOOTHING, squirclePath, squircleRing, squircleStyle } from './squircle';

const numbers = (d: string) => d.match(/-?[\d.]+/g)!.map(Number);

describe('squirclePath', () => {
  it('starts each ramp (1 + smoothing) radii from the corner, as ContinuousCornerShape does', () => {
    const [x, y] = numbers(squirclePath(300, 200, 20, CORNER_SMOOTHING));
    expect(x).toBeCloseTo(20 * 1.607, 2);
    expect(y).toBe(0);
  });
  it('keeps the ends of a pill round: only the long edges have room for a ramp', () => {
    const d = squirclePath(200, 40, 20, PILL_SMOOTHING);
    expect(numbers(d)[0]).toBeCloseTo(36.4, 2);
    // One ramp per corner, on its long edge.
    expect(d.match(/C/g)).toHaveLength(4);
  });
  it('leaves a circle a circle', () => {
    expect(squirclePath(40, 40, 20, PILL_SMOOTHING)).not.toContain('C');
  });
  it('shares a short edge between its two corners', () => {
    // 60 wide, radius 20: 20 px of straight run, half for each ramp.
    expect(numbers(squirclePath(60, 200, 20, PILL_SMOOTHING))[0]).toBeCloseTo(30, 2);
  });
  it('holds the radius to half the box, and draws a ring as two outlines', () => {
    expect(squirclePath(40, 20, 500, 0)).toContain('A10 10');
    expect(squircleRing(100, 40, 20, PILL_SMOOTHING, 1).match(/Z/g)).toHaveLength(2);
  });
});

it('squircleStyle reaches further in than a round corner, and leaves circles alone', () => {
  expect(squircleStyle(8)).toMatchObject({ borderRadius: 'min(calc(8px * 1.607), 50%)' });
  expect(squircleStyle('50%')).toEqual({ borderRadius: '50%' });
  expect(squircleStyle(undefined)).toEqual({});
});

it('gives a pill its outline, and glass its layers', () => {
  const pill = document.createElement('div');
  pill.className = 'rounded-pill';
  shapeElement(pill, 100, 40);
  expect(pill.style.getPropertyValue('--sq')).toMatch(/^path\("M36\.4 0/);
  expect(pill.style.getPropertyValue('--glass-clip')).toBe('');
  const bar = document.createElement('div');
  bar.className = 'glass-bar rounded-pill';
  shapeElement(bar, 100, 40);
  expect(bar.style.getPropertyValue('--glass-line')).toMatch(/^path\(evenodd, "M/);
});
