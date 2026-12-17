/**
 * Offscreen surfaces for the cover renderer: an OffscreenCanvas where there is one, else a DOM canvas. Shared by the
 * renderer and the image effects, so both draw the same way.
 */
import { BLACK, mix } from './design';

export type Surface = OffscreenCanvas | HTMLCanvasElement;
export type Ctx2D = CanvasRenderingContext2D;

export function makeSurface(width: number, height: number): Surface {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(s: Surface): Ctx2D {
  const c = (s as HTMLCanvasElement).getContext('2d') as Ctx2D | null;
  if (!c) throw new Error('cover: 2D context unavailable');
  return c;
}

/** A 0xAARRGGBB colour as a CSS colour, its alpha scaled by [alpha]. */
export function cssColor(argb: number, alpha = 1): string {
  const a = (((argb >>> 24) & 0xff) / 255) * alpha;
  return `rgba(${(argb >>> 16) & 0xff},${(argb >>> 8) & 0xff},${argb & 0xff},${a})`;
}

/** Gaussian sigma for a Skia-style blur radius (what Android's BlurMaskFilter uses). */
export const blurSigma = (radius: number): number => 0.57735 * radius + 0.5;

export const blurFilter = (sigma: number): string => `blur(${sigma.toFixed(3)}px)`;

/** Sets a property the TypeScript DOM typings lack on this browser (letterSpacing, fontVariantCaps, ...). */
export function setProp(ctx: Ctx2D, key: string, value: unknown): void {
  (ctx as unknown as Record<string, unknown>)[key] = value;
}

/** A copy of [src] the same size. */
export function copySurface(src: Surface): Surface {
  const out = makeSurface(src.width, src.height);
  ctx2d(out).drawImage(src, 0, 0);
  return out;
}

/** [src]'s alpha, filled with [color]: the shape of the picture in one colour. */
export function tintedCopy(src: Surface, color: number): Surface {
  const out = makeSurface(src.width, src.height);
  const c = ctx2d(out);
  c.drawImage(src, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = cssColor(color);
  c.fillRect(0, 0, out.width, out.height);
  return out;
}

/** A rounded-rectangle path (no fill); the caller fills or clips it. The radius is held to half the smaller side. */
export function roundRectPath(c: CanvasPath, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  c.moveTo(x + k, y);
  c.arcTo(x + w, y, x + w, y + h, k);
  c.arcTo(x + w, y + h, x, y + h, k);
  c.arcTo(x, y + h, x, y, k);
  c.arcTo(x, y, x + w, y, k);
  c.closePath();
}

/** A rounded rectangle from its left, top, right and bottom edges (Android's RectF and drawRoundRect order). */
export function rrectPath(l: number, t: number, r: number, b: number, radius: number): Path2D {
  const p = new Path2D();
  roundRectPath(p, l, t, r - l, b - t, radius);
  return p;
}

/** A circle as a path. */
export function circlePath(cx: number, cy: number, r: number): Path2D {
  const p = new Path2D();
  p.arc(cx, cy, r, 0, Math.PI * 2);
  return p;
}

// ---- Type ----

/** The faces the plates and stickers set their type in: Android's default sans and monospace. */
export const UI_SANS = '"SF Pro Display", "Helvetica Neue", Roboto, Arial, sans-serif';
export const UI_MONO = '"Droid Sans Mono", "SFMono-Regular", Menlo, Consolas, monospace';

/** Sets the font for drawn text: [px] tall, at [weight] (1..1000), with [spacingEm] ems between letters. */
export function setTextFont(c: Ctx2D, weight: number, px: number, spacingEm = 0, mono = false): void {
  c.font = `${Math.min(1000, Math.max(1, Math.round(weight)))} ${px}px ${mono ? UI_MONO : UI_SANS}`;
  setProp(c, 'letterSpacing', `${spacingEm * px}px`);
}

// ---- Light ----

/**
 * Runs [draw] with a shadow behind what it fills, as Android's setShadowLayer(radius, dx, dy, colour) draws it. The
 * numbers are in the drawing's own units; [k] is how many device pixels a unit is, since canvas shadows ignore the
 * transform they are drawn under. The state is restored afterwards.
 */
export function shadowed(
  c: Ctx2D, radius: number, dx: number, dy: number, color: number, k: number, draw: () => void,
): void {
  c.save();
  c.shadowBlur = 2 * blurSigma(radius * k);
  c.shadowOffsetX = dx * k;
  c.shadowOffsetY = dy * k;
  c.shadowColor = cssColor(color);
  draw();
  c.restore();
}

// ---- Gradients ----

/** The colour [u] (0..1) of the way along [colors] at [stops] (evenly spread when null). */
function colorAlong(colors: number[], stops: readonly number[] | null, u: number): number {
  const n = colors.length;
  if (n === 0) return BLACK;
  const at = (i: number) => (stops ? (stops[i] ?? 0) : n > 1 ? i / (n - 1) : 0);
  if (u <= at(0)) return colors[0] ?? BLACK;
  for (let i = 0; i < n - 1; i++) {
    const a = at(i);
    const b = at(i + 1);
    if (u <= b) return mix(colors[i] ?? BLACK, colors[i + 1] ?? BLACK, b > a ? (u - a) / (b - a) : 1);
  }
  return colors[n - 1] ?? BLACK;
}

/**
 * A linear gradient from (x0, y0) to (x1, y1) through [colors] at [stops]. With [box] (left, top, width, height) it is
 * mirrored past both ends, as Android's MIRROR tile mode is, sampled over the part of the line the box covers.
 */
export function linearGradient(
  c: Ctx2D, x0: number, y0: number, x1: number, y1: number, colors: number[], stops: number[] | null = null,
  box: readonly [number, number, number, number] | null = null,
): CanvasGradient {
  if (!box) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    const n = colors.length;
    colors.forEach((col, i) => {
      const off = stops ? (stops[i] ?? 0) : n > 1 ? i / (n - 1) : 0;
      g.addColorStop(Math.min(1, Math.max(0, off)), cssColor(col));
    });
    return g;
  }
  const vx = x1 - x0;
  const vy = y1 - y0;
  const len2 = vx * vx + vy * vy || 1;
  const [bl, bt, bw, bh] = box;
  const corners = [[bl, bt], [bl + bw, bt], [bl, bt + bh], [bl + bw, bt + bh]] as const;
  const ts = corners.map(([x, y]) => ((x - x0) * vx + (y - y0) * vy) / len2);
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  const g = c.createLinearGradient(x0 + vx * t0, y0 + vy * t0, x0 + vx * t1, y0 + vy * t1);
  const N = 64;
  for (let i = 0; i <= N; i++) {
    const t = t0 + (t1 - t0) * (i / N);
    let u = t - 2 * Math.floor(t / 2);
    if (u > 1) u = 2 - u;
    g.addColorStop(i / N, cssColor(colorAlong(colors, stops, u)));
  }
  return g;
}
