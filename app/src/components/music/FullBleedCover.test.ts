import { describe, expect, it } from 'vitest';
import { contrastOn, mix, READABLE_CONTRAST, type Ink, type Rgb } from '@/lib/readable';
import { coverFade, rowsOf } from './FullBleedCover';

const cover = (color: Rgb) => ({ darkest: Array(32).fill(color) as Rgb[], lightest: Array(32).fill(color) as Rgb[] });
const onLight: Ink = { color: [0, 0, 0], alpha: 0.76 };
const onDark: Ink = { color: [255, 255, 255], alpha: 0.84 };
const paper: Rgb = [255, 255, 255];
const night: Rgb = [31, 31, 31];

describe('coverFade', () => {
  it('leaves a cover that goes with the theme as it is', () => {
    const own = coverFade(null, paper, onLight, 0.4);
    expect(own[0]).toBe(0.6);
    expect(own.at(-1)).toBe(0);
    expect(coverFade(cover([245, 245, 245]), paper, onLight, 0.4)).toEqual(own);
    expect(coverFade(cover([20, 20, 20]), night, onDark, 0.4)).toEqual(own);
  });

  it('shows less of a dark one under dark text, and of a bright one under white', () => {
    for (const [color, page, ink] of [[[0, 0, 0], paper, onLight], [[255, 255, 255], night, onDark]] as [Rgb, Rgb, Ink][]) {
      const fade = coverFade(cover(color), page, ink, 0.4);
      expect(fade[0]).toBeGreaterThan(0.2);
      for (const alpha of fade) expect(contrastOn(mix(page, color, alpha), ink)).toBeGreaterThanOrEqual(READABLE_CONTRAST);
    }
  });

  it('reads the ends of each row', () => {
    const data = new Uint8ClampedArray([10, 10, 10, 255, 200, 200, 200, 255, 90, 0, 0, 255, 0, 0, 0, 255]);
    expect(rowsOf(data, 2)).toEqual({ darkest: [[10, 10, 10], [0, 0, 0]], lightest: [[200, 200, 200], [90, 0, 0]] });
  });
});
