/**
 * The stickers (CoverStickers.kt), in five looks that each keep to their own palette and way of drawing:
 *
 * - Auden: the app's own: its mark, the DJ's ring, the blend, the star a song is liked with.
 * - Vintage: seventies print: mustard, rust, teal and cream, flat colour and a die-cut edge.
 * - Future: a heads-up display: hairlines and glow in cyan, lime and magenta on the void.
 * - Y2K: chrome and gel: polished metal, glossy bubbles, pastels with a shine.
 * - Graphic: Swiss print: black, off-white and one loud colour, bold and flat.
 *
 * A sticker is drawn in a square from -1 to 1 whose unit is side * 0.15 pixels, so the square is side * 0.3 across
 * (a badge is the shorter rectangle inside it).
 */
import { BRAND, CoverPalette, type StickerGroup, type StickerKind, STICKER_GROUP_OF, type StickerLayer, newStickerLayer } from './design';
import { drawMark, drawRing } from './brand';
import {
  type Ctx2D, type Surface, circlePath, ctx2d, cssColor, linearGradient, rrectPath, setTextFont, shadowed,
} from './surface';

/** Every sticker kind with the look it belongs to, for the picker. */
export const STICKER_KINDS: readonly { readonly kind: StickerKind; readonly group: StickerGroup }[] =
  (Object.keys(STICKER_GROUP_OF) as StickerKind[]).map((kind) => ({ kind, group: STICKER_GROUP_OF[kind] }));

// The stickers' own palettes (CoverStickers.kt).
const MUSTARD = 0xffe3a62f;
const RUST = 0xffc8512a;
const TEAL = 0xff2e6f6a;
const CREAM = 0xfff3e6c8;
const BROWN = 0xff3a2619;
const CYAN = 0xff00e5ff;
const LIME = 0xffc6ff3d;
const MAGENTA = 0xffff2bd6;
const VOID = 0xff07080c;
const BABY = 0xffa8d8ff;
const BUBBLEGUM = 0xffff9ad5;
const LILAC = 0xffc9b6ff;
const ACID = 0xffd4ff3d;
const BLACK = 0xff111111;
const KLEIN = 0xff1f3bff;
const SIGNAL = 0xffff5b1f;
const WHITE = 0xffffffff;

const { INK } = BRAND;
const TAU = Math.PI * 2;
type Pt = readonly [number, number];

/** Height as a share of width, for the box a sticker is laid out in. */
export function stickerAspect(kind: StickerKind): number {
  switch (kind) {
    case 'AUTOMIX': case 'LOSSLESS': case 'SYSTEM': return 0.42;
    case 'BLEND': return 0.62;
    case 'TAPE': return 0.7;
    case 'ARCHES': return 0.6;
    case 'SQUIGGLE': return 0.5;
    case 'PULSE': return 0.62;
    case 'BRACKETS': return 0.75;
    default: return 1;
  }
}

// ---- Shapes ----

const path = (): Path2D => new Path2D();
/** A circle of radius [r] at ([cx], [cy]), as Android's drawCircle and circle take them. */
const circ = (r: number, cx = 0, cy = 0): Path2D => circlePath(cx, cy, r);
/** A rounded rectangle from its edges. */
const rr = (l: number, t: number, r: number, b: number, rad: number): Path2D => rrectPath(l, t, r, b, rad);

/** The ellipse inside the rectangle from (l, t) to (r, b). */
function oval(l: number, t: number, r: number, b: number): Path2D {
  const p = path();
  p.ellipse((l + r) / 2, (t + b) / 2, (r - l) / 2, (b - t) / 2, 0, 0, TAU);
  return p;
}

/** An arc of the ellipse inside (l, t, r, b), from [start] degrees sweeping [sweep] degrees; with [useCenter], a wedge. */
function arcP(l: number, t: number, r: number, b: number, start: number, sweep: number, useCenter = false): Path2D {
  const p = path();
  const cx = (l + r) / 2;
  const cy = (t + b) / 2;
  if (useCenter) p.moveTo(cx, cy);
  p.ellipse(cx, cy, (r - l) / 2, (b - t) / 2, 0, (start * Math.PI) / 180, ((start + sweep) * Math.PI) / 180, sweep < 0);
  if (useCenter) p.closePath();
  return p;
}

/** A straight line from (x0, y0) to (x1, y1). */
function seg(x0: number, y0: number, x1: number, y1: number): Path2D {
  const p = path();
  p.moveTo(x0, y0);
  p.lineTo(x1, y1);
  return p;
}

