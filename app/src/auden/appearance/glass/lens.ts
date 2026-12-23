/*
 * Port of the lens of Auden's Android glass: RoundedRectRefractionShaderString and
 * RoundedRectRefractionWithDispersionShaderString (backdrop/internal/Shaders.kt), which come from Kyant0/backdrop
 * v2.0.0 (https://github.com/Kyant0/backdrop, Copyright 2025 Kyant0, Apache License 2.0). The formulas are the shader's;
 * only the output differs: instead of sampling the content, they write the displacement of every pixel into an image
 * that an SVG feDisplacementMap reads (see lensFilter.ts). Pure maths, no DOM, so it can be tested and reused.
 *
 * Units: 1 dp of the phone = 1 CSS px here. The shape is a rounded rectangle whose top-left corner is (0, 0).
 */

export interface LensSpec {
  width: number;
  height: number;
  /** Corner radius. The shader reads one radius for the whole shape (radiusAt() always lands on the bottom right). */
  radius: number;
  /** How far in from the edge the lens bends (refractionHeight). */
  refractionHeight: number;
  /** How far the edge samples from (refractionAmount, positive). */
  refractionAmount: number;
  /** Shader's depthEffect, 1 or 0. Default true, as the app's lenses. */
  depthEffect?: boolean;
  /** 0 = plain Refraction shader; > 0 = the dispersion shader with this chromaticAberration strength. */
  chromaticStrength?: number;
  /** Vendored `inward`: false (default) samples inside the edge, true outside it. */
  inward?: boolean;
}

/** The seven taps of the dispersion shader, as multiples of the dispersed offset, and each one's [r, g, b, a] weight. */
export const DISPERSION_TAPS: ReadonlyArray<{ k: number; w: readonly [number, number, number, number] }> = [
  { k: 1, w: [1 / 3.5, 0, 0, 1 / 7] }, // red
  { k: 2 / 3, w: [1 / 3.5, 1 / 7, 0, 1 / 7] }, // orange
  { k: 1 / 3, w: [1 / 3.5, 1 / 3.5, 0, 1 / 7] }, // yellow
  { k: 0, w: [0, 1 / 3.5, 0, 1 / 7] }, // green
  { k: -1 / 3, w: [0, 1 / 3.5, 1 / 3, 1 / 7] }, // cyan
  { k: -2 / 3, w: [0, 0, 1 / 3, 1 / 7] }, // blue
  { k: -1, w: [1 / 7, 0, 1 / 3, 1 / 7] }, // purple
];

const circleMap = (x: number) => 1 - Math.sqrt(1 - x * x);

function sdRoundedRect(cx: number, cy: number, hx: number, hy: number, r: number): number {
  const qx = Math.abs(cx) - (hx - r);
  const qy = Math.abs(cy) - (hy - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside;
}

const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);

function gradSdRoundedRect(cx: number, cy: number, hx: number, hy: number, r: number): [number, number] {
  const qx = Math.abs(cx) - (hx - r);
  const qy = Math.abs(cy) - (hy - r);
  if (qx >= 0 || qy >= 0) {
    const mx = Math.max(qx, 0);
    const my = Math.max(qy, 0);
    const len = Math.hypot(mx, my) || 1;
    return [(sign(cx) * mx) / len, (sign(cy) * my) / len];
  }
  const gx = qx >= qy ? 1 : 0; // step(cornerCoord.y, cornerCoord.x)
  return [sign(cx) * gx, sign(cy) * (1 - gx)];
}

const normalize = (x: number, y: number): [number, number] => {
  const len = Math.hypot(x, y);
  return len === 0 ? [0, 0] : [x / len, y / len];
};

export interface LensPoint {
  /** Where the content is read from, relative to the pixel: refractedCoord - coord. */
  dx: number;
  dy: number;
  /** The dispersion factor: the red tap is read at refracted + k * (dx, dy) * intensity. 0 without dispersion. */
  intensity: number;
}

const NEUTRAL: LensPoint = { dx: 0, dy: 0, intensity: 0 };

/** The shader's main() for the pixel centred at (px, py), 0 <= px < width. */
export function lensPoint(spec: LensSpec, px: number, py: number): LensPoint {
  const { width, height, radius, refractionHeight, refractionAmount } = spec;
  const hx = width / 2;
  const hy = height / 2;
  const cx = px - hx;
  const cy = py - hy;
  const r = Math.min(radius, Math.min(hx, hy));
  const sd0 = sdRoundedRect(cx, cy, hx, hy, r);
  if (-sd0 >= refractionHeight) return NEUTRAL;
  const sd = Math.min(sd0, 0);
  const amount = spec.inward ? refractionAmount : -refractionAmount;
  const d = circleMap(1 - -sd / refractionHeight) * amount;
  const gradRadius = Math.min(r * 1.5, Math.min(hx, hy));
  const g = gradSdRoundedRect(cx, cy, hx, hy, gradRadius);
  const depth = spec.depthEffect === false ? 0 : 1;
  const c = normalize(cx, cy);
  const [gx, gy] = normalize(g[0] + depth * c[0], g[1] + depth * c[1]);
  const intensity = spec.chromaticStrength ? spec.chromaticStrength * ((cx * cy) / (hx * hy)) : 0;
  return { dx: d * gx, dy: d * gy, intensity };
}

export interface LensMap {
  /** Offset of this tap, k in DISPERSION_TAPS (0 for the plain shader). */
  k: number;
  /** [r, g, b, a] weights of this tap in the final colour. */
  weights: readonly [number, number, number, number];
  /** feDisplacementMap's scale for this map. */
  scale: number;
  /** RGBA, width * height * 4, opaque: R = x displacement, G = y displacement, 128 = none. */
  data: Uint8ClampedArray;
}

/**
 * The maps of one lens: one for the plain shader, seven for the dispersion one (one per tap).
 * feDisplacementMap reads (C - 0.5) * scale per channel, so a displacement d becomes C = 0.5 + d / scale.
 */
export function buildLensMaps(spec: LensSpec): LensMap[] {
  const w = Math.max(1, Math.round(spec.width));
  const h = Math.max(1, Math.round(spec.height));
  const taps = spec.chromaticStrength && spec.chromaticStrength > 0 ? DISPERSION_TAPS : [{ k: 0, w: [1, 1, 1, 1] as const }];
  const points: LensPoint[] = new Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) points[y * w + x] = lensPoint(spec, x + 0.5, y + 0.5);
  return taps.map(({ k, w: weights }) => {
    let max = 0;
    for (const p of points) {
      const f = 1 + k * p.intensity;
      max = Math.max(max, Math.abs(p.dx * f), Math.abs(p.dy * f));
    }
    const scale = Math.max(2 * max, 1e-3);
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      const f = 1 + k * p.intensity;
      data[i * 4] = encode(p.dx * f, scale);
      data[i * 4 + 1] = encode(p.dy * f, scale);
      data[i * 4 + 2] = 128;
      data[i * 4 + 3] = 255;
    }
    return { k, weights, scale, data };
  });
}

/** 128 is the neutral value: its (128/255 - 0.5) * scale offset is cancelled in lensFilter.ts. */
export const encode = (disp: number, scale: number) => Math.round(128 + (disp / scale) * 255);

/** What a feDisplacementMap does with a channel byte: the offset it applies. */
export const decode = (byte: number, scale: number) => (byte / 255 - 0.5) * scale;

/** The constant the filter adds to every displacement because 128 is not exactly 127.5. */
export const neutralBias = (scale: number) => decode(128, scale);
