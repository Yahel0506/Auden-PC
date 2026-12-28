import { describe, expect, it } from 'vitest';
import type { Rgb } from '@/lib/meshPalette';
import { fastOutSlowIn } from '@/lib/easing';
import { MESH_TEX, meshOf, rotatedBelowSeam } from './coverMesh';

const SIDE = 120;
const picture = (colour: (x: number, y: number) => Rgb) => {
  const out = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) out.set([...colour(x, y), 255], (y * SIDE + x) * 4);
  return out;
};
const at = (pixels: Uint8ClampedArray, x: number, y: number) => [...pixels.slice((y * MESH_TEX + x) * 4, (y * MESH_TEX + x) * 4 + 3)];

describe('Continuation’s colours', () => {
  it('start at the cover’s bottom edge and run back up into it', () => {
    // Blue over red: the seam is red and the foot of the screen blue.
    const { image, soft, cover } = meshOf(picture((_, y) => (y < 60 ? [20, 40, 200] : [200, 40, 20])), SIDE, 4);
    const [top, foot] = [at(image, 32, 0), at(image, 32, MESH_TEX - 1)];
    expect(top[0]).toBeGreaterThan(top[2]! + 80);
    expect(foot[2]).toBeGreaterThan(foot[0]! + 80);
    // Behind the artwork the cover is the right way up.
    expect(at(cover, 32, 0)[2]).toBeGreaterThan(120);
    expect(at(cover, 32, MESH_TEX - 1)[0]).toBeGreaterThan(120);
    expect(soft).toHaveLength(image.length);
  });

  it('keep the row at the seam, and only carry the others sideways', () => {
    const cells = Array.from({ length: 36 }, (_, i): Rgb => [i, 0, 0]);
    for (const seed of [0, 1, 7, 10]) {
      const out = rotatedBelowSeam(cells, 6, seed);
      expect(out.slice(0, 6)).toEqual(cells.slice(0, 6));
      for (let row = 1; row < 6; row++) {
        const values = out.slice(row * 6, row * 6 + 6).map(([v]) => v);
        expect([...values].sort((a, b) => a - b)).toEqual(cells.slice(row * 6, row * 6 + 6).map(([v]) => v));
        // Neighbours stay neighbours, round the edge too.
        values.forEach((v, i) => expect([1, 5]).toContain(Math.abs(v - values[(i + 1) % 6]!)));
      }
    }
  });

  it('a black cover stays all but black', () => {
    const { image } = meshOf(picture(() => [0, 0, 0]), SIDE, 1);
    expect(Math.max(...at(image, 10, 10))).toBeLessThan(20);
  });
});

it('fastOutSlowIn goes from 0 to 1, quick first', () => {
  expect([fastOutSlowIn(0), fastOutSlowIn(1), fastOutSlowIn(2)]).toEqual([0, 1, 1]);
  expect(fastOutSlowIn(0.5)).toBeCloseTo(0.776, 2);
});
