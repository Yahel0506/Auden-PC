import { drawMixGlass, type MixLens } from './mixGlass';
import { GeneratedKind as Kind } from './topPicks';
import type { GeneratedKind } from './topPicks';

/**
 * The covers of the lists Auden makes each day, a port of the phone's MixCovers.kt with its own numbers. Each is a quiet
 * scene made of the list's own pictures and one piece of Liquid Glass that does a job in it: a stylus, a tuning needle,
 * a frame, a magnifier, a label. The phone films each scene once and plays the clip; here the same scene is drawn at the
 * clip's thirty frames a second, with its clock.
 */

/** One cover's whole cycle, in ms; zero for a cover that holds still (mixCoverPeriodMs). */
export function mixCoverPeriodMs(kind: GeneratedKind): number {
  switch (kind) {
    case Kind.ONE_YEAR_AGO:
      return 0;
    case Kind.IN_LOOP:
      return 40_000;
    case Kind.LIKES_MIX:
      return 12_600;
    case Kind.DEEP_CUTS:
      return 22_000;
    case Kind.NEW_FOR_YOU:
      return 70_000;
    default:
      return 30_000;
  }
}

/** A cover's pictures by address; one that has not arrived (or never will) is left out. */
export type Pictures = ReadonlyMap<string, ImageBitmap | HTMLImageElement>;

export interface CoverScene {
  kind: GeneratedKind;
  images: readonly string[];
  /** The genre of a genre mix, the year of a year-ago list, the artist of an artist's. */
  label: string;
  /** The square cover of the list's page, centred; false for the 3:4 card, which keeps room for its caption. */
  page: boolean;
}

type Ctx = CanvasRenderingContext2D;
interface Stage {
  ctx: Ctx;
  w: number;
  h: number;
  /** One dp, in pixels: the clips are filmed 192 dp across. */
  dp: number;
  images: readonly string[];
  pics: Pictures;
  label: string;
  phase: number;
  font: string;
}

const TAU = Math.PI * 2;
const EMPTY = '#2a2a2e';
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => t * t * (3 - 2 * t);
const at = (images: readonly string[], i: number): string | undefined => (images.length ? images[i % images.length] : undefined);

/** Where the lens is, given its centre. */
const centred = (cx: number, cy: number, w: number, h: number) => ({ x: cx - w / 2, y: cy - h / 2, w, h });

const natural = (pic: ImageBitmap | HTMLImageElement): [number, number] =>
  'naturalWidth' in pic ? [pic.naturalWidth, pic.naturalHeight] : [pic.width, pic.height];

/** A picture cropped to fill a box, over the dark ground it has until it arrives. */
function pic(s: Stage, url: string | undefined, x: number, y: number, w: number, h: number, corner = 0): void {
  const { ctx } = s;
  if (x > s.w || y > s.h || x + w < 0 || y + h < 0) return;
  ctx.save();
  if (corner > 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, corner);
    ctx.clip();
  }
  crop(ctx, url ? s.pics.get(url) : undefined, x, y, w, h);
  ctx.restore();
}

function crop(ctx: Ctx, picture: ImageBitmap | HTMLImageElement | undefined, x: number, y: number, w: number, h: number): void {
  if (!picture) {
    ctx.fillStyle = EMPTY;
    ctx.fillRect(x, y, w, h);
    return;
  }
  const [pw, ph] = natural(picture);
  const k = Math.max(w / pw, h / ph);
  const sw = w / k;
  const sh = h / k;
  ctx.drawImage(picture, (pw - sw) / 2, (ph - sh) / 2, sw, sh, x, y, w, h);
}

function fill(s: Stage, style: string | CanvasGradient): void {
  s.ctx.fillStyle = style;
  s.ctx.fillRect(0, 0, s.w, s.h);
}

function fall(s: Stage, ...stops: [number, string][]): void {
  const g = s.ctx.createLinearGradient(0, 0, 0, s.h);
  for (const [t, colour] of stops) g.addColorStop(t, colour);
  fill(s, g);
}

/** Blurred sleeves already made, by picture and shape: the cover's one blur is drawn once, not once a frame. */
const tones = new WeakMap<ImageBitmap | HTMLImageElement, Map<string, HTMLCanvasElement>>();

