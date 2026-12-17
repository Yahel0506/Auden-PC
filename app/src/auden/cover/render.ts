/**
 * Draws a cover (CoverRenderer.kt, CoverBackgrounds.kt): the background, grain, then each layer in order.
 *
 * Everything is in terms of `side`, the cover's edge in pixels, so one design draws the same at any size. Text is set
 * and effected into its own surface, then placed like any layer. Android's mesh warps are drawn as affine triangles.
 * The patterned backgrounds take their numbers from mulberry32(seed): the same seed gives the same arrangement on
 * every platform, though not the same arrangement Android draws for a seed.
 */
import {
  BLACK, BRAND, WHITE, type BackgroundStyle, type CoverBackground, type CoverDesign, type CoverFont, type CoverLayer,
  CoverPalette, type ImageLayer, type Rng, type TextLayer, mulberry32, rngInt,
} from './design';
import { imageLayerSurface } from './imageFx';
import { drawLabel } from './labels';
import { drawSticker } from './stickers';
import {
  type Ctx2D, type Surface, blurFilter, blurSigma, cssColor, ctx2d, makeSurface, setProp, tintedCopy,
} from './surface';

const TAU = Math.PI * 2;
type Pt = readonly [number, number];

/** Draws the whole cover on [ctx], which is expected to be at the identity transform. */
export function renderCover(
  ctx: Ctx2D, design: CoverDesign, side: number, images: Map<string, CanvasImageSource>,
): void {
  ctx.save();
  drawBackground(ctx, side, design.background);
  for (const layer of design.layers) drawLayer(ctx, side, layer, images);
  ctx.restore();
}

/** The cover as a PNG: an OffscreenCanvas where there is one, else a DOM canvas. */
export async function renderCoverToBlob(
  design: CoverDesign, side = 1024, images: Map<string, CanvasImageSource> = new Map(),
): Promise<Blob> {
  const surface = makeSurface(side, side);
  renderCover(ctx2d(surface), design, side, images);
  if ('convertToBlob' in surface) return surface.convertToBlob({ type: 'image/png' });
  return new Promise<Blob>((resolve, reject) => {
    (surface as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error('cover: toBlob failed'))), 'image/png');
  });
}

// ---- Background ----

const first = (colors: number[]): number => colors[0] ?? BLACK;
const last = (colors: number[]): number => colors[colors.length - 1] ?? BLACK;
const at = (colors: number[], i: number): number => colors[((i % colors.length) + colors.length) % colors.length] ?? BLACK;
const darker = (c: number, k: number): number => CoverPalette.mix(c, BLACK, k);

function fillAll(ctx: Ctx2D, style: string | CanvasGradient, side: number): void {
  ctx.fillStyle = style;
  ctx.fillRect(0, 0, side, side);
}

function disc(ctx: Ctx2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function stops(g: CanvasGradient, colors: number[]): CanvasGradient {
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), cssColor(c)));
  return g;
}

function drawBackground(ctx: Ctx2D, side: number, bg: CoverBackground): void {
  const colors = bg.colors.length === 0 ? [BLACK, BLACK] : bg.colors.length === 1 ? [first(bg.colors), first(bg.colors)] : bg.colors;
  switch (bg.style) {
    case 'SOLID':
      fillAll(ctx, cssColor(first(colors)), side);
      break;
    case 'VERTICAL':
      fillAll(ctx, stops(ctx.createLinearGradient(0, 0, 0, side), colors), side);
      break;
    case 'HORIZONTAL':
      fillAll(ctx, stops(ctx.createLinearGradient(0, 0, side, 0), colors), side);
      break;
    case 'RADIAL':
      fillAll(ctx, stops(ctx.createRadialGradient(side / 2, side / 2, 0, side / 2, side / 2, side * 0.72), colors), side);
      break;
    case 'CORNERS':
      drawCorners(ctx, side, colors);
      break;
    default:
      drawPatterned(ctx, side, bg.style, colors, bg.seed);
  }
  if (bg.grain > 0.01) drawGrain(ctx, side, bg.grain);
}

