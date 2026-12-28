import { describe, expect, it } from 'vitest';
import { contrastOn, mix, READABLE_CONTRAST, veilNeeded, type Ink, type Rgb } from './readable';
import { readableTint } from './artworkColor';

const black: Ink = { color: [0, 0, 0], alpha: 0.76 };
const white: Ink = { color: [255, 255, 255], alpha: 0.84 };

describe('the veil over a cover', () => {
  it('is none over a cover that is read as it is', () => {
    expect(veilNeeded([240, 240, 240], [255, 255, 255], black)).toBe(0);
    expect(veilNeeded([16, 16, 16], [31, 31, 31], white)).toBe(0);
  });

  it('leaves the text readable on the worst covers, and something of them', () => {
    const covers: Rgb[] = [[0, 0, 0], [255, 255, 255], [255, 0, 0], [255, 224, 0], [0, 32, 160], [128, 128, 128]];
    for (const [page, ink] of [[[255, 255, 255], black], [[31, 31, 31], white]] as [Rgb, Ink][]) {
      for (const cover of covers) {
        const veil = veilNeeded(cover, page, ink);
        expect(contrastOn(mix(cover, page, veil), ink)).toBeGreaterThanOrEqual(READABLE_CONTRAST);
        expect(veil).toBeLessThan(0.8);
      }
    }
  });
});

describe('the page in the cover’s colour', () => {
  it('keeps its secondary text readable whatever the cover', () => {
    for (let r = 0; r <= 255; r += 51) {
      for (let g = 0; g <= 255; g += 51) {
        for (let b = 0; b <= 255; b += 51) {
          const { rgb, ink } = readableTint([r, g, b]);
          expect(contrastOn(rgb, ink), `${r},${g},${b}`).toBeGreaterThanOrEqual(READABLE_CONTRAST);
        }
      }
    }
  });
});