/** A closed polygon through [points]. */
function polygon(points: readonly Pt[]): Path2D {
  const p = path();
  points.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  p.closePath();
  return p;
}

/** A closed polygon with each corner rounded off by [r] along its edges, as a corner path effect does. */
function roundedPolygon(points: readonly Pt[], r: number): Path2D {
  const p = path();
  const n = points.length;
  const at = (i: number): Pt => points[((i % n) + n) % n] ?? [0, 0];
  for (let i = 0; i < n; i++) {
    const cur = at(i);
    const prev = at(i + n - 1);
    const next = at(i + 1);
    const toPrev = Math.hypot(prev[0] - cur[0], prev[1] - cur[1]) || 1;
    const toNext = Math.hypot(next[0] - cur[0], next[1] - cur[1]) || 1;
    const kp = Math.min(0.5, r / toPrev);
    const kn = Math.min(0.5, r / toNext);
    const a = [cur[0] + (prev[0] - cur[0]) * kp, cur[1] + (prev[1] - cur[1]) * kp];
    const b = [cur[0] + (next[0] - cur[0]) * kn, cur[1] + (next[1] - cur[1]) * kn];
    if (i === 0) p.moveTo(a[0] ?? 0, a[1] ?? 0);
    else p.lineTo(a[0] ?? 0, a[1] ?? 0);
    p.quadraticCurveTo(cur[0], cur[1], b[0] ?? 0, b[1] ?? 0);
  }
  p.closePath();
  return p;
}

