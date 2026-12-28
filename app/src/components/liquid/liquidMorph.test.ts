import { describe, expect, it } from 'vitest';
import { distanceTo, dropOutline, joined } from './dropOutline';
import { flexTarget } from './glassFlex';
import { LiquidMorph, type MorphKind } from './liquidMorph';

const panel = { x: 100, y: 100, width: 240, height: 320 };
const button = { x: 300, y: 100, width: 32, height: 32 };
const run = (morph: LiquidMorph, seconds = 5) => {
  let t = 0;
  while (t < seconds && morph.advance(1 / 60)) t += 1 / 60;
  return t;
};

describe('LiquidMorph', () => {
  for (const kind of ['bubble', 'glyph', 'card'] as MorphKind[]) {
    it(`goes from a ${kind} to its panel and back`, () => {
      const morph = new LiquidMorph();
      morph.place({ panel, button, corner: 33, kind, anchor: 0 });
      morph.open();
      const start = morph.drops().panel;
      expect(start.x + start.width / 2).toBeCloseTo(316, 0);
      expect(morph.share()).toBe(0);
      expect(run(morph)).toBeLessThan(2);
      const end = morph.drops();
      expect(end.panel.width).toBeCloseTo(240, 0);
      expect(end.panel.y).toBeCloseTo(100, 0);
      expect(end.panelRadius).toBeCloseTo(33, 0);
      expect(morph.share()).toBeCloseTo(1, 2);
      let landed = 0;
      morph.close(() => true, () => landed++);
      expect(run(morph)).toBeLessThan(2);
      expect(landed).toBeGreaterThan(0);
      expect(morph.presence()).toBe(0);
    });
  }

  it('is cut short and goes on from where it was', () => {
    const morph = new LiquidMorph();
    morph.place({ panel, button, corner: 33, kind: 'bubble', anchor: 0 });
    morph.open();
    for (let i = 0; i < 9; i++) morph.advance(1 / 60);
    const before = morph.drops().panel;
    morph.close();
    morph.advance(1 / 600);
    expect(Math.abs(morph.drops().panel.width - before.width)).toBeLessThan(12);
  });

  it('goes at once where its button is gone', () => {
    const morph = new LiquidMorph();
    morph.place({ panel, button, corner: 33, kind: 'glyph', anchor: 0 });
    morph.settle();
    morph.close(() => false);
    expect(run(morph)).toBeLessThan(0.6);
  });
});

describe('dropOutline', () => {
  it('is one shape while the drops are near, and only the panel once the button is swallowed', () => {
    const near = dropOutline({ panel: { x: 0, y: 0, width: 100, height: 100 }, panelRadius: 30, button: { x: 104, y: 30, width: 32, height: 32 }, buttonRadius: 16, blend: 32 });
    expect(near.match(/M/g)).toHaveLength(1);
    const far = dropOutline({ panel: { x: 0, y: 0, width: 100, height: 100 }, panelRadius: 30, button: { x: 300, y: 30, width: 32, height: 32 }, buttonRadius: 16, blend: 32 });
    expect(far.match(/M/g)).toHaveLength(2);
    const swallowed = dropOutline({ panel, panelRadius: 33, button: { x: 200, y: 200, width: 8, height: 8 }, buttonRadius: 4, blend: 32 });
    expect(swallowed).toContain('a33 33');
  });
  it('joins as the phone does', () => {
    expect(joined(3, 9, 0)).toBe(3);
    expect(joined(5, 5, 32)).toBe(-3);
    expect(distanceTo({ x: 0, y: 0, width: 10, height: 10 }, 0, 15, 5)).toBe(5);
  });
});

describe('glass that gives', () => {
  it('stretches a menu along the drag without taking it anywhere', () => {
    const to = flexTarget(240, 320, [0, 500], [0, 200], 'menu');
    expect(to.scaleY).toBeGreaterThan(1);
    expect(to.scaleX).toBeLessThan(1);
    expect(to.shiftY).toBeLessThan(30);
    expect(flexTarget(240, 320, [0, 90000], [0, 200], 'menu').scaleY).toBeLessThan(1.17);
  });
});
