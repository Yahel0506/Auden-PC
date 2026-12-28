import { useEffect, useState } from 'react';
import { artworkAtPixels } from './artwork';
import { contrastOn, mix, READABLE_CONTRAST, type Ink, type Rgb } from './readable';

export interface ArtworkColor {
  /** The background colour behind the page ("joe colour", report §3). */
  background: string;
  /** Whether text on it should be light (a dark colour) or dark. */
  dark: boolean;
  /** A chromatic accent colour sampled from the artwork, if it isn't grayscale. */
  accent?: string | null;
}

const cache = new Map<string, ArtworkColor>();

function hexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

function toHex(r: number, g: number, b: number): string {
  return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`;
}

/** The faintest text written on a page tinted with its cover: `--systemSecondary` of [data-tint] in tokens.css. */
const TINT_INK = {
  dark: { color: [255, 255, 255], alpha: 0.72 },
  light: { color: [0, 0, 0], alpha: 0.68 },
} as const satisfies Record<string, Ink>;

/**
 * The page's colour for a cover whose average is [average], and the text it takes. Apple darkens the colour behind its
 * dark layout; from there it goes on, to black or to white, as far as the faintest text needs to be read on it.
 */
export function readableTint([r, g, b]: Rgb): { rgb: Rgb; ink: Ink } {
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const dark = luminance < 0.6;
  const ink = dark ? TINT_INK.dark : TINT_INK.light;
  const k = dark ? Math.min(1, 0.55 / Math.max(luminance, 0.05)) * 0.6 : 1;
  const own: Rgb = dark ? [Math.min(r * k, 90), Math.min(g * k, 90), Math.min(b * k, 90)] : [r, g, b];
  const end: Rgb = dark ? [0, 0, 0] : [255, 255, 255];
  for (let t = 0; ; t += 0.02) {
    const rgb = mix(own, end, Math.min(t, 1)).map(Math.round) as unknown as Rgb;
    if (t >= 1 || contrastOn(rgb, ink) >= READABLE_CONTRAST) return { rgb, ink };
  }
}

/**
 * The artwork's average colour, drawn from a tiny copy of it on a canvas.
 * YouTube's image hosts send `Access-Control-Allow-Origin: *`, so the canvas
 * stays readable without the extension.
 */
async function measure(url: string): Promise<ArtworkColor> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  image.decoding = 'async';
  // 60px: a size YouTube's pages request, so the CDN has it cached (lib/artwork.ts).
  image.src = artworkAtPixels(url, 60);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, 8, 8);
  const { data } = context.getImageData(0, 0, 8, 8);
  let r = 0;
  let g = 0;
  let b = 0;
  let bestScore = 0;
  let bestRgb: [number, number, number] | null = null;
  for (let i = 0; i < data.length; i += 4) {
    const pr = data[i]!;
    const pg = data[i + 1]!;
    const pb = data[i + 2]!;
    r += pr;
    g += pg;
    b += pb;
    const max = Math.max(pr, pg, pb);
    const min = Math.min(pr, pg, pb);
    const chroma = max - min;
    const luma = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
    if (chroma >= 24 && luma >= 28 && luma <= 232) {
      const score = chroma * (1 - Math.abs(luma - 130) / 160);
      if (score > bestScore) {
        bestScore = score;
        bestRgb = [pr, pg, pb];
      }
    }
  }
  const n = data.length / 4;
  [r, g, b] = [r / n, g / n, b / n];
  const avgChroma = Math.max(r, g, b) - Math.min(r, g, b);
  const accent = bestRgb ? toHex(...bestRgb) : avgChroma >= 20 ? toHex(r, g, b) : null;
  const { rgb, ink } = readableTint([r, g, b]);
  return { background: `rgb(${rgb.join(', ')})`, dark: ink.color[0] === 255, accent };
}

export function useArtworkColor(url: string | null | undefined): ArtworkColor | null {
  const [color, setColor] = useState<ArtworkColor | null>(() => (url ? cache.get(url) ?? null : null));
  useEffect(() => {
    if (!url) return setColor(null);
    const known = cache.get(url);
    if (known) return setColor(known);
    let live = true;
    measure(url)
      .then((measured) => {
        cache.set(url, measured);
        if (live) setColor(measured);
      })
      .catch(() => {
        // An unreadable image leaves the page in its normal colours.
      });
    return () => {
      live = false;
    };
  }, [url]);
  return color;
}