/** A picture, softened (28 dp), laid out to fill the whole cover and dimmed: the cover's one blur and its tone. */
function blurredTone(s: Stage, url: string | undefined, dim: number, saturation = 1): void {
  const picture = url ? s.pics.get(url) : undefined;
  if (!picture) fill(s, EMPTY);
  else {
    // Out of focus at this size, so it is made at one pixel a dp and enlarged.
    const w = 192;
    const h = Math.round((192 * s.h) / s.w);
    const key = `${h}|${saturation}`;
    const made = tones.get(picture) ?? new Map<string, HTMLCanvasElement>();
    tones.set(picture, made);
    let tone = made.get(key);
    if (!tone) {
      tone = document.createElement('canvas');
      tone.width = w;
      tone.height = h;
      const ctx = tone.getContext('2d');
      if (ctx) {
        // The picture stands 1.35 times over the cover, blurred before it is enlarged; past its edges a larger copy
        // carries its colours on, as the clamped edge does.
        ctx.filter = `blur(${(28 * 0.57735 + 0.5) * 1.35}px) saturate(${saturation})`;
        crop(ctx, picture, -w, -h, w * 3, h * 3);
        crop(ctx, picture, w * -0.175, h * -0.175, w * 1.35, h * 1.35);
      }
      made.set(key, tone);
    }
    s.ctx.drawImage(tone, 0, 0, s.w, s.h);
  }
  fill(s, `rgb(0 0 0 / ${dim})`);
}

/** Draws [content] again only inside the lens: what the glass looks at stays bright while the rest is dimmed round it. */
function spotlit(s: Stage, lens: MixLens, content: () => void): void {
  s.ctx.save();
  s.ctx.beginPath();
  s.ctx.roundRect(lens.x, lens.y, lens.w, lens.h, Math.min(lens.corner, lens.w / 2, lens.h / 2));
  s.ctx.clip();
  content();
  s.ctx.restore();
}

function circle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, TAU);
}

/** The song played most, as a picture disc turning over its own blurred sleeve; the glass is the stylus on its edge. */
function loopCover(s: Stage, cy: number): MixLens {
  const { ctx, w, h } = s;
  const r = Math.max(1, Math.min(w * 0.84, h * cy * 1.75)) / 2;
  const cx = w * 0.46;
  const y = h * cy;
  const lensR = r * 0.46;
  const sx = cx + r * 0.62;
  const sy = y + r * 0.42;
  const px = w * 0.92;
  const py = h * 0.2;
  blurredTone(s, at(s.images, 0), 0.36, 1.25);
  const drop = ctx.createRadialGradient(cx, y + r * 0.06, 0, cx, y + r * 0.06, r * 1.2);
  drop.addColorStop(0, 'rgb(0 0 0 / 0.6)');
  drop.addColorStop(1, 'rgb(0 0 0 / 0)');
  ctx.fillStyle = drop;
  circle(ctx, cx, y + r * 0.06, r * 1.2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, y);
  ctx.rotate(s.phase * TAU);
  circle(ctx, 0, 0, r);
  ctx.clip();
  const disc = at(s.images, 0);
  crop(ctx, disc ? s.pics.get(disc) : undefined, -r, -r, r * 2, r * 2);
  // The grooves' width is in the clip's own pixels.
  ctx.lineWidth = (0.9 * w) / 720;
  let i = 0;
  for (let k = 0.37; k < 0.97; k += 0.016) {
    ctx.strokeStyle = `rgb(0 0 0 / ${i % 3 === 0 ? 0.09 : 0.04})`;
    circle(ctx, 0, 0, r * k);
    ctx.stroke();
    i++;
  }
  ctx.strokeStyle = 'rgb(0 0 0 / 0.32)';
  ctx.lineWidth = r * 0.012;
  circle(ctx, 0, 0, r * 0.34);
  ctx.stroke();
  ctx.fillStyle = '#0b0b0d';
  circle(ctx, 0, 0, r * 0.045);
  ctx.fill();
  ctx.strokeStyle = 'rgb(0 0 0 / 0.6)';
  ctx.lineWidth = r * 0.03;
  circle(ctx, 0, 0, r * 0.985);
  ctx.stroke();
  ctx.restore();

  // The light on the vinyl stays where it is; the disc turns under it.
  const sheen = ctx.createConicGradient(0, cx, y);
  for (const [t, a] of [[0, 0], [0.07, 0.18], [0.15, 0], [0.5, 0], [0.57, 0.11], [0.65, 0], [1, 0]] as const) {
    sheen.addColorStop(t, `rgb(255 255 255 / ${a})`);
  }
  ctx.fillStyle = sheen;
  circle(ctx, cx, y, r);
  ctx.fill();
  // The tonearm, from its pivot to the edge of the glass.
  const d = Math.hypot(sx - px, sy - py);
  ctx.strokeStyle = 'rgb(255 255 255 / 0.72)';
  ctx.lineWidth = Math.max((2 * w) / 720, w * 0.009);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(sx - ((sx - px) / d) * lensR, sy - ((sy - py) / d) * lensR);
  ctx.stroke();
  circle(ctx, px, py, w * 0.034);
  ctx.fillStyle = 'rgb(255 255 255 / 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgb(255 255 255 / 0.6)';
  ctx.lineWidth = (1.6 * w) / 720;
  ctx.stroke();
  return { ...centred(sx, sy, lensR * 2, lensR * 2), corner: lensR, bend: lensR * 0.7, zoom: 1.16, amount: 0.9, rim: 1.4 };
}