/** Four corner colours blended across the square: vertical strips, each a gradient between its top and bottom colour. */
function drawCorners(ctx: Ctx2D, side: number, colors: number[]): void {
  const bl = first(colors);
  const tr = last(colors);
  let tl: number;
  let br: number;
  if (colors.length === 2) {
    tl = br = CoverPalette.mix(first(colors), at(colors, 1), 0.5);
  } else if (colors.length === 3) {
    tl = br = at(colors, 1);
  } else {
    tl = at(colors, 3);
    br = at(colors, 1);
  }
  const n = 64;
  const w = side / n;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const g = ctx.createLinearGradient(0, 0, 0, side);
    g.addColorStop(0, cssColor(CoverPalette.mix(tl, tr, u)));
    g.addColorStop(1, cssColor(CoverPalette.mix(bl, br, u)));
    ctx.fillStyle = g;
    ctx.fillRect(i * w, 0, w + 1, side);
  }
}

function drawPatterned(ctx: Ctx2D, side: number, style: BackgroundStyle, colors: number[], seed: number): void {
  const rng = mulberry32(seed);
  switch (style) {
    case 'MESH':
      drawMesh(ctx, side, colors, rng);
      break;
    case 'AURORA':
      drawAurora(ctx, side, colors, rng);
      break;
    case 'SUNBURST':
      drawSunburst(ctx, side, colors, rng);
      break;
    case 'STRIPES':
      drawStripes(ctx, side, colors, rng);
      break;
    case 'WAVES':
      drawWaves(ctx, side, colors, rng);
      break;
    case 'DOTS':
      drawDots(ctx, side, colors);
      break;
    case 'RIPPLE':
      drawRipple(ctx, side, colors, rng);
      break;
    default:
      fillAll(ctx, cssColor(first(colors)), side);
  }
}

/** Soft overlapping pools of each colour on a dark ground. */
function drawMesh(ctx: Ctx2D, side: number, colors: number[], rng: Rng): void {
  fillAll(ctx, cssColor(darker(first(colors), 0.25)), side);
  for (let i = 0; i < 6; i++) {
    const x = side * rng();
    const y = side * rng();
    const r = side * (0.45 + rng() * 0.45);
    const c = at(colors, i);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, cssColor(c));
    g.addColorStop(1, cssColor(c, 0));
    ctx.fillStyle = g;
    disc(ctx, x, y, r);
  }
}

