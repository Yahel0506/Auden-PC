/**
 * The plates a playlist's name is set on (CoverLabels.kt). Each is its own small design (a ticket with a stub, a tape's
 * paper label, a neon sign, an on-air light) and carries Auden with it: the mark, the ring's colours, a second line with
 * the year or the song count. Everything is drawn from the title and the size of the cover, so it fits any name.
 *
 * Sizes are in pixels of a cover [side] wide: u = side * 0.06 is the unit the plates are laid out in.
 */
import { BRAND, type LabelLayer, type LabelStyle, newLabelLayer } from './design';
import { drawBars, drawMark, drawRing } from './brand';
import {
  type Ctx2D, type Surface, circlePath, ctx2d, cssColor, linearGradient, makeSurface, rrectPath, setTextFont, shadowed,
} from './surface';

export { LABEL_STYLES } from './design';

const INK = BRAND.INK;
const PAPER = BRAND.PAPER;
const WHITE = 0xffffffff;

interface Box {
  /** Width and height of the plate. */
  w: number;
  h: number;
  /** The layout unit. */
  u: number;
  /** The title, fitted to the cover: ellipsised where it is too long. */
  title: string;
}

/** The title's size, in units: the plates that set it larger or smaller than the usual 1.2. */
function titleUnits(style: LabelStyle): number {
  if (style === 'TICKET') return 1.25;
  if (style === 'CASSETTE') return 1.3;
  return 1.2;
}

/** A context to measure text on: the same font setting the plates are drawn with. */
const measurer = (): Ctx2D => ctx2d(makeSurface(1, 1));

/** How wide [s] is at [px], in [weight] and [spacingEm]. */
function advance(m: Ctx2D, s: string, px: number, weight: number, spacingEm = 0): number {
  setTextFont(m, weight, px, spacingEm);
  return m.measureText(s).width;
}

/** How wide a small line of [s] is, at [size] units. */
function smallWidth(m: Ctx2D, s: string, u: number, size: number, weight = 700): number {
  return advance(m, s, u * size, weight, 0.18);
}

/** [text] as it fits in [max] pixels at [px] (a single line, ended with an ellipsis when it must be). */
function fitted(m: Ctx2D, text: string, px: number, max: number): string {
  const s = text.replace(/\s*\n\s*/g, ' ');
  if (s.trim() === '') return ' ';
  if (advance(m, s, px, 800) <= max) return s;
  let n = s.length;
  while (n > 0 && advance(m, `${s.slice(0, n)}…`, px, 800) > max) n--;
  return `${s.slice(0, n)}…`;
}

/** The width of the on-air badge: its dot, its word and the gap round them. */
function onAirWidth(m: Ctx2D, u: number): number {
  return 1.4 * u + smallWidth(m, 'ON AIR', u, 0.62, 900) + 0.6 * u;
}

const year = (): string => String(new Date().getFullYear());