/** Three artists of the genre side by side, dimmed, and a tall glass needle tuning across them. */
function genreCover(s: Stage): MixLens {
  const { w, h } = s;
  const needle = w * 0.24;
  // A dial's needle: it eases into each station and sweeps between them.
  const t = s.phase * 4;
  const stop = Math.floor(t);
  const stations = [1 / 6, 0.5, 5 / 6, 0.5];
  const from = stations[(stop + 3) % 4]!;
  const to = stations[stop % 4]!;
  const x = w * (from + (to - from) * ease(clamp01((t - stop) / 0.45)));
  const lens = { ...centred(x, h * 0.36, needle, h * 0.6), corner: needle / 2, bend: needle * 0.36, zoom: 1.14, amount: 0.85, rim: 1.5 };
  const strips = () => {
    for (let i = 0; i < 3; i++) pic(s, at(s.images, i), (w / 3) * i, 0, w / 3 + 1, h * 0.78);
  };
  fill(s, '#111114');
  strips();
  fill(s, 'rgb(0 0 0 / 0.42)');
  spotlit(s, lens, strips);
  fall(s, [0.5, 'rgb(17 17 20 / 0)'], [0.78, '#111114'], [1, '#111114']);
  return lens;
}

/** Nine sleeves from the likes in a wall, and a glass frame reading them in order, pulled like a drop as it travels. */
function likesCover(s: Stage, cy: number): MixLens {
  const { w, h } = s;
  const onPage = cy >= 0.5;
  const side = Math.max(1, Math.min(w * 0.8, h * (onPage ? 0.72 : 0.57)));
  const gap = side * 0.025;
  const tile = (side - 2 * gap) / 3;
  const left = (w - side) / 2;
  const top = onPage ? (h - side) * 0.42 : h * 0.065;
  const centre = (i: number) => ({ x: left + (i % 3) * (tile + gap) + tile / 2, y: top + Math.floor(i / 3) * (tile + gap) + tile / 2 });
  const frame = tile * 1.16;
  const clock = s.phase * 9;
  const step = Math.floor(clock) % 9;
  const f = clock - Math.floor(clock);
  const t = clamp01(f / 0.42);
  const from = centre((step + 8) % 9);
  const to = centre(step);
  const squeeze = Math.sin(Math.PI * t);
  // A small swell on landing, then still.
  const land = f >= 0.42 && f <= 0.72 ? 0.07 * Math.sin((Math.PI * (f - 0.42)) / 0.3) : 0;
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const along = dx + dy > 0 ? dx / (dx + dy) : 0.5;
  const size = frame * (1 - 0.3 * squeeze + land);
  const lens = {
    ...centred(
      from.x + (to.x - from.x) * ease(t),
      from.y + (to.y - from.y) * ease(t),
      size * (1 + 0.3 * squeeze * along - 0.12 * squeeze * (1 - along)),
      size * (1 + 0.3 * squeeze * (1 - along) - 0.12 * squeeze * along),
    ),
    corner: frame * (0.2 + 0.3 * squeeze),
    bend: frame * 0.26,
    zoom: 1.12,
    amount: 0.8,
    rim: 2,
  };
  const pics = [...new Set(s.images)];
  blurredTone(s, at(pics, 4), 0.6);
  for (let i = 0; i < 9; i++) {
    const c = centre(i);
    pic(s, at(pics, i), c.x - tile / 2, c.y - tile / 2, tile, tile, tile * 0.07);
  }
  return lens;
}

/** Where a line of text's letters stand under the top of its box: the phone's sans ascent. */
const ASCENT = 0.9277;

