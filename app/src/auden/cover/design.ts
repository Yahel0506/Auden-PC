/**
 * The playlist cover's model, ported from CoverDesign.kt. Colours are unsigned ARGB ints (0xAARRGGBB), as on Android.
 * A design is plain data: it serializes to JSON and back, and an image layer names its picture by blob id.
 */

// ---- Seeded randomness ----

/** A seeded random source: floats in [0, 1). */
export type Rng = () => number;

/** mulberry32: a small, fast 32-bit generator; the same seed always gives the same sequence. */
export function mulberry32(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rngInt = (rng: Rng, n: number): number => Math.floor(rng() * n);
export const rngBool = (rng: Rng): boolean => rng() < 0.5;
export const pick = <T>(items: readonly T[], rng: Rng): T => items[rngInt(rng, items.length)] as T;
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

// ---- Enumerations (names as on Android, so saved designs read the same) ----

export const BACKGROUND_STYLES = [
  'HORIZONTAL', 'VERTICAL', 'RADIAL', 'CORNERS', 'SOLID', 'MESH', 'AURORA', 'SUNBURST', 'STRIPES', 'WAVES', 'DOTS', 'RIPPLE',
] as const;
export type BackgroundStyle = (typeof BACKGROUND_STYLES)[number];

export const COVER_FONTS = ['PRO', 'SANS', 'CONDENSED', 'SERIF', 'MONO', 'TYPEWRITER', 'SCRIPT', 'HANDWRITTEN', 'SMALLCAPS'] as const;
export type CoverFont = (typeof COVER_FONTS)[number];

export const TEXT_EFFECTS = [
  'NONE', 'SHADOW', 'NEON', 'GLITCH', 'EXTRUDE', 'ECHO', 'ARC', 'WAVE', 'DISPLACE', 'STACK', 'FLAG', 'SPHERE',
] as const;
export type TextEffect = (typeof TEXT_EFFECTS)[number];

export const LABEL_STYLES = [
  'GLASS', 'TICKET', 'SLEEVE', 'CASSETTE', 'NEON', 'ONAIR', 'NOWPLAYING', 'CHROME', 'STAMP', 'LED',
] as const;
export type LabelStyle = (typeof LABEL_STYLES)[number];

export const STICKER_GROUPS = ['AUDEN', 'VINTAGE', 'FUTURE', 'Y2K', 'GRAPHIC'] as const;
export type StickerGroup = (typeof STICKER_GROUPS)[number];

/** Each sticker kind and the look it belongs to. */
export const STICKER_GROUP_OF = {
  LOGO: 'AUDEN', RING: 'AUDEN', BLEND: 'AUDEN', STAR: 'AUDEN', AUTOMIX: 'AUDEN', LOSSLESS: 'AUDEN', DJ: 'AUDEN',
  RETRO_SUN: 'VINTAGE', ARCHES: 'VINTAGE', HIFI: 'VINTAGE', RECORD: 'VINTAGE', TAPE: 'VINTAGE', ATOMIC: 'VINTAGE',
  HUD: 'FUTURE', WIREFRAME: 'FUTURE', PULSE: 'FUTURE', GRID_FLOOR: 'FUTURE', SYSTEM: 'FUTURE', BRACKETS: 'FUTURE',
  CHROME_STAR: 'Y2K', BUBBLES: 'Y2K', BUTTERFLY: 'Y2K', FLIP_PHONE: 'Y2K', SMILEY: 'Y2K',
  ASTERISK: 'GRAPHIC', SQUIGGLE: 'GRAPHIC', HALVES: 'GRAPHIC', FLOWER: 'GRAPHIC', ARROW: 'GRAPHIC', BOLT: 'GRAPHIC',
} as const satisfies Record<string, StickerGroup>;
export type StickerKind = keyof typeof STICKER_GROUP_OF;

export const IMAGE_EFFECTS = [
  'GRAYSCALE', 'SEPIA', 'DUOTONE', 'INVERT', 'POSTERIZE', 'BLUR', 'PIXELATE', 'HALFTONE', 'GLITCH', 'GLOW', 'VIGNETTE',
] as const;
export type ImageEffect = (typeof IMAGE_EFFECTS)[number];
/** Strength per effect, 0..1; an effect is on when it has a strength. */
export type ImageEffects = Partial<Record<ImageEffect, number>>;

export const IMAGE_SHAPES = ['RECTANGLE', 'ROUNDED', 'CIRCLE'] as const;
export type ImageShape = (typeof IMAGE_SHAPES)[number];

// ---- Colour ----

/** Auden's brand colours (CoverBrand.kt). */
export const BRAND = {
  CORAL: 0xffff453a, ROSE: 0xffff2d6f, VIOLET: 0xff8e5cf6, SKY: 0xff40c8ff,
  MINT: 0xff30e0a1, SUN: 0xffffc53d, INK: 0xff0c0c0f, PAPER: 0xfff6f2ea,
} as const;

export const WHITE = 0xffffffff;
export const BLACK = 0xff000000;

/** [a] to [b] at [t] per channel (t is not clamped, as on Android). */
export function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => clamp(Math.trunc(((a >>> s) & 255) * (1 - t) + ((b >>> s) & 255) * t), 0, 255);
  return ((0xff << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0;
}

/** [base] taken toward black below the middle of [t] and toward white above it; the middle is [base] itself. */
export function shade(base: number, t: number): number {
  const k = clamp(t, 0, 1);
  return k < 0.5 ? mix(BLACK, base, k * 2) : mix(base, WHITE, (k - 0.5) * 2);
}

/** The neutral ramp: black to white. */
export const gray = (t: number): number => mix(BLACK, WHITE, clamp(t, 0, 1));

/** The system hues, as the picker shows them. */
const HUES = [0xffff3b30, 0xffff9500, 0xffffd60a, 0xff30d158, 0xff64d2ff, 0xff0a84ff, 0xff5e5ce6, 0xffff2d92, 0xffbf5af2];

export const CoverPalette = {
  hues: HUES,
  mix,
  shade,
  gray,
  /** A random hue, shaded somewhere between its dark and light ends. */
  random: (rng: Rng): number => shade(HUES[rngInt(rng, HUES.length)] ?? BLACK, 0.4 + rng() * 0.3),
};

// ---- Background ----

export interface CoverBackground {
  style: BackgroundStyle;
  colors: number[];
  /** What the patterned styles are laid out from; a new one is a new arrangement of the same colours. */
  seed: number;
  /** 0..1: film grain over everything. */
  grain: number;
}

export function newBackground(style: BackgroundStyle, colors: number[], seed = 1, grain = 0): CoverBackground {
  return { style, colors, seed, grain };
}

const RANDOM_STYLES = ['VERTICAL', 'RADIAL', 'CORNERS', 'MESH', 'AURORA'] as const;

/** A random background: a pair of hues a few steps apart on the wheel, in one of the common styles. */
export function randomBackground(rng: Rng): CoverBackground {
  const hues = CoverPalette.hues;
  const first = rngInt(rng, hues.length);
  const second = (first + 2 + rngInt(rng, 4)) % hues.length;
  const style = pick(RANDOM_STYLES, rng);
  const colors = [
    shade(hues[first] ?? BLACK, 0.5),
    shade(hues[second] ?? BLACK, 0.5 + rng() * 0.2),
  ];
  return { style, colors, seed: rngInt(rng, 1000), grain: 0 };
}

// ---- Layers ----

interface LayerBase {
  readonly id: number;
  /** Centre, as a fraction of the cover's side. */
  cx: number;
  cy: number;
  /** Scale about the centre. */
  scale: number;
  /** Degrees, clockwise. */
  rotation: number;
}

export interface TextLayer extends LayerBase {
  kind: 'text';
  text: string;
  /** 100 is the size a title is first set in. */
  size: number;
  /** 100..900, as far as the typeface has them. */
  weight: number;
  /** 0 upright .. 1 leaning. */
  slant: number;
  fill: number;
  /** Null for no outline. */
  stroke: number | null;
  effect: TextEffect;
  effectA: number;
  effectB: number;
  /** Space between letters, in ems. */
  spacing: number;
  /** Line height as a multiple of the usual. */
  leading: number;
  caps: boolean;
  opacity: number;
  font: CoverFont;
  /** How wide the letters are drawn: 1 as designed, up to 3 times as wide. */
  stretch: number;
}

export interface LabelLayer extends LayerBase {
  kind: 'label';
  style: LabelStyle;
  text: string;
  /** The second line some plates carry, e.g. the song count. */
  extra: string;
}

export interface ImageLayer extends LayerBase {
  kind: 'image';
  /** The id of the picture in the `images` map handed to the renderer. */
  blobId: string;
  effects: ImageEffects;
  shape: ImageShape;
}

/** A sticker: `sticker` is the Android `kind` (renamed, since `kind` discriminates the layers). */
export interface StickerLayer extends LayerBase {
  kind: 'sticker';
  sticker: StickerKind;
}

export type CoverLayer = TextLayer | LabelLayer | ImageLayer | StickerLayer;

export interface CoverDesign {
  background: CoverBackground;
  /** Bottom first: each layer is drawn over the ones before it. */
  layers: CoverLayer[];
}

type Common = Pick<LayerBase, 'cx' | 'cy' | 'scale' | 'rotation'>;

export type TextPatch = Partial<Omit<TextLayer, 'kind' | 'id'>>;

export function newTextLayer(id: number, text = '', patch: TextPatch = {}): TextLayer {
  return {
    kind: 'text', id, text,
    size: 100, weight: 700, slant: 0, fill: WHITE, stroke: null,
    effect: 'NONE', effectA: 3, effectB: 8, spacing: 0, leading: 1, caps: false,
    opacity: 1, font: 'PRO', stretch: 1,
    cx: 0.5, cy: 0.5, scale: 1, rotation: 0,
    ...patch,
  };
}

export function newLabelLayer(id: number, style: LabelStyle, text: string, extra = ''): LabelLayer {
  return { kind: 'label', id, style, text, extra, cx: 0.5, cy: 0.5, scale: 1, rotation: 0 };
}

export function newImageLayer(id: number, blobId: string, effects: ImageEffects = {}, shape: ImageShape = 'RECTANGLE'): ImageLayer {
  return { kind: 'image', id, blobId, effects, shape, cx: 0.5, cy: 0.5, scale: 1, rotation: 0 };
}

export function newStickerLayer(id: number, sticker: StickerKind): StickerLayer {
  return { kind: 'sticker', id, sticker, cx: 0.5, cy: 0.5, scale: 1, rotation: 0 };
}

const EFFECT_DEFAULTS: Record<TextEffect, [number, number]> = {
  NONE: [3, 8], SHADOW: [10, 14], NEON: [10, 6], GLITCH: [8, 4], EXTRUDE: [14, 45], ECHO: [4, 14],
  ARC: [6, 3], WAVE: [8, 4], DISPLACE: [2, 13], STACK: [3, 8], FLAG: [3, 8], SPHERE: [5, 5],
};

/** The two numbers an effect starts from, so choosing one shows it at a good strength. */
export function effectDefaults(effect: TextEffect): { effectA: number; effectB: number } {
  const [effectA, effectB] = EFFECT_DEFAULTS[effect];
  return { effectA, effectB };
}

/** What a text is set to by "Randomize": a size, weight and lean, a colour and, now and then, an effect. */
export function randomizeText(l: TextLayer, rng: Rng): TextLayer {
  const effect: TextEffect = rng() < 0.5 ? (TEXT_EFFECTS[1 + rngInt(rng, TEXT_EFFECTS.length - 1)] ?? 'NONE') : 'NONE';
  const size = 70 + rng() * 90;
  const weight = [300, 500, 700, 900][rngInt(rng, 4)] ?? 700;
  const slant = rngBool(rng) ? 0 : rng();
  const fill = rng() < 0.5 ? WHITE : CoverPalette.random(rng);
  const spacing = rngBool(rng) ? 0 : rng() * 0.25;
  const font = pick(COVER_FONTS, rng);
  const stretch = rng() < 0.3 ? 1.3 + rng() * 0.9 : 1;
  return { ...l, size, weight, slant, fill, effect, ...effectDefaults(effect), spacing, font, stretch };
}

/** The layer moved, turned or scaled; every other field is kept. */
export function placed<L extends CoverLayer>(layer: L, p: Partial<Common>): L {
  return {
    ...layer,
    cx: p.cx ?? layer.cx,
    cy: p.cy ?? layer.cy,
    scale: p.scale ?? layer.scale,
    rotation: p.rotation ?? layer.rotation,
  };
}

// ---- Z-order (index 0 is the bottom); each returns a new array ----

function move(layers: CoverLayer[], id: number, delta: number): CoverLayer[] {
  const i = layers.findIndex((l) => l.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= layers.length) return layers.slice();
  const out = layers.slice();
  const moved = out[i] as CoverLayer;
  out[i] = out[j] as CoverLayer;
  out[j] = moved;
  return out;
}

export const bringForward = (layers: CoverLayer[], id: number): CoverLayer[] => move(layers, id, 1);
export const sendBackward = (layers: CoverLayer[], id: number): CoverLayer[] => move(layers, id, -1);

/** An id no layer of [design] uses yet. */
export function nextLayerId(design: CoverDesign): number {
  return design.layers.reduce((max, l) => Math.max(max, l.id), 0) + 1;
}

// ---- Serialization ----

export function serializeDesign(design: CoverDesign): string {
  return JSON.stringify(design);
}

/** Keeps the defaults' fields, taking each from [raw] when it has the right type. */
function fill<T extends object>(defaults: T, raw: Record<string, unknown>): T {
  const out = { ...defaults } as unknown as Record<string, unknown>;
  const d = defaults as unknown as Record<string, unknown>;
  for (const key of Object.keys(d)) {
    const v = raw[key];
    const dv = d[key];
    if (v === undefined) continue;
    const ok = dv === null ? v === null || typeof v === 'number' : typeof v === typeof dv;
    if (ok) out[key] = v;
  }
  return out as T;
}

function parseLayer(o: Record<string, unknown>): CoverLayer {
  const id = Number(o.id);
  switch (o.kind) {
    case 'text':
      return fill(newTextLayer(id), o);
    case 'label':
      return fill(newLabelLayer(id, 'GLASS', ''), o);
    case 'image': {
      const raw = (typeof o.effects === 'object' && o.effects !== null ? o.effects : {}) as Record<string, unknown>;
      const effects: ImageEffects = {};
      for (const fx of IMAGE_EFFECTS) if (typeof raw[fx] === 'number') effects[fx] = raw[fx] as number;
      return { ...fill(newImageLayer(id, ''), o), effects };
    }
    case 'sticker':
      return fill(newStickerLayer(id, 'LOGO'), o);
    default:
      throw new Error(`cover: unknown layer kind ${String(o.kind)}`);
  }
}

/** Reads a design written by [serializeDesign]; throws on something that is not a cover. */
export function parseDesign(json: string): CoverDesign {
  const raw = JSON.parse(json) as { background?: Record<string, unknown>; layers?: unknown };
  const bg = raw.background;
  if (!bg || !(BACKGROUND_STYLES as readonly unknown[]).includes(bg.style)) throw new Error('cover: bad background');
  if (!Array.isArray(bg.colors) || !Array.isArray(raw.layers)) throw new Error('cover: bad design');
  const background: CoverBackground = {
    style: bg.style as BackgroundStyle,
    colors: (bg.colors as unknown[]).map(Number),
    seed: Number(bg.seed ?? 1),
    grain: Number(bg.grain ?? 0),
  };
  return { background, layers: (raw.layers as Record<string, unknown>[]).map(parseLayer) };
}
