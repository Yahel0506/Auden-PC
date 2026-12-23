// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { pickArtistIconColor } from './ArtistPage';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('sidebar icons on an artist page', () => {
  it('darkens a pale artist colour in the light theme, where the glass can be mid grey', () => {
    expect(luminance(pickArtistIconColor('#c6d4db', false)!)).toBeLessThanOrEqual(0.1);
  });
  it('keeps a colour that already reads, and every pale one in the dark theme', () => {
    expect(pickArtistIconColor('#c0392b', false)).toBe('#c0392b');
    expect(pickArtistIconColor('#c6d4db', true)).toBe('#c6d4db');
  });
});
