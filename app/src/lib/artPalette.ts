import { artworkAtPixels } from './artwork';
import type { Rgb } from './meshPalette';

/**
 * The colours the phone takes from a picture: androidx Palette's quantiser (ColorCutQuantizer, median cut over 5-bit
 * channels), the four colours the player's mesh keeps of it (MeshGradient.kt, paletteOf), and what the Replay year makes
 * of those four (ReplayBackdropFilm.kt, glowsOf; ReplayYearSlides.kt, accentOf). Channels are 0..255.
 */

const MAX_COLOURS = 24;
/** Palette's own working size: 112 x 112. */
const SIDE = 112;

export const FALLBACK_COLOURS: readonly Rgb[] = [[0x3a, 0x1c, 0x71], [0xd7, 0x6d, 0x77], [0x2b, 0x58, 0x76], [0xff, 0xaf, 0x7b]];

/** Hue in degrees, saturation and lightness in 0..1 (ColorUtils.colorToHSL). */
export function toHsl([r, g, b]: Rgb): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return [0, 0, l];
  const h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [(((h * 60) % 360) + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
}

export function fromHsl(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (l - c / 2 + c * Math.min(1, Math.max(0, Math.abs(((k + 6) % 6) - 3) - 1))));
  };
  return [f(0), f(4), f(2)];
}

/** Palette's default filter: near black, near white and the skin-like reds of the I line are left out. */
function allowed(rgb: Rgb): boolean {
  const [h, s, l] = toHsl(rgb);
  return l > 0.05 && l < 0.95 && !(h >= 10 && h <= 37 && s <= 0.82);
}

export interface Swatch {
  rgb: Rgb;
  population: number;
}

/** The swatches of RGBA [data], as Palette finds them. */
export function swatchesOf(data: ArrayLike<number>, filtered = true, max = MAX_COLOURS): Swatch[] {
  const hist = new Map<number, number>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const key = ((data[i]! >> 3) << 10) | ((data[i + 1]! >> 3) << 5) | (data[i + 2]! >> 3);
    hist.set(key, (hist.get(key) ?? 0) + 1);
  }
  const channel = (key: number, c: 0 | 1 | 2) => (key >> (10 - 5 * c)) & 31;
  const rgbOf = (key: number): Rgb => [channel(key, 0) << 3, channel(key, 1) << 3, channel(key, 2) << 3];
  const keep = (rgb: Rgb) => !filtered || allowed(rgb);
  const colours = [...hist.keys()].filter((k) => keep(rgbOf(k))).sort((a, b) => a - b);
  if (colours.length <= max) return colours.map((k) => ({ rgb: rgbOf(k), population: hist.get(k)! }));

  interface Box { keys: number[]; population: number; spans: [number, number, number]; volume: number }
  const box = (keys: number[]): Box => {
    const spans = ([0, 1, 2] as const).map((c) => {
      const values = keys.map((k) => channel(k, c));
      return Math.max(...values) - Math.min(...values);
    }) as [number, number, number];
    return { keys, population: keys.reduce((n, k) => n + hist.get(k)!, 0), spans, volume: (spans[0] + 1) * (spans[1] + 1) * (spans[2] + 1) };
  };
  const boxes = [box(colours)];
  while (boxes.length < max) {
    // The largest box is cut next, at the middle of its population along its longest side.
    boxes.sort((a, b) => b.volume - a.volume);
    const cut = boxes[0]!;
    if (cut.keys.length < 2) break;
    const [r, g, b] = cut.spans;
    const order: readonly (0 | 1 | 2)[] = r >= g && r >= b ? [0, 1, 2] : g >= r && g >= b ? [1, 0, 2] : [2, 1, 0];
    const keys = [...cut.keys].sort((x, y) => channel(x, order[0]!) - channel(y, order[0]!) || channel(x, order[1]!) - channel(y, order[1]!) || channel(x, order[2]!) - channel(y, order[2]!));
    let at = 0;
    for (let i = 0, count = 0; i < keys.length; i++) {
      count += hist.get(keys[i]!)!;
      if (count >= Math.floor(cut.population / 2)) {
        at = Math.min(keys.length - 2, i);
        break;
      }
    }
    boxes.splice(0, 1, box(keys.slice(at + 1)), box(keys.slice(0, at + 1)));
  }
  return boxes
    .map(({ keys, population }) => ({
      population,
      rgb: ([0, 1, 2] as const).map((c) => Math.round(keys.reduce((n, k) => n + hist.get(k)! * channel(k, c), 0) / population) << 3) as Rgb,
    }))
    .filter((s) => keep(s.rgb));
}

