import { describe, expect, it } from 'vitest';
import type { Rgb } from './meshPalette';
import { FALLBACK_COLOURS, NO_PICTURE_GLOWS, accentFrom, fromHsl, glowsOf, meshColoursOf, swatchesOf, toHsl } from './artPalette';

const pixels = (...parts: [Rgb, number][]) => parts.flatMap(([c, n]) => Array.from({ length: n }, () => [...c, 255]).flat());
const hue = (c: Rgb) => toHsl(c)[0];

describe('the picture’s swatches', () => {
  it('counts each colour at five bits a channel', () => {
    expect(swatchesOf(pixels([[200, 16, 40], 30], [[16, 40, 200], 10]))).toEqual([
      { rgb: [16, 40, 200], population: 10 },
      { rgb: [200, 16, 40], population: 30 },
    ]);
  });
  it('leaves out near black, near white and skin reds, unless there is nothing else', () => {
    expect(swatchesOf(pixels([[0, 0, 0], 50], [[255, 255, 255], 50], [[208, 160, 128], 50]))).toEqual([]);
    expect(meshColoursOf(pixels([[0, 0, 0], 50]))[0]).toEqual([0, 0, 0]);
  });
  it('cuts many colours down to at most twenty-four and loses no pixel of them', () => {
    const many = Array.from({ length: 300 }, (_, i): [Rgb, number] => [fromHsl((i * 7) % 360, 0.9, 0.3 + (i % 5) * 0.08), 1 + (i % 3)]);
    const found = swatchesOf(pixels(...many), false);
    expect(found).toHaveLength(24);
    expect(found.reduce((n, s) => n + s.population, 0)).toBe(many.reduce((n, [, k]) => n + k, 0));
  });
});

describe('what is made of them', () => {
  it('keeps the four most common that differ, and fans out its own colour when there are fewer', () => {
    const four = meshColoursOf(pixels([[200, 16, 40], 40], [[200, 16, 48], 30], [[16, 40, 200], 20]));
    expect(four).toHaveLength(4);
    expect(four[0]).toEqual([200, 16, 40]);
    expect(four[1]).toEqual([16, 40, 200]);
  });
  it('lights the liquid with the liveliest colour and the one furthest from it', () => {
    const [a, b] = glowsOf([[90, 90, 96], [220, 30, 40], [200, 60, 30], [30, 60, 160]]);
    expect(hue(a)).toBeCloseTo(hue([220, 30, 40]), -1);
    expect(hue(b)).toBeCloseTo(hue([30, 60, 160]), -1);
    for (const c of [a, b]) expect(Math.max(...c)).toBeGreaterThanOrEqual(224);
  });
  it('keeps a grey picture silver', () => {
    const [a] = glowsOf([[120, 120, 124]]);
    expect(Math.max(...a) - Math.min(...a)).toBeLessThan(12);
  });
  it('has the phone’s stand-ins, and an accent that reads on the dark', () => {
    expect(glowsOf([])).toBe(NO_PICTURE_GLOWS);
    expect(toHsl(accentFrom(FALLBACK_COLOURS))[2]).toBeCloseTo(0.72, 1);
  });
});