function boxOf(l: LabelLayer, side: number): Box {
  const u = side * 0.06;
  const px = titleUnits(l.style) * u;
  const m = measurer();
  const title = fitted(m, l.text, px, side * 0.54);
  const tw = advance(m, title, px, 800);
  const sw = (s: string, size: number, weight = 700) => smallWidth(m, s, u, size, weight);
  // Every plate is as wide as the widest thing on it, small lines included, so nothing runs off its edge.
  let w: number;
  let h: number;
  switch (l.style) {
    case 'GLASS':
      w = (0.9 + 2.2 + 0.7) * u + tw + 1.1 * u;
      h = 2.6 * u;
      break;
    case 'TICKET':
      w = 2.2 * u + Math.max(tw, sw('AUDEN  ·  PLAYLIST', 0.42), 4.6 * u) + 3.4 * u;
      h = 3.9 * u;
      break;
    case 'SLEEVE':
      w = 4.3 * u + Math.max(tw, sw(`AUDEN  ·  ${year()}`, 0.42), 4 * u) + 1.1 * u;
      h = 3.5 * u;
      break;
    case 'CASSETTE':
      w = Math.max(7.6 * u, tw + 2.2 * u, sw('SIDE A', 0.5) + sw('AUDEN  C-60', 0.5) + 2.6 * u);
      h = 4.8 * u;
      break;
    case 'NEON':
      w = Math.max(tw, sw('A U D E N', 0.4)) + 2.8 * u;
      h = 3.7 * u;
      break;
    case 'ONAIR':
      w = 0.7 * u + onAirWidth(m, u) + 0.8 * u + tw + 1.0 * u + 1.6 * u;
      h = 2.8 * u;
      break;
    case 'NOWPLAYING':
      w = 3.7 * u + Math.max(tw, sw('NOW PLAYING', 0.4), 4.6 * u) + 0.9 * u;
      h = 3.6 * u;
      break;
    case 'CHROME':
      w = tw + 4.2 * u;
      h = 3.1 * u;
      break;
    case 'STAMP':
      w = Math.max(tw, sw('AUDEN  SELECTS', 0.38, 800)) + 2.8 * u;
      h = 3.4 * u;
      break;
    case 'LED':
      w = tw + 3.8 * u;
      h = 3.3 * u;
      break;
  }
  return { w, h, u, title };
}

/** The width and height of the plate [l] is drawn at, in pixels of a cover [side] wide. */
export function labelSize(l: LabelLayer, side: number): [number, number] {
  const b = boxOf(l, side);
  return [b.w, b.h];
}

/** A straight line from (x0, y0) to (x1, y1), as a path. */
function segment(x0: number, y0: number, x1: number, y1: number): Path2D {
  const p = new Path2D();
  p.moveTo(x0, y0);
  p.lineTo(x1, y1);
  return p;
}

/** The outline of a ticket: a rounded body with a half-circle notch cut into its top and bottom edges at [sx]. */
function ticketPath(l: number, t: number, r: number, b: number, rad: number, sx: number, R: number): Path2D {
  const p = new Path2D();
  p.moveTo(l + rad, t);
  p.lineTo(sx - R, t);
  p.arc(sx, t, R, Math.PI, 0, true);
  p.lineTo(r - rad, t);
  p.arcTo(r, t, r, t + rad, rad);
  p.lineTo(r, b - rad);
  p.arcTo(r, b, r - rad, b, rad);
  p.lineTo(sx + R, b);
  p.arc(sx, b, R, 0, Math.PI, true);
  p.lineTo(l + rad, b);
  p.arcTo(l, b, l, b - rad, rad);
  p.lineTo(l, t + rad);
  p.arcTo(l, t, l + rad, t, rad);
  p.closePath();
  return p;
}

/**
 * Draws [layer] centred on the origin of [ctx]. The caller has already moved, turned and scaled the context to the
 * layer's place, so the plate is drawn in its own units; [side] is the cover's edge in pixels.
 */