/** The four mesh colours of a picture: its most common that differ, any shortfall fanned out of its own. */
export function meshColoursOf(data: ArrayLike<number>): Rgb[] {
  let found = swatchesOf(data);
  if (!found.length) found = swatchesOf(data, false);
  const kept: Rgb[] = [];
  for (const { rgb } of [...found].sort((a, b) => b.population - a.population)) {
    const [h, , l] = toHsl(rgb);
    const close = kept.some((k) => {
      const [kh, , kl] = toHsl(k);
      const gap = Math.abs(h - kh);
      return Math.min(gap, 360 - gap) < 15 && Math.abs(l - kl) < 0.12;
    });
    if (!close) kept.push(rgb);
  }
  if (!kept.length) return [...FALLBACK_COLOURS];
  const out = kept.slice(0, 4);
  for (let step = 1; out.length < 4; step++) {
    const [h, s, l] = toHsl(kept[(out.length - kept.length) % kept.length]!);
    out.push(fromHsl((h + 24 * step) % 360, s, Math.min(0.7, Math.max(0.2, l + 0.12 * step))));
  }
  return out;
}

function toHsv([r, g, b]: Rgb): [number, number, number] {
  const max = Math.max(r, g, b);
  return [toHsl([r, g, b])[0], max === 0 ? 0 : (max - Math.min(r, g, b)) / max, max / 255];
}

function fromHsv(h: number, s: number, v: number): Rgb {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}

/** The two lights of the liquid when there is no picture to take them from. */
export const NO_PICTURE_GLOWS: readonly [Rgb, Rgb] = [[0x5b, 0x3c, 0xff], [0x4f, 0xd6, 0xff]];

/** The liquid's two lights: the picture's liveliest colour and the one furthest round the wheel from it, both lit up. */
export function glowsOf(colours: readonly Rgb[]): readonly [Rgb, Rgb] {
  if (!colours.length) return NO_PICTURE_GLOWS;
  const lit = (c: Rgb): Rgb => {
    const [h, s, v] = toHsv(c);
    return fromHsv(h, s > 0.12 ? Math.min(0.95, Math.max(0.55, s)) : s, Math.max(0.88, v));
  };
  const lively = (c: Rgb) => {
    const [, s, v] = toHsv(c);
    return s * (0.4 + v);
  };
  const ranked = [...colours].sort((a, b) => lively(b) - lively(a));
  const first = ranked[0]!;
  const hue = toHsv(first)[0];
  const apart = (c: Rgb) => {
    const [h, s] = toHsv(c);
    const d = Math.abs(h - hue);
    return Math.min(d, 360 - d) * s;
  };
  const second = ranked.slice(1).reduce<Rgb | null>((best, c) => (!best || apart(c) > apart(best) ? c : best), null) ?? first;
  return [lit(first), lit(second)];
}

/** A card's highlight: the most colourful of its picture's four, lifted until it reads on the dark. */
export function accentFrom(colours: readonly Rgb[]): Rgb {
  const score = (c: Rgb) => {
    const [, s, l] = toHsl(c);
    return s * (1 - Math.abs(l - 0.5));
  };
  const best = colours.reduce<Rgb | null>((b, c) => (!b || score(c) > score(b) ? c : b), null);
  if (!best) return [255, 255, 255];
  const [h, s] = toHsl(best);
  return fromHsl(h, Math.max(0.55, s), 0.72);
}

const cache = new Map<string, Promise<Rgb[] | null>>();

/** The four colours of the picture at [url]; null when it cannot be loaded or read. */
export function artColours(url: string): Promise<Rgb[] | null> {
  let known = cache.get(url);
  if (!known) {
    known = measure(url).catch(() => null);
    cache.set(url, known);
    // A picture that did not load is asked for again the next time.
    void known.then((colours) => colours || cache.delete(url));
    if (cache.size > 96) cache.delete(cache.keys().next().value!);
  }
  return known;
}

async function measure(url: string): Promise<Rgb[] | null> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  image.decoding = 'async';
  image.src = artworkAtPixels(url, 120);
  await image.decode();
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, SIDE / Math.sqrt(image.naturalWidth * image.naturalHeight));
  canvas.width = Math.max(1, Math.ceil(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.ceil(image.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return meshColoursOf(context.getImageData(0, 0, canvas.width, canvas.height).data);
}
