// The colours a cover lights a story card with.
import type { Cover } from '@/auden/share/art';

const FALLBACK = ['#3A1C71', '#D76D77', '#2B5876', '#FFAF7B'];

function hsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, lum = (max + min) / 2;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * lum - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, sat, lum];
}

/** The four colours of a cover, most common first, as the phone's Palette: saturated up, lightness held mid. */
export function paletteOf(pixels: Uint8ClampedArray | null): string[] {
  if (!pixels) return FALLBACK;
  const buckets = new Map<number, number>();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3]! < 128) continue;
    const key = ((pixels[i]! >> 5) << 6) | ((pixels[i + 1]! >> 5) << 3) | (pixels[i + 2]! >> 5);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  const swatches = [...buckets.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => `rgb(${((k >> 6) << 5) + 16}, ${(((k >> 3) & 7) << 5) + 16}, ${((k & 7) << 5) + 16})`);
  const out: [number, number, number][] = [];
  for (const s of swatches) {
    const [r, g, b] = s.match(/\d+/g)!.map(Number) as [number, number, number];
    const [h, sat, lum] = hsl(`#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`);
    if (out.every(([oh]) => Math.min(Math.abs(oh - h), 360 - Math.abs(oh - h)) > 24)) out.push([h, Math.min(sat * 1.35, 1), Math.min(Math.max(lum, 0.28), 0.58)]);
    if (out.length === 4) break;
  }
  const filled = out.map(([h, s, l]) => `hsl(${h} ${s * 100}% ${l * 100}%)`);
  return [...filled, ...FALLBACK].slice(0, 4);
}

/** A cover's pixels at 32x32, or null when none or the host will not let them be read. */
export function coverPixels(cover: Cover): Uint8ClampedArray | null {
  if (!cover) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return null;
  x.drawImage(cover, 0, 0, 32, 32);
  try {
    return x.getImageData(0, 0, 32, 32).data;
  } catch {
    return null;
  }
}