export function drawLabel(ctx: Ctx2D, layer: LabelLayer, side: number): void {
  const c = ctx;
  const b = boxOf(layer, side);
  const { u, w, h } = b;
  const left = -w / 2;
  const top = -h / 2;
  const right = left + w;
  const bottom = top + h;
  const k = layer.scale;
  const rect = (rad: number) => rrectPath(left, top, right, bottom, rad);

  const fill = (path: Path2D, color: number) => {
    c.fillStyle = cssColor(color);
    c.fill(path);
  };
  const stroke = (path: Path2D, color: number, width: number, dash: number[] = []) => {
    c.strokeStyle = cssColor(color);
    c.lineWidth = width;
    c.lineCap = 'butt';
    c.lineJoin = 'miter';
    c.setLineDash(dash);
    c.stroke(path);
  };
  const title = (x: number, y: number, color: number, align: CanvasTextAlign = 'left') => {
    setTextFont(c, 800, titleUnits(layer.style) * u);
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillStyle = cssColor(color);
    c.fillText(b.title, x, y);
  };
  const small = (s: string, x: number, y: number, color: number, size = 0.42, align: CanvasTextAlign = 'left', weight = 700) => {
    setTextFont(c, weight, u * size, 0.18);
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillStyle = cssColor(color);
    c.fillText(s, x, y);
  };

  c.save();
  switch (layer.style) {
    case 'GLASS': {
      shadowed(c, u * 0.6, 0, u * 0.2, 0x44000000, k, () => fill(rect(h / 2), 0xeeffffff));
      stroke(rrectPath(left + u * 0.05, top + u * 0.05, right - u * 0.05, bottom - u * 0.05, h / 2), 0x33000000, u * 0.06);
      drawMark(c, left + 0.9 * u + 1.1 * u, 0, 2.2 * u, INK);
      title(left + (0.9 + 2.2 + 0.7) * u, 0, INK);
      break;
    }
    case 'TICKET': {
      const stubX = right - 3.4 * u;
      const body = ticketPath(left, top, right, bottom, u * 0.5, stubX, u * 0.42);
      shadowed(c, u * 0.5, 0, u * 0.2, 0x44000000, k, () => fill(body, 0xfffff1cc));
      // The perforation the stub tears off along.
      stroke(segment(stubX, top + u * 0.7, stubX, bottom - u * 0.7), 0x55000000, u * 0.08, [u * 0.3, u * 0.25]);
      small('AUDEN  ·  PLAYLIST', left + 1.1 * u, top + 0.95 * u, 0x99000000);
      title(left + 1.1 * u, 0.15 * u, INK);
      small(year(), left + 1.1 * u, bottom - 0.8 * u, 0x88000000, 0.4);
      drawMark(c, right - 1.7 * u - 0.1 * u, -0.3 * u, 1.9 * u, INK);
      small(layer.extra.trim() === '' ? '♪' : layer.extra, right - 1.7 * u, bottom - 0.85 * u, INK, 0.55, 'center', 800);
      break;
    }
    case 'SLEEVE': {
      shadowed(c, u * 0.7, 0, u * 0.25, 0x55000000, k, () => fill(rect(u * 0.7), 0xf2141418));
      // The cover art: pools of Auden's colours on ink, clipped to a square with rounded corners.
      const sl = left + 0.8 * u;
      const st = -1.35 * u;
      const sr = sl + 2.7 * u;
      const sb = 1.35 * u;
      c.save();
      c.clip(rrectPath(sl, st, sr, sb, u * 0.45));
      fill(rrectPath(sl, st, sr, sb, 0), INK);
      const pw = sr - sl;
      const pool = (x: number, y: number, s: number, color: number) => {
        const g = c.createRadialGradient(x, y, 0, x, y, s);
        g.addColorStop(0, cssColor(color));
        g.addColorStop(1, cssColor(color, 0));
        c.fillStyle = g;
        c.fill(circlePath(x, y, s));
      };
      pool(sl + pw * 0.2, st + pw * 0.25, pw * 0.8, BRAND.CORAL);
      pool(sr - pw * 0.1, st + pw * 0.3, pw * 0.7, BRAND.VIOLET);
      pool(sl + pw * 0.6, sb, pw * 0.75, BRAND.SKY);
      c.restore();
      drawMark(c, (sl + sr) / 2, 0, 2.0 * u, WHITE);
      const x = sr + 0.8 * u;
      title(x, -0.35 * u, WHITE);
      small(`AUDEN  ·  ${year()}`, x, 0.95 * u, 0x99ffffff, 0.42);
      break;
    }
    case 'CASSETTE': {
      shadowed(c, u * 0.5, 0, u * 0.2, 0x44000000, k, () => fill(rect(u * 0.55), PAPER));
      // The coloured label band along the top, with its two lines of type.
      const band = rrectPath(left + 0.3 * u, top + 0.3 * u, right - 0.3 * u, top + 1.5 * u, u * 0.35);
      fill(band, BRAND.CORAL);
      const bandY = top + 0.9 * u;
      small('SIDE A', left + 0.9 * u, bandY, WHITE, 0.5);
      small('AUDEN  C-60', right - 0.9 * u, bandY, WHITE, 0.5, 'right');
      stroke(segment(left + 0.8 * u, top + 3.05 * u, right - 0.8 * u, top + 3.05 * u), 0x33000000, u * 0.05);
      title(0, top + 2.3 * u, INK, 'center');
      // The window the tape shows through, with its two reels.
      const wl = -1.9 * u;
      const wr = 1.9 * u;
      const wt = bottom - 1.45 * u;
      const wb = bottom - 0.3 * u;
      const wy = (wt + wb) / 2;
      fill(rrectPath(wl, wt, wr, wb, u * 0.5), 0xff1b1b1f);
      fill(circlePath(wl + 0.85 * u, wy, 0.38 * u), PAPER);
      fill(circlePath(wr - 0.85 * u, wy, 0.38 * u), PAPER);
      break;
    }
    case 'NEON': {
      fill(rect(u * 0.9), 0xff08080c);
      // The tube: a rounded loop of rose light.
      shadowed(c, u * 0.7, 0, 0, BRAND.ROSE, k, () =>
        stroke(rrectPath(left + u * 0.35, top + u * 0.35, right - u * 0.35, bottom - u * 0.35, u * 0.6), BRAND.ROSE, u * 0.16));
      small('A U D E N', 0, top + 0.95 * u, 0xaaffffff, 0.4, 'center');
      shadowed(c, u * 0.7, 0, 0, BRAND.SKY, k, () => {
        setTextFont(c, 800, titleUnits(layer.style) * u);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = cssColor(WHITE);
        c.fillText(b.title, 0, 0.55 * u);
      });
      break;
    }
    case 'ONAIR': {
      shadowed(c, u * 0.6, 0, u * 0.2, 0x55000000, k, () => fill(rect(u * 0.7), 0xff111114));
      const badgeW = onAirWidth(measurer(), u);
      const bl = left + 0.7 * u;
      const br = bl + badgeW;
      fill(rrectPath(bl, -0.85 * u, br, 0.85 * u, u * 0.85), 0xffe5231b);
      fill(circlePath(bl + 0.85 * u, 0, 0.28 * u), WHITE);
      small('ON AIR', bl + 1.4 * u, 0, WHITE, 0.62, 'left', 900);
      title(br + 0.8 * u, 0, WHITE);
      drawBars(c, left + w - 2.3 * u, 0.9 * u, 1.6 * u, 1.8 * u, 4, BRAND.MINT);
      break;
    }
    case 'NOWPLAYING': {
      shadowed(c, u * 0.7, 0, u * 0.25, 0x55000000, k, () => fill(rect(u * 0.95), 0xf21c1c21));
      // The record's art: a ring of colour round the mark.
      const al = left + 0.7 * u;
      const ar = al + 2.2 * u;
      const at = -1.1 * u;
      const ab = 1.1 * u;
      fill(rrectPath(al, at, ar, ab, u * 0.4), INK);
      const acx = (al + ar) / 2;
      drawRing(c, acx, 0, 1.05 * u, 48, [BRAND.SKY, BRAND.VIOLET, BRAND.ROSE, BRAND.CORAL, BRAND.SUN, BRAND.MINT]);
      drawMark(c, acx, 0, 0.95 * u, WHITE);
      const x = ar + 0.8 * u;
      small('NOW PLAYING', x, top + 0.95 * u, BRAND.CORAL, 0.4);
      title(x, -0.35 * u, WHITE);
      // The progress bar, a third of the way along.
      const trackLeft = x;
      const trackRight = right - 0.9 * u;
      const y = bottom - 1.2 * u;
      fill(rrectPath(trackLeft, y - 0.09 * u, trackRight, y + 0.09 * u, u * 0.09), 0x40ffffff);
      const reached = trackLeft + (trackRight - trackLeft) * 0.4;
      fill(rrectPath(trackLeft, y - 0.09 * u, reached, y + 0.09 * u, u * 0.09), WHITE);
      fill(circlePath(reached, y, 0.2 * u), WHITE);
      small('1:12', trackLeft, y + 0.62 * u, 0x88ffffff, 0.36);
      small('-2:03', trackRight, y + 0.62 * u, 0x88ffffff, 0.36, 'right');
      break;
    }
    case 'CHROME': {
      // Polished metal: bands of light and shade across it, as a chrome badge catches a room.
      const metal = linearGradient(
        c, left, top, left + w * 0.6, top + h * 1.4,
        [0xfff4f5f8, 0xff9da3ae, 0xffffffff, 0xff6e7480, 0xffd9dce2], [0, 0.32, 0.5, 0.72, 1], [left, top, w, h],
      );
      shadowed(c, u * 0.6, 0, u * 0.2, 0x55000000, k, () => {
        c.fillStyle = metal;
        c.fill(rect(h / 2));
      });
      stroke(rrectPath(left + u * 0.04, top + u * 0.04, right - u * 0.04, bottom - u * 0.04, h / 2), 0xff5a606b, u * 0.08);
      stroke(rrectPath(left + u * 0.2, top + u * 0.2, right - u * 0.2, bottom - u * 0.2, h / 2), 0xccffffff, u * 0.06);
      drawMark(c, left + 1.9 * u, 0, 1.9 * u, INK);
      title(left + 3.4 * u, 0, INK);
      break;
    }
    case 'STAMP': {
      // A rubber stamp: two red rules and the name in the middle, turned a little.
      c.rotate((-3 * Math.PI) / 180);
      const red = 0xffe5342b;
      stroke(rrectPath(left + u * 0.1, top + u * 0.1, right - u * 0.1, bottom - u * 0.1, u * 0.5), red, u * 0.16);
      stroke(rrectPath(left + u * 0.4, top + u * 0.4, right - u * 0.4, bottom - u * 0.4, u * 0.3), red, u * 0.07);
      title(0, -0.15 * u, red, 'center');
      small('AUDEN  SELECTS', 0, bottom - 0.95 * u, red, 0.38, 'center', 800);
      break;
    }
    case 'LED': {
      // A stereo's display: amber segments on black glass, a level meter over the name.
      shadowed(c, u * 0.6, 0, u * 0.2, 0x66000000, k, () => fill(rect(u * 0.5), 0xff0b0c0e));
      stroke(rrectPath(left + u * 0.3, top + u * 0.3, right - u * 0.3, bottom - u * 0.3, u * 0.3), 0xff2a2c31, u * 0.1);
      const amber = 0xffffb020;
      const segments = 16;
      const meterLeft = left + 0.9 * u;
      const meterWidth = w - 1.8 * u;
      for (let i = 0; i < segments; i++) {
        const lit = i < segments * 0.7;
        const color = !lit ? 0xff26282c : i > segments * 0.58 ? 0xffff4d2e : amber;
        const x0 = meterLeft + (meterWidth * i) / segments;
        fill(rrectPath(x0, top + 0.7 * u, x0 + ((meterWidth / segments) * 0.7), top + 1.0 * u, u * 0.06), color);
      }
      shadowed(c, u * 0.5, 0, 0, amber, k, () => {
        setTextFont(c, 800, titleUnits(layer.style) * u);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = cssColor(amber);
        c.fillText(b.title, 0, 0.45 * u);
      });
      break;
    }
    default: {
      const unreachable: never = layer.style;
      void unreachable;
    }
  }
  c.restore();
}

/** A plate set in a [surface] of its own, to pick it by: centred and fitted to its edges. */
export function drawLabelPreview(surface: Surface, style: LabelStyle, text: string): void {
  const c = ctx2d(surface);
  const side = Math.min(surface.width, surface.height);
  const layer = newLabelLayer(0, style, text);
  const [w, h] = labelSize(layer, side);
  const fit = Math.min(1, (side * 0.92) / w, (side * 0.92) / h);
  c.clearRect(0, 0, surface.width, surface.height);
  c.save();
  c.translate(surface.width / 2, surface.height / 2);
  c.scale(fit, fit);
  drawLabel(c, { ...layer, scale: fit }, side);
  c.restore();
}
