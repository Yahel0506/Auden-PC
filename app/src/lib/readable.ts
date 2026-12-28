/** The contrast body text needs to be read (WCAG AA). */
export const READABLE_CONTRAST = 4.5;

/** As far as a veil goes: past this there is nothing left of what is behind it. */
const VEIL_MAX = 0.9;

export type Rgb = readonly [number, number, number];

/** A text colour as the theme writes it: black or white, so opaque over whatever it is on. */
export interface Ink {
  color: Rgb;
  alpha: number;
}

const linear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export const relativeLuminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

export const mix = (from: Rgb, to: Rgb, t: number): Rgb => [
  from[0] + (to[0] - from[0]) * t,
  from[1] + (to[1] - from[1]) * t,
  from[2] + (to[2] - from[2]) * t,
];

/** The contrast of [ink] written on [ground]. */
export function contrastOn(ground: Rgb, ink: Ink): number {
  const a = relativeLuminance(ground);
  const b = relativeLuminance(mix(ground, ink.color, ink.alpha));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * How opaque a veil of [page] has to be over [behind] for [ink] to be read on it (AUD-41 on the phone). Zero where it is
 * read as it is; [ink] is one that is read on [page] itself.
 */
export function veilNeeded(behind: Rgb, page: Rgb, ink: Ink): number {
  const reads = (alpha: number) => contrastOn(mix(behind, page, alpha), ink) >= READABLE_CONTRAST;
  if (reads(0)) return 0;
  let [low, high] = [0, VEIL_MAX];
  for (let i = 0; i < 7; i++) {
    const middle = (low + high) / 2;
    if (reads(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/** `rgb()`/`#hex` as the browser computes it, with its alpha; null where it is neither. */
export function parseColor(css: string): { rgb: Rgb; alpha: number } | null {
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(css.trim());
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return { rgb: [n >> 16, (n >> 8) & 255, n & 255], alpha: hex[2] ? parseInt(hex[2], 16) / 255 : 1 };
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(css.trim());
  const parts = rgb?.[1]!.split(/[\s,/]+/).map(Number);
  if (!parts || parts.length < 3 || parts.some(Number.isNaN)) return null;
  return { rgb: [parts[0]!, parts[1]!, parts[2]!], alpha: parts[3] ?? 1 };
}