/** A star of [points] points, outer and inner radii, with each point rounded by [round] of the way along its sides. */
function star(points: number, outer: number, inner: number, round = 0): Path2D {
  const p = path();
  const n = points * 2;
  const pts: Pt[] = Array.from({ length: n }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  for (let i = 0; i < n; i++) {
    const prev = pts[(i + n - 1) % n] ?? [0, 0];
    const cur = pts[i] ?? [0, 0];
    const next = pts[(i + 1) % n] ?? [0, 0];
    const sx = cur[0] + (prev[0] - cur[0]) * round;
    const sy = cur[1] + (prev[1] - cur[1]) * round;
    const ex = cur[0] + (next[0] - cur[0]) * round;
    const ey = cur[1] + (next[1] - cur[1]) * round;
    if (i === 0) p.moveTo(sx, sy);
    else p.lineTo(sx, sy);
    p.quadraticCurveTo(cur[0], cur[1], ex, ey);
  }
  p.closePath();
  return p;
}

/** A four-pointed glint with concave sides. */
function glint(cx: number, cy: number, r: number): Path2D {
  const p = path();
  p.moveTo(cx, cy - r);
  p.quadraticCurveTo(cx, cy, cx + r, cy);
  p.quadraticCurveTo(cx, cy, cx, cy + r);
  p.quadraticCurveTo(cx, cy, cx - r, cy);
  p.quadraticCurveTo(cx, cy, cx, cy - r);
  p.closePath();
  return p;
}

// ---- Paint ----

/** Fills [p] with a colour (its alpha scaled by [alpha]) or a gradient. */
function fillP(c: Ctx2D, p: Path2D, paint: number | CanvasGradient, alpha = 1): void {
  c.fillStyle = typeof paint === 'number' ? cssColor(paint, alpha) : paint;
  c.fill(p);
}

/** Strokes [p] in [color] at [width], with round joins and the given cap (round unless said). */
function strokeP(c: Ctx2D, p: Path2D, color: number, width: number, cap: CanvasLineCap = 'round'): void {
  c.strokeStyle = cssColor(color);
  c.lineWidth = width;
  c.lineCap = cap;
  c.lineJoin = 'round';
  c.setLineDash([]);
  c.stroke(p);
}

/** The white edge a sticker is cut out with, and its shadow on the cover, round [p]. */
function dieCut(c: Ctx2D, p: Path2D, dev: number, edge = 0.16): void {
  shadowed(c, 0.12, 0, 0.05, 0x55000000, dev, () => fillP(c, p, WHITE));
  strokeP(c, p, WHITE, edge * 2);
}

/** A linear gradient from (x0, y0) to (x1, y1) through [colors], evenly spread. */
const linearS = (c: Ctx2D, x0: number, y0: number, x1: number, y1: number, colors: number[]): CanvasGradient =>
  linearGradient(c, x0, y0, x1, y1, colors);

/** Polished metal, banded light and shade, from [top] to [bottom]. */
const chrome = (c: Ctx2D, top: number, bottom: number): CanvasGradient => linearGradient(
  c, 0, top, 0, bottom,
  [0xffffffff, 0xffb9bec7, 0xff5e6470, 0xffe8ebf0, 0xff8a909b],
  [0, 0.38, 0.5, 0.62, 1],
);

/** Text set in the sticker's type: centred on ([x], [y]) unless it says otherwise, with a little room between letters. */
function glyphs(
  c: Ctx2D, s: string, x: number, y: number, size: number, color: number,
  o: { mono?: boolean; weight?: number; align?: CanvasTextAlign } = {},
): void {
  setTextFont(c, o.weight ?? 900, size, 0.08, o.mono ?? false);
  c.textAlign = o.align ?? 'center';
  c.textBaseline = 'middle';
  c.fillStyle = cssColor(color);
  c.fillText(s, x, y);
}

// ---- Drawing ----

/** Draws [layer] centred on the origin of [ctx], which the caller has moved, turned and scaled to the layer's place. */
export function drawSticker(ctx: Ctx2D, layer: StickerLayer, side: number): void {
  const k = side * 0.15;
  ctx.save();
  ctx.scale(k, k);
  // Shadows are drawn in device pixels: one unit is k times the layer's own scale.
  drawKind(ctx, layer.sticker, k * layer.scale);
  ctx.restore();
}

/** Draws one sticker kind in its unit square; [dev] is how many device pixels a unit is, for the shadows. */
function drawKind(c: Ctx2D, kind: StickerKind, dev: number): void {
  c.save();
  switch (kind) {
    // ---- Auden ----
    case 'LOGO': {
      const tile = rr(-0.92, -0.92, 0.92, 0.92, 0.4);
      dieCut(c, tile, dev, 0.08);
      fillP(c, tile, linearS(c, 0, -1, 0, 1, [0xff2a2b31, INK]));
      drawMark(c, 0, 0, 1.45, WHITE);
      break;
    }
    case 'RING': {
      fillP(c, circ(0.98), INK);
      drawRing(c, 0, 0, 1.3, 72, [BRAND.SKY, BRAND.VIOLET, BRAND.ROSE, BRAND.CORAL, BRAND.SUN, BRAND.MINT, BRAND.SKY]);
      drawMark(c, 0, 0, 0.8, WHITE);
      break;
    }
    case 'BLEND': {
      fillP(c, circ(0.6, -0.38), BRAND.CORAL);
      c.globalCompositeOperation = 'screen';
      fillP(c, circ(0.6, 0.38), BRAND.SKY);
      c.globalCompositeOperation = 'source-over';
      break;
    }
    case 'STAR': {
      const s = star(5, 0.95, 0.45, 0.25);
      dieCut(c, s, dev);
      fillP(c, s, BRAND.CORAL);
      const glint0 = path();
      glint0.moveTo(-0.3, -0.2);
      glint0.quadraticCurveTo(-0.12, -0.58, 0.02, -0.64);
      strokeP(c, glint0, 0x99ffffff, 0.07);
      break;
    }
    case 'AUTOMIX': {
      fillP(c, rr(-1, -0.42, 1, 0.42, 0.42), INK);
      const a = path();
      a.moveTo(-0.82, 0.18);
      a.bezierCurveTo(-0.65, 0.18, -0.6, -0.18, -0.43, -0.18);
      strokeP(c, a, BRAND.CORAL, 0.07);
      const b = path();
      b.moveTo(-0.82, -0.18);
      b.bezierCurveTo(-0.65, -0.18, -0.6, 0.18, -0.43, 0.18);
      strokeP(c, b, BRAND.SKY, 0.07);
      glyphs(c, 'AUTOMIX', 0.2, 0, 0.26, WHITE);
      break;
    }
    case 'LOSSLESS': {
      fillP(c, rr(-1, -0.42, 1, 0.42, 0.14), INK);
      strokeP(c, rr(-0.965, -0.385, 0.965, 0.385, 0.12), BRAND.SUN, 0.045);
      fillP(c, glint(-0.76, 0, 0.17), BRAND.SUN);
      glyphs(c, 'LOSSLESS', 0.08, 0, 0.27, BRAND.SUN);
      break;
    }
    case 'DJ': {
      const tile = rr(-0.9, -0.9, 0.9, 0.9, 0.45);
      dieCut(c, tile, dev, 0.08);
      fillP(c, tile, INK);
      drawRing(c, 0, 0, 1.08, 60, [BRAND.CORAL, BRAND.ROSE, BRAND.VIOLET, BRAND.CORAL]);
      glyphs(c, 'DJ', 0, 0, 0.5, WHITE);
      break;
    }

    // ---- Vintage ----
    case 'RETRO_SUN': {
      dieCut(c, circ(0.95), dev);
      fillP(c, circ(0.95), CREAM);
      // The sun sliced by bands that widen toward its foot, top mustard, bottom rust.
      c.save();
      c.clip(circ(0.72, 0, 0.05));
      const bands = 7;
      for (let i = 0; i < bands; i++) {
        const y0 = -0.67 + i * (1.44 / bands);
        const gap = 0.015 + i * 0.022;
        c.fillStyle = cssColor(CoverPalette.mix(MUSTARD, RUST, i / (bands - 1)));
        c.fillRect(-1, y0 + gap, 2, 1.44 / bands - gap);
      }
      c.restore();
      break;
    }
    case 'ARCHES': {
      const colors = [BROWN, RUST, MUSTARD, TEAL];
      const outline = path();
      outline.ellipse(0, 0.4, 1, 1, 0, Math.PI, 2 * Math.PI);
      outline.lineTo(1, 0.4);
      outline.lineTo(-1, 0.4);
      outline.closePath();
      dieCut(c, outline, dev, 0.1);
      colors.forEach((color, i) => {
        const r = 1 - i * 0.22;
        fillP(c, arcP(-r, 0.4 - r, r, 0.4 + r, 180, 180, true), color);
      });
      fillP(c, arcP(-0.12, 0.28, 0.12, 0.52, 180, 180, true), CREAM);
      break;
    }
    case 'HIFI': {
      const scallop = path();
      const n = 22;
      for (let i = 0; i <= n * 4; i++) {
        const a = (TAU * i) / (n * 4);
        const r = 0.9 + 0.06 * Math.cos(a * n);
        if (i === 0) scallop.moveTo(r * Math.cos(a), r * Math.sin(a));
        else scallop.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
      scallop.closePath();
      dieCut(c, scallop, dev, 0.08);
      fillP(c, scallop, CREAM);
      strokeP(c, scallop, BROWN, 0.05);
      strokeP(c, circ(0.7), BROWN, 0.025);
      glyphs(c, 'HI-FI', 0, -0.06, 0.46, RUST);
      glyphs(c, 'STEREO SOUND', 0, 0.36, 0.13, TEAL, { weight: 800 });
      glyphs(c, '★ ★ ★', 0, -0.48, 0.13, MUSTARD);
      break;
    }
    case 'RECORD': {
      dieCut(c, circ(0.97), dev, 0.06);
      fillP(c, circ(0.97), BROWN);
      for (const r of [0.88, 0.8, 0.72, 0.64, 0.56]) strokeP(c, circ(r), 0x22000000, 0.03);
      fillP(c, circ(0.38), MUSTARD);
      fillP(c, rr(-0.38, -0.06, 0.38, 0.06, 0), RUST, 220 / 255);
      fillP(c, circ(0.05), BROWN);
      strokeP(c, arcP(-0.85, -0.85, 0.85, 0.85, 200, 50), 0x40ffffff, 0.05);
      break;
    }
    case 'TAPE': {
      const body = rr(-1, -0.7, 1, 0.7, 0.12);
      dieCut(c, body, dev, 0.08);
      fillP(c, body, CREAM);
      fillP(c, rr(-0.9, -0.6, 0.9, -0.18, 0.06), RUST);
      fillP(c, rr(-0.9, -0.18, 0.9, -0.1, 0), MUSTARD);
      glyphs(c, 'C-60', 0.72, -0.39, 0.16, CREAM, { align: 'right' });
      fillP(c, rr(-0.58, 0.02, 0.58, 0.5, 0.22), TEAL);
      fillP(c, circ(0.14, -0.3, 0.26), CREAM);
      fillP(c, circ(0.14, 0.3, 0.26), CREAM);
      break;
    }
    case 'ATOMIC': {
      const arms = 8;
      for (let i = 0; i < arms; i++) {
        const a = (TAU * i) / arms + 0.2;
        const r = i % 2 === 0 ? 0.95 : 0.68;
        strokeP(c, seg(0, 0, r * Math.cos(a), r * Math.sin(a)), BROWN, 0.06);
        const even = i % 2 === 0;
        fillP(c, circ(even ? 0.12 : 0.08, r * Math.cos(a), r * Math.sin(a)), even ? RUST : TEAL);
      }
      fillP(c, circ(0.18), MUSTARD);
      break;
    }

    // ---- Future ----
    case 'HUD': {
      strokeP(c, circ(0.92), CYAN, 0.025);
      strokeP(c, arcP(-0.78, -0.78, 0.78, 0.78, -40, 110), CYAN, 0.07);
      strokeP(c, arcP(-0.78, -0.78, 0.78, 0.78, 150, 60), MAGENTA, 0.07);
      strokeP(c, circ(0.55), 0x8800e5ff, 0.02);
      for (let i = 0; i < 48; i++) {
        const a = (TAU * i) / 48;
        const inner = i % 6 === 0 ? 0.82 : 0.87;
        strokeP(c, seg(inner * Math.cos(a), inner * Math.sin(a), 0.92 * Math.cos(a), 0.92 * Math.sin(a)), CYAN, 0.018);
      }
      strokeP(c, seg(-0.3, 0, -0.08, 0), CYAN, 0.025);
      strokeP(c, seg(0.08, 0, 0.3, 0), CYAN, 0.025);
      strokeP(c, seg(0, -0.3, 0, -0.08), CYAN, 0.025);
      strokeP(c, seg(0, 0.08, 0, 0.3), CYAN, 0.025);
      glyphs(c, 'LOCK', 0, 0.7, 0.1, CYAN, { mono: true, weight: 700 });
      break;
    }
    case 'WIREFRAME': {
      shadowed(c, 0.06, 0, 0, CYAN, dev, () => {
        strokeP(c, circ(0.9), CYAN, 0.025);
        for (let k = 1; k <= 4; k++) {
          const color = CoverPalette.mix(CYAN, MAGENTA, k / 5);
          const ry = (0.9 * k) / 5;
          strokeP(c, oval(-0.9, -ry, 0.9, ry), color, 0.025);
          const rx = (0.9 * k) / 5;
          strokeP(c, oval(-rx, -0.9, rx, 0.9), color, 0.025);
        }
      });
      break;
    }
    case 'PULSE': {
      fillP(c, rr(-1, -0.62, 1, 0.62, 0.12), VOID);
      for (let x = -0.9; x < 1; x += 0.2) strokeP(c, seg(x, -0.6, x, 0.6), 0x2200e5ff, 0.012);
      for (let y = -0.5; y < 0.6; y += 0.2) strokeP(c, seg(-1, y, 1, y), 0x2200e5ff, 0.012);
      // The trace: a heartbeat, flat, spiking up and down, flat again.
      const trace = path();
      trace.moveTo(-0.9, 0.1);
      for (const [x, y] of [[-0.45, 0.1], [-0.32, -0.15], [-0.18, 0.42], [-0.02, -0.48], [0.12, 0.24], [0.24, 0.1], [0.9, 0.1]] as const) {
        trace.lineTo(x, y);
      }
      shadowed(c, 0.08, 0, 0, LIME, dev, () => strokeP(c, trace, LIME, 0.05));
      glyphs(c, '120 BPM', 0.86, -0.46, 0.11, LIME, { mono: true, weight: 700, align: 'right' });
      break;
    }
    case 'GRID_FLOOR': {
      c.save();
      c.clip(rr(-0.95, -0.95, 0.95, 0.95, 0.18));
      c.fillStyle = linearS(c, 0, -1, 0, 0, [0xff140326, 0xff3a0a4a]);
      c.fillRect(-1.5, -1.5, 3, 3);
      // A setting sun on the horizon, cut by scan lines.
      c.save();
      c.clip(rr(-1, -1, 1, 0.02, 0));
      fillP(c, circ(0.5, 0, 0.02), linearS(c, 0, -0.5, 0, 0, [0xffffd34d, MAGENTA]));
      for (let i = 0; i < 5; i++) {
        c.fillStyle = cssColor(0xff3a0a4a);
        c.fillRect(-0.6, -0.02 - i * 0.09, 1.2, 0.02);
      }
      c.restore();
      fillP(c, rr(-1, 0.02, 1, 1, 0), VOID);
      shadowed(c, 0.05, 0, 0, MAGENTA, dev, () => {
        for (let i = -6; i <= 6; i++) strokeP(c, seg(i * 0.08, 0.02, i * 0.5, 1), MAGENTA, 0.022);
        let y = 0.06;
        let step = 0.04;
        while (y < 1) {
          strokeP(c, seg(-1, y, 1, y), MAGENTA, 0.022);
          y += step;
          step *= 1.45;
        }
      });
      c.restore();
      break;
    }
    case 'SYSTEM': {
      fillP(c, rr(-1, -0.42, 1, 0.42, 0), VOID);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        strokeP(c, seg(sx * 0.98, sy * 0.4, sx * 0.98 - sx * 0.16, sy * 0.4), LIME, 0.04, 'butt');
        strokeP(c, seg(sx * 0.98, sy * 0.4, sx * 0.98, sy * 0.4 - sy * 0.16), LIME, 0.04, 'butt');
      }
      glyphs(c, 'SYS//AUDEN', 0, 0, 0.22, LIME, { mono: true, weight: 700 });
      break;
    }
    case 'BRACKETS': {
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        strokeP(c, seg(sx * 0.95, sy * 0.7, sx * 0.65, sy * 0.7), WHITE, 0.05, 'square');
        strokeP(c, seg(sx * 0.95, sy * 0.7, sx * 0.95, sy * 0.42), WHITE, 0.05, 'square');
      }
      fillP(c, circ(0.07, -0.62, -0.42), 0xffff2d2d);
      glyphs(c, 'REC', -0.48, -0.42, 0.14, WHITE, { mono: true, weight: 700, align: 'left' });
      glyphs(c, '00:03:21', 0.72, 0.46, 0.11, WHITE, { mono: true, weight: 700, align: 'right' });
      break;
    }

    // ---- Y2K ----
    case 'CHROME_STAR': {
      const s = star(4, 1, 0.3, 0.12);
      fillP(c, s, chrome(c, -1, 1));
      strokeP(c, s, 0x66ffffff, 0.03);
      fillP(c, glint(0.55, -0.6, 0.18), WHITE);
      break;
    }
    case 'BUBBLES': {
      const bubble = (x: number, y: number, r: number, tint: number) => {
        const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x - r * 0.3, y - r * 0.3, r * 1.3);
        g.addColorStop(0, cssColor(0x22ffffff));
        g.addColorStop(1, cssColor((0x88000000 | (tint & 0xffffff)) >>> 0));
        fillP(c, circ(r, x, y), g);
        strokeP(c, circ(r, x, y), 0xaaffffff, r * 0.05);
        fillP(c, oval(x - r * 0.55, y - r * 0.7, x - r * 0.05, y - r * 0.35), 0xccffffff);
      };
      bubble(-0.3, 0.15, 0.62, BABY);
      bubble(0.48, -0.42, 0.42, BUBBLEGUM);
      bubble(0.55, 0.55, 0.3, LILAC);
      break;
    }
    case 'BUTTERFLY': {
      const wing = (sx: number) => {
        const upper = path();
        upper.moveTo(0, -0.05);
        upper.bezierCurveTo(sx * 0.4, -1.0, sx * 1.05, -0.75, sx * 0.85, -0.15);
        upper.bezierCurveTo(sx * 0.7, 0.05, sx * 0.25, 0.05, 0, -0.05);
        upper.closePath();
        const lower = path();
        lower.moveTo(0, 0.02);
        lower.bezierCurveTo(sx * 0.6, 0.05, sx * 0.8, 0.7, sx * 0.35, 0.75);
        lower.bezierCurveTo(sx * 0.1, 0.78, 0, 0.4, 0, 0.02);
        lower.closePath();
        const paint = linearS(c, 0, -0.9, sx * 0.9, 0.7, [LILAC, BABY, BUBBLEGUM]);
        fillP(c, upper, paint);
        fillP(c, lower, paint);
        strokeP(c, upper, 0xaaffffff, 0.03);
        strokeP(c, lower, 0xaaffffff, 0.03);
        fillP(c, circ(0.08, sx * 0.55, -0.45), 0xccffffff);
      };
      wing(-1);
      wing(1);
      fillP(c, rr(-0.05, -0.4, 0.05, 0.6, 0.05), 0xff3b3350);
      strokeP(c, seg(0, -0.38, -0.18, -0.7), 0xff3b3350, 0.025);
      strokeP(c, seg(0, -0.38, 0.18, -0.7), 0xff3b3350, 0.025);
      break;
    }
    case 'FLIP_PHONE': {
      const body = rr(-0.5, -0.95, 0.5, 0.95, 0.18);
      dieCut(c, body, dev, 0.08);
      fillP(c, body, chrome(c, -0.95, 0.95));
      fillP(c, rr(-0.38, -0.8, 0.38, -0.12, 0.06), linearS(c, 0, -0.8, 0, -0.12, [0xff7fd1ff, 0xff2e6ce6]));
      glyphs(c, '♪ AUDEN', 0, -0.46, 0.12, WHITE, { weight: 800 });
      for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++) {
        fillP(c, rr(-0.3 + col * 0.22, 0.02 + row * 0.21, -0.14 + col * 0.22, 0.15 + row * 0.21, 0.04), 0xff4a505b);
      }
      break;
    }
    case 'SMILEY': {
      dieCut(c, circ(0.92), dev);
      fillP(c, circ(0.92), ACID);
      fillP(c, oval(-0.4, -0.45, -0.2, -0.05), BLACK);
      fillP(c, oval(0.2, -0.45, 0.4, -0.05), BLACK);
      strokeP(c, arcP(-0.55, -0.3, 0.55, 0.6, 25, 130), BLACK, 0.1);
      break;
    }

    // ---- Graphic ----
    case 'ASTERISK': {
      for (let i = 0; i < 3; i++) {
        const a = (Math.PI * i) / 3 + Math.PI / 2;
        strokeP(c, seg(-0.78 * Math.cos(a), -0.78 * Math.sin(a), 0.78 * Math.cos(a), 0.78 * Math.sin(a)), BLACK, 0.36);
      }
      break;
    }
    case 'SQUIGGLE': {
      const p = path();
      p.moveTo(-0.9, 0);
      for (let i = 0; i < 4; i++) {
        const x = -0.9 + i * 0.45;
        const up = i % 2 === 0;
        p.quadraticCurveTo(x + 0.11, up ? -0.5 : 0.5, x + 0.225, 0);
        p.quadraticCurveTo(x + 0.34, up ? 0.5 : -0.5, x + 0.45, 0);
      }
      strokeP(c, p, SIGNAL, 0.2);
      break;
    }
    case 'HALVES': {
      fillP(c, arcP(-0.85, -0.95, 0.85, 0.75, 180, 180, true), KLEIN);
      fillP(c, arcP(-0.85, -0.75, 0.85, 0.95, 0, 180, true), SIGNAL);
      break;
    }
    case 'FLOWER': {
      for (let i = 0; i < 6; i++) {
        const a = (TAU * i) / 6;
        fillP(c, circ(0.38, 0.48 * Math.cos(a), 0.48 * Math.sin(a)), SIGNAL);
      }
      fillP(c, circ(0.32), BLACK);
      break;
    }
    case 'ARROW': {
      const shaft = path();
      shaft.moveTo(-0.8, 0.6);
      shaft.bezierCurveTo(-0.6, -0.3, 0.1, -0.55, 0.6, -0.45);
      strokeP(c, shaft, BLACK, 0.2);
      fillP(c, roundedPolygon([[0.35, -0.82], [0.92, -0.42], [0.38, -0.06]], 0.06), BLACK);
      break;
    }
    case 'BOLT': {
      const bolt = polygon([[0.22, -1], [-0.58, 0.12], [-0.05, 0.12], [-0.28, 1], [0.62, -0.18], [0.08, -0.18]]);
      fillP(c, bolt, SIGNAL);
      strokeP(c, bolt, BLACK, 0.07);
      break;
    }
    default: {
      const unreachable: never = kind;
      void unreachable;
    }
  }
  c.restore();
}

/** A sticker drawn in a [surface] of its own, for the picker: centred, and about 90 per cent of the surface across. */
export function drawStickerPreview(surface: Surface, kind: StickerKind): void {
  const c = ctx2d(surface);
  const side = Math.min(surface.width, surface.height);
  c.clearRect(0, 0, surface.width, surface.height);
  c.save();
  c.translate(surface.width / 2, surface.height / 2);
  // The square is 2 units across and a unit is side * 0.15, so a side of 3 * the surface's edge gives 0.9 of it.
  drawSticker(c, newStickerLayer(0, kind), side * 3);
  c.restore();
}