function text(s: Stage, words: string, x: number, top: number, size: number, weight: number, colour: string, align: CanvasTextAlign): void {
  const { ctx } = s;
  ctx.font = `${weight} ${size}px ${s.font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = colour;
  ctx.fillText(words, x, top + size * ASCENT);
}

/** The sleeve sharp over its own blur, the year huge behind it and a glass capsule lying over the year. Still. */
function yearCover(s: Stage, cy: number): MixLens {
  const { ctx, w, h } = s;
  const sleeve = Math.max(1, Math.min(w * 0.5, h * cy * 1.05));
  const yearY = h * cy + sleeve * 0.52;
  const capsule = w * 0.15;
  blurredTone(s, at(s.images, 0), 0.4);
  ctx.letterSpacing = `${-2 * s.dp}px`;
  text(s, s.label, w / 2, yearY - w * 0.23, w * 0.34, 100, 'rgb(255 255 255 / 0.34)', 'center');
  ctx.letterSpacing = '0px';
  pic(s, at(s.images, 0), (w - sleeve) / 2, h * cy - sleeve * 0.62, sleeve, sleeve, sleeve * 0.04);
  return { ...centred(w / 2, yearY, w * 0.78, capsule), corner: capsule / 2, bend: capsule * 0.38, zoom: 1.1, amount: 0.6, rim: 1 };
}

/** The artist's photograph drifting, and the name large inside a drop of glass measured on it, breathing slowly. */
function artistCover(s: Stage, nameY: number): MixLens {
  const { ctx, w, h } = s;
  const margin = w * 0.025;
  const base = w * 0.19;
  ctx.font = `600 ${base}px ${s.font}`;
  const wide = ctx.measureText(s.label || ' ').width;
  const most = w * (370 / 400) - 2 * margin;
  const scale = wide > most ? most / wide : 1;
  const size = base * scale;
  const pillW = wide * scale + 2 * margin;
  const pillH = size * 1.05;
  const top = h * nameY;
  const a = TAU * s.phase;
  fill(s, '#111114');
  const grow = 1.12 + 0.1 * (0.5 - 0.5 * Math.cos(a));
  ctx.save();
  ctx.translate(w / 2 + w * 0.05 * Math.sin(a), h / 2 - h * 0.03 * (0.5 - 0.5 * Math.cos(a)));
  ctx.scale(grow, grow);
  ctx.translate(-w / 2, -h / 2);
  pic(s, at(s.images, 0), 0, 0, w, h);
  ctx.restore();
  fall(s, [0.3, 'rgb(0 0 0 / 0)'], [0.62, 'rgb(0 0 0 / 0.55)'], [1, 'rgb(0 0 0 / 0.85)']);
  text(s, s.label, w / 2, top, size, 600, '#fff', 'center');
  const breathe = 1 + 0.025 * Math.sin(a * 2);
  return {
    ...centred(w / 2, top + size * 0.08 + pillH / 2 + h * 0.004 * Math.sin(a), pillW * breathe, pillH * (2 - breathe)),
    corner: pillH / 2,
    bend: Math.min(pillH * 0.3, (44 * w) / 720),
    zoom: 1.04,
    amount: 0.7,
    rim: 1.5,
  };
}

/** The song itself over its blurred sleeve; under it the songs like it run past, and a glass frame picks one out. */
function becauseCover(s: Stage, cy: number): MixLens {
  const { w, h } = s;
  const seed = s.images[0];
  const others = [...new Set(s.images.slice(1).filter((u) => u !== seed))].slice(0, 6);
  if (seed === undefined || others.length < 2) return loupeCover(s, cy);
  const sleeve = Math.max(1, Math.min(w * 0.46, h * 0.36));
  const sleeveTop = h * 0.07;
  const tile = w * 0.25;
  const pitch = tile * 1.08;
  const y = sleeveTop + sleeve + h * 0.035 + tile / 2;
  const period = others.length * pitch;
  const copies = Math.ceil((w + period) / period) + 1;
  const frame = tile * 1.2;
  const lens = { ...centred(w / 2, y, frame, frame), corner: frame * 0.24, bend: frame * 0.28, zoom: 1.14, amount: 0.85, rim: 1.8 };
  const strip = () => {
    for (let copy = 0; copy < copies; copy++) {
      others.forEach((url, k) => {
        const x = (copy * others.length + k) * pitch - s.phase * period - period + ((w / 2 - tile / 2) % pitch);
        pic(s, url, x, y - tile / 2, tile, tile, tile * 0.08);
      });
    }
  };
  blurredTone(s, seed, 0.45);
  strip();
  fill(s, 'rgb(0 0 0 / 0.38)');
  spotlit(s, lens, strip);
  pic(s, seed, (w - sleeve) / 2, sleeveTop, sleeve, sleeve, sleeve * 0.05);
  return lens;
}

/** New music running past in three columns, the middle one rising, and a round glass held still in the middle of it. */
function newCover(s: Stage, cy: number): MixLens {
  const { w, h } = s;
  const distinct = [...new Set(s.images)];
  // Each column closes on itself: a multiple of three covers, nine at least, repeating only with fewer than nine.
  const pool =
    distinct.length >= 9
      ? distinct.slice(0, Math.floor(distinct.length / 3) * 3).slice(0, 12)
      : Array.from({ length: 9 }, (_, i) => at(distinct, i));
  const m = Math.floor(pool.length / 3);
  const tile = w * 0.48;
  const pitch = tile + w * 0.035;
  const period = m * pitch;
  const left = w / 2 - tile / 2 - pitch;
  const rows = Math.ceil(h / pitch) + m + 3;
  const d = tile * 1.04;
  fill(s, '#0e0e11');
  for (let col = 0; col < 3; col++) {
    const rising = col === 1;
    // The side columns sit half a tile lower, so the rows do not line up across.
    const off = rising ? period * (1 - s.phase) : period * s.phase + pitch / 2;
    for (let j = 0; j < rows; j++) pic(s, pool[(j % m) * 3 + col], left + col * pitch, (j - 1 - m) * pitch + off, tile, tile, tile * 0.06);
  }
  fall(s, [0.45, 'rgb(0 0 0 / 0)'], [0.68, 'rgb(0 0 0 / 0.62)'], [1, 'rgb(0 0 0 / 0.9)']);
  return { ...centred(w / 2, h * cy, d, d), corner: d / 2, bend: d * 0.3, zoom: 1.16, amount: 0.9, rim: 1.6 };
}

/** A sleeve sharp over its own blur, with a round magnifier drifting over it: for a list with no cover of its own. */
function loupeCover(s: Stage, cy: number): MixLens {
  const { w, h } = s;
  const sleeve = Math.max(1, Math.min(w * 0.62, h * cy * 1.4));
  const r = sleeve * 0.22;
  const a = TAU * s.phase;
  blurredTone(s, at(s.images, 0), 0.45);
  pic(s, at(s.images, 0), (w - sleeve) / 2, h * cy - sleeve / 2, sleeve, sleeve, sleeve * 0.04);
  return {
    ...centred(w / 2 + sleeve * 0.22 * Math.cos(a), h * cy + sleeve * 0.18 * Math.sin(a), r * 2, r * 2),
    corner: r,
    bend: r * 0.5,
    zoom: 1.1,
    amount: 0.6,
    rim: 1,
  };
}

/** Draws a cover's scene at [phase] (0 to 1) of its loop and says where its glass is. */
export function drawMixScene(ctx: Ctx, w: number, h: number, cover: CoverScene, pics: Pictures, phase: number, font: string): MixLens {
  const s: Stage = { ctx, w, h, dp: w / 192, images: cover.images, pics, label: cover.label, phase, font };
  // On the card the composition's heart keeps above the caption; on the page, at the middle.
  const cy = cover.page ? 0.5 : 0.4;
  switch (cover.kind) {
    case Kind.IN_LOOP:
      return loopCover(s, cy);
    case Kind.GENRE_MIX:
      return genreCover(s);
    case Kind.LIKES_MIX:
      return likesCover(s, cy);
    case Kind.ONE_YEAR_AGO:
      return yearCover(s, cy);
    case Kind.DEEP_CUTS:
      return artistCover(s, cover.page ? 0.74 : 0.5);
    case Kind.BECAUSE_YOU_LIKE:
      return becauseCover(s, cy);
    case Kind.NEW_FOR_YOU:
      return newCover(s, cy);
    default:
      return loupeCover(s, cy);
  }
}

let grainTile: HTMLCanvasElement | null = null;

/** Fine film grain: one small tile of noise, repeated and kept very faint, over the glass too. */
function grain(ctx: Ctx, w: number, h: number, film: number): void {
  if (!grainTile) {
    grainTile = document.createElement('canvas');
    grainTile.width = grainTile.height = 96;
    const tile = grainTile.getContext('2d');
    if (tile) {
      const data = tile.createImageData(96, 96);
      let seed = 7;
      for (let i = 0; i < data.data.length; i += 4) {
        seed = (Math.imul(seed, 1_103_515_245) + 12_345) & 0x7fffffff;
        const v = ((seed >> 8) & 0xffff) / 0xffff;
        data.data.fill(v > 0.5 ? 255 : 0, i, i + 3);
        data.data[i + 3] = Math.abs(v - 0.5) * 0.9 * 255;
      }
      tile.putImageData(data, 0, 0);
    }
  }
  const pattern = ctx.createPattern(grainTile, 'repeat');
  if (!pattern) return;
  pattern.setTransform(new DOMMatrix().scale(w / film));
  // Made at the clip's size and shown smaller, its specks average out: so much fainter here.
  ctx.globalAlpha = 0.16 * Math.min(1, w / film);
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
}

/** The scene under the glass, shared by every cover: they are drawn one after another. */
let sceneCanvas: HTMLCanvasElement | null = null;

/** Draws a whole cover — scene, glass, grain — on [out], filling its canvas. */
export function drawMixCover(out: Ctx, cover: CoverScene, pics: Pictures, phase: number, font: string): void {
  const { width: w, height: h } = out.canvas;
  if (w === 0 || h === 0) return;
  sceneCanvas ??= document.createElement('canvas');
  if (sceneCanvas.width !== w || sceneCanvas.height !== h) {
    sceneCanvas.width = w;
    sceneCanvas.height = h;
  }
  const scene = sceneCanvas.getContext('2d', { alpha: false });
  if (!scene) return;
  const lens = drawMixScene(scene, w, h, cover, pics, phase, font);
  out.drawImage(sceneCanvas, 0, 0);
  drawMixGlass(out, sceneCanvas, lens, w / 192);
  grain(out, w, h, cover.page ? 900 : 720);
}

// ---- Colours ---------------------------------------------------------------------------------------------------

type Rgb = [number, number, number];
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function toOklab(hex: number): Rgb {
  const [r, g, b] = [hex >> 16, (hex >> 8) & 255, hex & 255].map((v) => toLinear(v / 255)) as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklab([L, a, b]: Rgb): number {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].reduce((hex, v) => (hex << 8) | Math.round(clamp01(toGamma(clamp01(v))) * 255), 0);
}

/** Two colours mixed as Compose's lerp does, in Oklab. */
export function mixColour(from: number, to: number, t: number): number {
  const a = toOklab(from);
  const b = toOklab(to);
  return fromOklab(a.map((v, i) => v + (b[i]! - v) * t) as Rgb);
}

/** The mood colour a genre mix is cut from, by the words its name is made of (genreMood). */
export function genreColour(genre: string): number {
  const g = genre.toLowerCase();
  const has = (...words: string[]) => words.some((w) => g.includes(w));
  if (has('rock', 'metal', 'punk', 'grunge')) return 0xea3520;
  if (has('latin', 'urban', 'reggaeton', 'salsa', 'cumbia', 'bachata', 'regional', 'mexican', 'mexicana', 'banda', 'corrido')) return 0xc2287a;
  if (has('hip-hop', 'hip hop', 'rap', 'trap', 'drill')) return 0x7a3cc2;
  if (has('electr', 'dance', 'house', 'techno', 'edm')) return 0x1c6cd0;
  if (has('jazz', 'soul', 'r&b', 'blues', 'funk')) return 0x3a1f78;
  if (has('indie', 'altern', 'folk', 'acoust', 'singer')) return 0x138a86;
  if (has('chill', 'lo-fi', 'lofi', 'ambient', 'classical', 'clásica', 'instrumental', 'piano')) return 0x31aff3;
  return 0xf2a900;
}

/** The lightest colour of each kind's palette (mixPalette's last). */
const LIGHTEST: Partial<Record<GeneratedKind, number>> = {
  IN_LOOP: 0xffcb5c,
  LIKES_MIX: 0xfe5e83,
  BECAUSE_YOU_LIKE: 0xa8d2ff,
  DEEP_CUTS: 0x8be6c4,
  REDISCOVER: 0xffe783,
  ONE_YEAR_AGO: 0xf4c7f0,
  NEW_FOR_YOU: 0x27988a,
};

/** The small line above a generated list's title: its colour, matched to its cover (mixEyebrow). */
export function mixEyebrow(kind: GeneratedKind, label: string): string {
  const lightest = LIGHTEST[kind] ?? mixColour(genreColour(label), 0xffffff, 0.45);
  return `#${mixColour(lightest, 0xffffff, 0.55).toString(16).padStart(6, '0')}`;
}
