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
  /** One of the lenses of dropPoint in place of this one. A lifted control's reads only the size. */
  drop?: DropKind;
  /** How far the drop's direction leans from the nearest edge to its middle ('glass' alone reads it). */
  oval?: number;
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
  if (spec.drop) return buildDropMaps(spec, spec.drop);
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

/*
 * The drop a switch, a slider or a segmented choice lifts (components/liquid): the phone's LENS_SHADER and
 * LENS_CONTENT_SHADER (LiquidLens.kt), after the optics of UiUi's LiquidLensView and IPR's shaders
 * (https://github.com/ktiays/UiUi, https://github.com/ktiays/IPR; MIT License, Copyright (c) 2026 ktiays). Two bevels
 * one after the other, the second along a rounder field; a segmented choice's also parts the colours near its rim.
 */
export type DropKind = 'thumb' | 'control' | 'glass';

/** Signed distance and normal of a rounded bar, [oval] of the way to an ellipse's normals. */
function field(x: number, y: number, hx: number, hy: number, oval: number, radius = Math.min(hx, hy)): [number, number, number] {
  const qx = Math.abs(x) - (hx - radius);
  const qy = Math.abs(y) - (hy - radius);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const reach = Math.hypot(ox, oy);
  let nx = reach > 1e-4 ? ox / reach : qx > qy ? 1 : 0;
  let ny = reach > 1e-4 ? oy / reach : qx > qy ? 0 : 1;
  nx *= x >= 0 ? 1 : -1;
  ny *= y >= 0 ? 1 : -1;
  if (oval > 0) {
    const [ex, ey] = normalize(x, (hx * y) / hy);
    const mixed = normalize(nx + (ex - nx) * oval, ny + (ey - ny) * oval);
    if (mixed[0] || mixed[1]) [nx, ny] = mixed;
  }
  return [reach + Math.min(Math.max(qx, qy), 0) - radius, nx, ny];
}

const bevel = (depth: number, amount: number, height: number) => {
  const u = Math.min(1, Math.max(0, depth / Math.max(height, 1e-3)));
  return amount * (1 - Math.sqrt(Math.max(0, u * (2 - u))));
};

/** Where the point (x, y), from the middle of the drop, is read from, relative to it. */
export function dropPoint(kind: 'thumb' | 'control', width: number, height: number, x: number, y: number): [number, number] {
  const hx = width / 2;
  const hy = height / 2;
  const m = Math.min(width, height);
  const first = kind === 'control' ? { amount: -0.2 * m, height: 0.16 * m } : { amount: Math.max(-0.3 * m, -60), height: Math.min(0.18 * m, 20) };
  const second = kind === 'control' ? { amount: (-17.5 * m) / 44, height: (11.2 * m) / 44 } : { amount: (9 * m) / 38, height: (36 * m) / 38 };
  const [f, fx, fy] = field(x, y, hx, hy, 0);
  const a = bevel(-f, first.amount, first.height);
  const qx = x + a * fx;
  const qy = y + a * fy;
  const [g, gx, gy] = field(qx, qy, hx, hy, 0.5);
  const b = bevel(-g, second.amount, second.height);
  return [qx + b * gx - x, qy + b * gy - y];
}

/** The glass's own lens (regular.ts): one bevel, inward. */
function glassPoint(spec: LensSpec, x: number, y: number): [number, number] {
  const hx = spec.width / 2;
  const hy = spec.height / 2;
  const [f, nx, ny] = field(x, y, hx, hy, spec.oval ?? 0, Math.min(spec.radius, hx, hy));
  const by = bevel(-f, spec.refractionAmount, spec.refractionHeight);
  return [by * nx, by * ny];
}

/** Red and blue are read a little to either side of green near the rim, across the way it bends (`split`). */
const SPLIT = [
  { k: 1, w: [1, 0, 0, 1] },
  { k: 0, w: [0, 1, 0, 1] },
  { k: -1, w: [0, 0, 1, 1] },
] as const;

function buildDropMaps(spec: LensSpec, kind: DropKind): LensMap[] {
  const w = Math.max(1, Math.round(spec.width));
  const h = Math.max(1, Math.round(spec.height));
  const m = Math.min(w, h);
  const taps = kind === 'control' ? SPLIT : ([{ k: 0, w: [1, 1, 1, 1] }] as const);
  return taps.map(({ k, w: weights }) => {
    const moves: [number, number][] = [];
    let max = 0;
    for (let row = 0; row < h; row++) {
      for (let col = 0; col < w; col++) {
        const x = col + 0.5 - w / 2;
        const y = row + 0.5 - h / 2;
        let wx = 0;
        let wy = 0;
        if (k) {
          const [f, fx, fy] = field(x, y, w / 2, h / 2, 0);
          const t = Math.min(1, Math.max(0, 1 + f / ((14 * m) / 44)));
          const apart = ((0.825 * m) / 19) * t * t * (3 - 2 * t) * k;
          wx = (-fy * 0.9659 - fx * 0.2588) * apart;
          wy = (fx * 0.9659 - fy * 0.2588) * apart;
        }
        const [dx, dy] = kind === 'glass' ? glassPoint(spec, x, y) : dropPoint(kind, w, h, x + wx, y + wy);
        moves.push([dx + wx, dy + wy]);
        max = Math.max(max, Math.abs(dx + wx), Math.abs(dy + wy));
      }
    }
    const scale = Math.max(2 * max, 1e-3);
    const data = new Uint8ClampedArray(w * h * 4);
    moves.forEach(([dx, dy], i) => data.set([encode(dx, scale), encode(dy, scale), 128, 255], i * 4));
    return { k, weights, scale, data };
  });
}