/** Curtains of light, screened over each other. */
function drawAurora(ctx: Ctx2D, side: number, colors: number[], rng: Rng): void {
  fillAll(ctx, cssColor(darker(first(colors), 0.82)), side);
  const strips = 160;
  const w = side / strips;
  for (let band = 0; band < 3; band++) {
    const c = at(colors, band);
    const base = side * (0.25 + band * 0.2);
    const amp = side * (0.06 + rng() * 0.08);
    const freq = 1 + rng() * 1.5;
    const phase = rng() * 6;
    const tall = side * (0.35 + rng() * 0.2);
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < strips; i++) {
      const u = i / strips;
      const top = base + amp * Math.sin(u * TAU * freq + phase);
      const glow = 0.55 + 0.45 * Math.sin(u * 9 + phase * 2);
      const alpha = Math.trunc(glow * 200) / 255;
      const g = ctx.createLinearGradient(0, top, 0, top + tall);
      g.addColorStop(0, cssColor(c, 0));
      g.addColorStop(0.25, cssColor(c, clamp01(alpha)));
      g.addColorStop(1, cssColor(c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(i * w, top, w + 1, tall);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

function drawSunburst(ctx: Ctx2D, side: number, colors: number[], rng: Rng): void {
  fillAll(ctx, cssColor(first(colors)), side);
  const cx = side * (0.3 + rng() * 0.4);
  const cy = side * (0.55 + rng() * 0.35);
  const rays = 18 + rngInt(rng, 10);
  const r = side * 1.6;
  ctx.fillStyle = cssColor(at(colors, 1));
  for (let i = 0; i < rays; i += 2) {
    const a0 = (TAU * i) / rays;
    const a1 = (TAU * (i + 1)) / rays;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
    ctx.lineTo(cx + r * Math.cos(a1), cy + r * Math.sin(a1));
    ctx.closePath();
    ctx.fill();
  }
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, side * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.3333)');
  fillAll(ctx, g, side);
}

function drawStripes(ctx: Ctx2D, side: number, colors: number[], rng: Rng): void {
  ctx.save();
  const angle = rng() < 0.5 ? -28 : 28;
  ctx.translate(side / 2, side / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.translate(-side / 2, -side / 2);
  const band = side / (6 + rngInt(rng, 6));
  let i = 0;
  for (let y = -side; y < side * 2; y += band) {
    ctx.fillStyle = cssColor(at(colors, i++));
    ctx.fillRect(-side, y, side * 3, band);
  }
  ctx.restore();
}

/** Five layered bands, each a wave from the first colour toward the last. */
function drawWaves(ctx: Ctx2D, side: number, colors: number[], rng: Rng): void {
  fillAll(ctx, cssColor(darker(first(colors), 0.15)), side);
  for (let k = 0; k < 5; k++) {
    const c = CoverPalette.mix(at(colors, 0), last(colors), k / 4);
    const baseY = side * (0.18 + k * 0.18);
    const amp = side * (0.04 + rng() * 0.05);
    const freq = 1 + rng() * 1.2;
    const phase = rng() * 6;
    ctx.beginPath();
    ctx.moveTo(0, side);
    for (let i = 0; i <= 60; i++) ctx.lineTo((side * i) / 60, baseY + amp * Math.sin((i / 60) * TAU * freq + phase));
    ctx.lineTo(side, side);
    ctx.closePath();
    ctx.fillStyle = cssColor(c);
    ctx.fill();
  }
}

/** A halftone fade of dots, larger toward one corner. */
function drawDots(ctx: Ctx2D, side: number, colors: number[]): void {
  fillAll(ctx, cssColor(first(colors)), side);
  const n = 16;
  const cell = side / n;
  ctx.fillStyle = cssColor(at(colors, 1));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const t = (i + j) / (2 * (n - 1));
    disc(ctx, (i + 0.5) * cell, (j + 0.5) * cell, cell * 0.5 * (0.12 + 0.88 * t));
  }
}

/** Concentric rings alternating between the two ends of the palette, centred off the middle. */
function drawRipple(ctx: Ctx2D, side: number, colors: number[], rng: Rng): void {
  const cx = side * (0.2 + rng() * 0.6);
  const cy = side * (0.2 + rng() * 0.6);
  const rings = 12;
  for (let k = rings; k >= 0; k--) {
    ctx.fillStyle = cssColor(CoverPalette.mix(first(colors), last(colors), (k % 2) * 0.85 + (k / rings) * 0.15));
    disc(ctx, cx, cy, (side * 1.5 * k) / rings);
  }
}

let grainTile: Surface | null = null;

/** Monochrome noise, 256 pixels square, made once and tiled over the cover. */
function grainSurface(): Surface {
  if (grainTile) return grainTile;
  const tile = makeSurface(256, 256);
  const c = ctx2d(tile);
  const img = c.createImageData(256, 256);
  const rng = mulberry32(42);
  for (let p = 0; p < 256 * 256; p++) {
    const v = rngInt(rng, 256);
    img.data[p * 4] = v;
    img.data[p * 4 + 1] = v;
    img.data[p * 4 + 2] = v;
    img.data[p * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  grainTile = tile;
  return tile;
}

function drawGrain(ctx: Ctx2D, side: number, amount: number): void {
  const pattern = ctx.createPattern(grainSurface(), 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = Math.trunc(clamp01(amount) * 200) / 255;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, side, side);
  ctx.restore();
}

// ---- Layers ----

/** The size an image of [src] is drawn at, as a fraction of the cover's side (a picture is 62% wide). */
function sourceSize(src: CanvasImageSource): [number, number] {
  const s = src as unknown as {
    naturalWidth?: number; naturalHeight?: number; displayWidth?: number; displayHeight?: number; width?: number; height?: number;
  };
  const w = s.naturalWidth || s.displayWidth || s.width || 1;
  const h = s.naturalHeight || s.displayHeight || s.height || 1;
  return [w, h];
}

function drawLayer(ctx: Ctx2D, side: number, layer: CoverLayer, images: Map<string, CanvasImageSource>): void {
  ctx.save();
  ctx.translate(layer.cx * side, layer.cy * side);
  ctx.rotate((layer.rotation * Math.PI) / 180);
  ctx.scale(layer.scale, layer.scale);
  switch (layer.kind) {
    case 'text': {
      const bmp = textSurface(layer, side);
      ctx.globalAlpha = clamp01(layer.opacity);
      ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
      break;
    }
    case 'image':
      drawImageLayer(ctx, side, layer, images);
      break;
    case 'label':
      drawLabel(ctx, layer, side);
      break;
    case 'sticker':
      drawSticker(ctx, layer, side);
      break;
  }
  ctx.restore();
}

function drawImageLayer(ctx: Ctx2D, side: number, layer: ImageLayer, images: Map<string, CanvasImageSource>): void {
  const src = images.get(layer.blobId);
  if (!src) return;
  const [iw, ih] = sourceSize(src);
  const w = side * 0.62;
  const h = (w * ih) / iw;
  const pic = imageLayerSurface(src, iw, ih, layer.effects, layer.shape);
  ctx.drawImage(pic, -w / 2, -h / 2, w, h);
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

// ---- Text ----

/** The font stacks each typeface falls back through, from the faces every system carries. */
export const FONT_STACK: Record<CoverFont, string> = {
  PRO: '"SF Pro Display", "Helvetica Neue", Roboto, Arial, sans-serif',
  SANS: 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  CONDENSED: '"Roboto Condensed", "Arial Narrow", "Helvetica Neue", sans-serif',
  SERIF: 'Georgia, "Noto Serif", "Times New Roman", serif',
  MONO: '"Droid Sans Mono", "SFMono-Regular", Menlo, Consolas, monospace',
  TYPEWRITER: '"Cutive Mono", "Courier New", Courier, monospace',
  SCRIPT: '"Dancing Script", "Brush Script MT", "Snell Roundhand", cursive',
  HANDWRITTEN: '"Comic Sans MS", "Coming Soon", "Segoe Print", cursive',
  SMALLCAPS: '"Carrois Gothic SC", Roboto, "Helvetica Neue", sans-serif',
};

function applyFont(c: Ctx2D, l: TextLayer, px: number): void {
  c.font = `${Math.min(1000, Math.max(1, l.weight))} ${px}px ${FONT_STACK[l.font]}`;
  setProp(c, 'letterSpacing', `${l.spacing * px}px`);
  if (l.font === 'SMALLCAPS') setProp(c, 'fontVariantCaps', 'small-caps');
  if (l.font === 'CONDENSED') setProp(c, 'fontStretch', 'condensed');
}

/** The text's lines: its own line breaks, and each line wrapped to [maxW] at word spaces. */
export function wrapLines(text: string, maxW: number, widthOf: (s: string) => number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (!line || widthOf(candidate) <= maxW) {
        line = candidate;
      } else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

/** The text set in its typeface, centred, with the outline if there is one, and a little room around. */
function setText(l: TextLayer, side: number): Surface {
  const px = side * 0.15 * (l.size / 100);
  const stretch = l.stretch;
  const measure = ctx2d(makeSurface(1, 1));
  applyFont(measure, l, px);
  const widthOf = (s: string) => measure.measureText(s).width * stretch;
  const raw = l.caps ? l.text.toUpperCase() : l.text;
  const text = raw.trim() === '' ? ' ' : raw;
  // A wide setting is let run wider rather than wrapped onto more lines: the layer's own scale brings it back.
  const lines = wrapLines(text, side * 0.9 * Math.max(1, stretch), widthOf);
  const widest = Math.max(1, ...lines.map(widthOf));
  const width = Math.ceil(widest);
  const lineH = px * 1.2 * l.leading;
  const sw = l.stroke !== null ? px * 0.1 : 0;
  const pad = Math.ceil(px * 0.2 + sw);
  const out = makeSurface(width + pad * 2, lines.length * lineH + pad * 2);
  const c = ctx2d(out);
  applyFont(c, l, px);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  // Each line sits at its own place with the lean and the stretch applied about its centre.
  const place = (i: number) => {
    c.setTransform(stretch, 0, -0.3 * l.slant, 1, pad + width / 2, pad + i * lineH + lineH / 2);
  };
  if (l.stroke !== null) {
    c.strokeStyle = cssColor(l.stroke);
    c.lineWidth = sw * 2;
    c.lineJoin = 'round';
    lines.forEach((line, i) => {
      place(i);
      c.strokeText(line, 0, 0);
    });
  }
  c.fillStyle = cssColor(l.fill);
  lines.forEach((line, i) => {
    place(i);
    c.fillText(line, 0, 0);
  });
  c.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}

/** A text's own surface, effects and all. */
function textSurface(l: TextLayer, side: number): Surface {
  return applyTextEffect(setText(l, side), l);
}

function applyTextEffect(set: Surface, l: TextLayer): Surface {
  switch (l.effect) {
    case 'NONE': return set;
    case 'SHADOW': return shadow(set, l.effectA, l.effectB);
    case 'NEON': return neon(set, l.fill, l.effectA, l.effectB);
    case 'GLITCH': return glitchText(set, l.effectA, l.effectB);
    case 'EXTRUDE': return extrude(set, l.fill, l.effectA, l.effectB);
    case 'ECHO': return echo(set, l.effectA, l.effectB);
    case 'ARC': return arc(set, l.effectA, l.effectB);
    case 'WAVE': return verticalWave(set, l.effectA, l.effectB);
    case 'STACK': return stack(set, l.effectA, l.effectB);
    case 'FLAG': return flag(stack(set, l.effectA, l.effectB));
    case 'DISPLACE': return displace(set, l.effectA, l.effectB);
    case 'SPHERE': return sphere(set, l.effectA);
  }
}

/** A surface [pad] wider and taller than [b] on each side, for an effect to spill into. */
function padded(b: Surface, pad: number): Surface {
  return makeSurface(b.width + pad * 2, b.height + pad * 2);
}

/** A soft shadow, [distance] down and to the right and [blur] wide. */
function shadow(b: Surface, distance: number, blur: number): Surface {
  const r = Math.max(1, blur);
  const pad = Math.ceil(distance + r * 2);
  const out = padded(b, pad);
  const c = ctx2d(out);
  c.save();
  c.filter = blurFilter(blurSigma(r));
  c.globalAlpha = 0x99 / 255;
  c.drawImage(tintedCopy(b, BLACK), pad + distance, pad + distance);
  c.restore();
  c.drawImage(b, pad, pad);
  return out;
}

/** A glow in the text's own colour, layered thicker the more [intensity]; the letters burn white at the core. */
function neon(b: Surface, color: number, radius: number, intensity: number): Surface {
  const r = Math.max(2, radius * 1.4);
  const pad = Math.ceil(r * 3);
  const out = padded(b, pad);
  const c = ctx2d(out);
  const glowColor = color === WHITE ? BRAND.SKY : color;
  const glow = tintedCopy(b, glowColor);
  // Integer division, as on Android: one glow layer per two steps of intensity.
  const layers = Math.min(6, Math.max(1, 1 + Math.floor(Math.round(intensity) / 2)));
  for (let i = 0; i < layers; i++) {
    c.save();
    c.filter = blurFilter(blurSigma(r * (1 + i * 0.55)));
    c.drawImage(glow, pad, pad);
    c.restore();
  }
  c.drawImage(glow, pad, pad);
  c.save();
  c.globalAlpha = 200 / 255;
  c.drawImage(tintedCopy(b, WHITE), pad, pad);
  c.restore();
  return out;
}

/** The colour channels pulled apart, cyan one way and magenta the other, and the text torn into [cuts] strips. */
function glitchText(b: Surface, split: number, cuts: number): Surface {
  const d = Math.max(1, split * 0.012 * b.width);
  const pad = Math.ceil(d * 3);
  const out = padded(b, pad);
  const c = ctx2d(out);
  c.globalCompositeOperation = 'lighter';
  c.drawImage(tintedCopy(b, 0xff00ffff), pad - d, pad);
  c.drawImage(tintedCopy(b, 0xffff00ff), pad + d, pad);
  c.globalCompositeOperation = 'source-over';
  const n = Math.min(12, Math.max(0, Math.round(cuts)));
  if (n === 0) c.drawImage(b, pad, pad);
  const rng = mulberry32(b.width * 17 + b.height);
  for (let i = 0; i < n; i++) {
    const y0 = Math.floor((b.height * i) / n);
    const y1 = Math.floor((b.height * (i + 1)) / n);
    const shift = i % 2 === 0 ? 0 : (rng() * 2 - 1) * d * 2.5;
    c.drawImage(b, 0, y0, b.width, y1 - y0, pad + shift, pad + y0, b.width, y1 - y0);
  }
  return out;
}

/** The letters pushed back into depth along [angle] degrees, in a darker shade of the text. */
function extrude(b: Surface, color: number, depth: number, angle: number): Surface {
  const steps = Math.min(60, Math.max(1, Math.round(depth)));
  const pad = steps + 2;
  const out = padded(b, pad);
  const c = ctx2d(out);
  const dx = Math.cos((angle * Math.PI) / 180);
  const dy = Math.sin((angle * Math.PI) / 180);
  const dark = tintedCopy(b, CoverPalette.mix(color, BLACK, 0.6));
  for (let i = steps; i >= 1; i--) c.drawImage(dark, pad - dx * i * 0.5, pad - dy * i * 0.5);
  c.drawImage(b, pad, pad);
  return out;
}

/** Fainter copies trailing off [distance] to the lower right. */
function echo(b: Surface, count: number, distance: number): Surface {
  const n = Math.min(8, Math.max(1, Math.round(count)));
  const pad = Math.ceil(distance * n) + 2;
  const out = padded(b, pad);
  const c = ctx2d(out);
  for (let i = n; i >= 1; i--) {
    c.save();
    c.globalAlpha = (1 - i / (n + 1)) * 0.7;
    c.drawImage(b, pad + distance * i, pad + distance * i);
    c.restore();
  }
  c.drawImage(b, pad, pad);
  return out;
}

/** Bent along an arch ([bend] positive curves it up in the middle) and, with [taper], thinner toward its ends. */
function arc(b: Surface, bend: number, taper: number): Surface {
  const cols = 48;
  const sag = (bend / 10) * b.height * 1.6;
  const outH = Math.max(b.height, Math.round(b.height + Math.abs(sag) * 2));
  const middle = (u: number) => outH / 2 - sag * (1 - u * u) + sag * 0.5;
  const scaleAt = (u: number) => 1 - (taper / 10) * 0.55 * u * u;
  const out = makeSurface(b.width, outH);
  warpMesh(ctx2d(out), b, b.width, b.height, cols, 1, (i, j) => {
    const u = (2 * i) / cols - 1;
    const s = scaleAt(u);
    const y = middle(u) + (j === 0 ? -1 : 1) * (b.height / 2) * s;
    return [(b.width * i) / cols, y];
  });
  return out;
}

/** Every column lifted and dropped along a sine: [amplitude] tall, [frequency] tenths of a wave across. */
function verticalWave(b: Surface, amplitude: number, frequency: number): Surface {
  const cols = 64;
  const amp = (amplitude / 100) * b.height * 1.4;
  const outH = Math.round(b.height + amp * 2);
  const out = makeSurface(b.width, outH);
  warpMesh(ctx2d(out), b, b.width, b.height, cols, 1, (i, j) => {
    const u = i / cols;
    const top = amp + amp * Math.sin(u * Math.PI * frequency);
    return [(b.width * i) / cols, top + (j === 0 ? 0 : b.height)];
  });
  return out;
}

/** [count] copies one under another, each [spacing] further on: less than a line apart, so they run together. */
function stack(b: Surface, count: number, spacing: number): Surface {
  const n = Math.min(8, Math.max(1, Math.round(count)));
  const step = Math.min(1.2, Math.max(0.08, spacing / 15));
  const out = makeSurface(b.width, Math.round(b.height * (1 + (n - 1) * step)));
  const c = ctx2d(out);
  for (let i = 0; i < n; i++) c.drawImage(b, 0, i * b.height * step);
  return out;
}

/** Every row carried sideways along a sine, like cloth in a wind. */
function flag(b: Surface): Surface {
  const amp = b.width * 0.06;
  const rows = 48;
  const out = makeSurface(b.width + amp * 2, b.height);
  warpMesh(ctx2d(out), b, b.width, b.height, 1, rows, (i, j) => {
    const dx = amp * Math.sin((j / rows) * TAU * 2.2);
    return [amp + (i === 0 ? 0 : b.width) + dx, (b.height * j) / rows];
  });
  return out;
}

/** Cut into bands, each shifted along by up to [intensity] percent of the width. */
function displace(b: Surface, frequency: number, intensity: number): Surface {
  const slices = Math.min(40, Math.max(3, Math.round(3 + frequency * 4)));
  const maxShift = (b.width * intensity) / 100;
  const pad = Math.ceil(maxShift);
  const out = makeSurface(b.width + pad * 2, b.height);
  const c = ctx2d(out);
  const rng = mulberry32(b.width * 31 + b.height);
  for (let i = 0; i < slices; i++) {
    const y0 = Math.floor((b.height * i) / slices);
    const y1 = Math.floor((b.height * (i + 1)) / slices);
    const shift = pad + (rng() * 2 - 1) * maxShift;
    c.drawImage(b, 0, y0, b.width, y1 - y0, shift, y0, b.width, y1 - y0);
  }
  return out;
}

/** Swollen outward from the middle, as if wrapped round a ball. */
function sphere(b: Surface, intensity: number): Surface {
  const k = Math.min(0.9, Math.max(0.05, (intensity / 10) * 0.7));
  const w2 = Math.round(b.width * (1 + k));
  const h2 = Math.round(b.height * (1 + k));
  const out = makeSurface(w2, h2);
  warpMesh(ctx2d(out), b, b.width, b.height, 20, 20, (i, j) => {
    const u = (i / 20 - 0.5) * 2;
    const v = (j / 20 - 0.5) * 2;
    const r = Math.min(1, Math.hypot(u, v) / Math.SQRT2);
    const gain = 1 + k * (1 - r);
    return [w2 / 2 + (u * b.width * gain) / 2, h2 / 2 + (v * b.height * gain) / 2];
  });
  return out;
}

// ---- Mesh warps: a grid of cells over the source, each cell drawn as two affine triangles ----

/**
 * Draws [src] (srcW by srcH) onto [ctx] through a cols-by-rows grid whose vertices are placed by [dest]. Vertex (i, j)
 * of the source is at (srcW * i / cols, srcH * j / rows).
 */
function warpMesh(
  ctx: Ctx2D, src: CanvasImageSource, srcW: number, srcH: number, cols: number, rows: number,
  dest: (i: number, j: number) => Pt,
): void {
  const from = (i: number, j: number): Pt => [(srcW * i) / cols, (srcH * j) / rows];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    warpTriangle(ctx, src, [from(i, j), from(i + 1, j), from(i, j + 1)], [dest(i, j), dest(i + 1, j), dest(i, j + 1)]);
    warpTriangle(ctx, src, [from(i + 1, j), from(i + 1, j + 1), from(i, j + 1)], [dest(i + 1, j), dest(i + 1, j + 1), dest(i, j + 1)]);
  }
}

/** Maps the source triangle [s] onto the destination triangle [d] with the one affine transform that does it. */
function warpTriangle(ctx: Ctx2D, src: CanvasImageSource, s: readonly [Pt, Pt, Pt], d: readonly [Pt, Pt, Pt]): void {
  const [s0, s1, s2] = s;
  const [d0, d1, d2] = d;
  const e1x = s1[0] - s0[0], e1y = s1[1] - s0[1];
  const e2x = s2[0] - s0[0], e2y = s2[1] - s0[1];
  const det = e1x * e2y - e2x * e1y;
  if (Math.abs(det) < 1e-9) return;
  const f1x = d1[0] - d0[0], f1y = d1[1] - d0[1];
  const f2x = d2[0] - d0[0], f2y = d2[1] - d0[1];
  const a = (f1x * e2y - f2x * e1y) / det;
  const b = (f1y * e2y - f2y * e1y) / det;
  const c = (f2x * e1x - f1x * e2x) / det;
  const dd = (f2y * e1x - f1y * e2x) / det;
  const e = d0[0] - (a * s0[0] + c * s0[1]);
  const f = d0[1] - (b * s0[0] + dd * s0[1]);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(d0[0], d0[1]);
  ctx.lineTo(d1[0], d1[1]);
  ctx.lineTo(d2[0], d2[1]);
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(a, b, c, dd, e, f);
  ctx.drawImage(src, 0, 0);
  ctx.restore();
}
