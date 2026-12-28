/*
 * What every picture Auden sends out is made of (ShareArt.kt of the phone, number for number), so that all of them are recognisably from the
 * same app: the cover melted into a liquid backdrop, the app's glass, its type, its sleeves and its signature.
 */
import markSvg from '@/assets/auden-logo-mark.svg?raw';
import { artworkAtPixels } from '@/lib/artwork';

/** 9:16, what a story surface expects. */
export const SHARE_W = 1080;
export const SHARE_H = 1920;
export const SHARE_MARGIN = 72;
export const SHARE_CENTER = SHARE_W / 2;
export const SHARE_RIGHT = SHARE_W - SHARE_MARGIN;
export const SHARE_CONTENT_W = SHARE_W - SHARE_MARGIN * 2;
/** What a full-height picture has between its header and its signature. */
export const SHARE_TOP = 300;
export const SHARE_BOTTOM = 1720;
/** Where the signature sits on a full-height picture. */
const SIGNATURE_BASELINE = 1806;

export const INK = '#ffffff';
export const INK_SOFT = 'rgba(255,255,255,0.722)';
export const INK_FAINT = 'rgba(255,255,255,0.522)';

type Ctx = CanvasRenderingContext2D;
export type Cover = ImageBitmap | null | undefined;

// ── Type ────────────────────────────────────────────────────────────────────

export interface Ink {
  weight: number;
  size: number;
  color: string;
  /** A fraction of the size. */
  tracking: number;
  shaded: boolean;
}

/** Inter, whatever face the app itself is set in: a picture is Auden's, not one screen's. */
const FAMILY = '"Inter", system-ui, sans-serif';

/** The picture's faces, in hand before anything is measured with them. */
export async function shareFonts(): Promise<void> {
  if (!('fonts' in document)) return;
  await Promise.all([500, 600, 700].map((weight) => document.fonts.load(`${weight} 40px "Inter"`, 'Áa').catch(() => [])));
}

/** [shaded] over a backdrop with white lights in it: a soft dark under every letter, and the quieter inks less quiet. */
export function shareType(shaded = false) {
  const ink = (weight: number, tracking: number, usual: string) => (size: number, color = usual): Ink => ({
    weight,
    size,
    tracking,
    shaded,
    color: shaded && color === INK_SOFT ? 'rgba(255,255,255,0.878)' : shaded && color === INK_FAINT ? 'rgba(255,255,255,0.761)' : color,
  });
  return {
    /** Figures and headlines. */
    display: ink(700, -0.025, INK),
    /** Names. */
    title: ink(600, -0.015, INK),
    /** Everything that explains a name. */
    text: ink(500, -0.005, INK_SOFT),
  };
}
export type ShareType = ReturnType<typeof shareType>;

export function use(c: Ctx, ink: Ink): void {
  c.font = `${ink.weight} ${ink.size}px ${FAMILY}`;
  c.letterSpacing = `${ink.size * ink.tracking}px`;
  c.fillStyle = ink.color;
}

export function measure(c: Ctx, text: string, ink: Ink): number {
  use(c, ink);
  return c.measureText(text).width;
}

/** Trims [text] to [width] with an ellipsis, never through the middle of an emoji. */
export function ellipsised(c: Ctx, text: string, ink: Ink, width: number): string {
  use(c, ink);
  if (c.measureText(text).width <= width) return text;
  const letters = [...text];
  let end = letters.length;
  while (end > 1 && c.measureText(`${letters.slice(0, end).join('')}…`).width > width) end--;
  return `${letters.slice(0, end).join('').trimEnd()}…`;
}

/** [ink], brought down until [text] fits [width], but not under [floor]. */
export function fitted(c: Ctx, text: string, ink: Ink, width: number, floor = ink.size * 0.6): Ink {
  const measured = measure(c, text, ink);
  return measured > width ? { ...ink, size: Math.max((ink.size * width) / measured, floor) } : ink;
}

/** One line of [text], trimmed to [width] and set off [align]'s edge at [x]. */
export function line(c: Ctx, text: string, ink: Ink, x: number, baseline: number, width: number, align: 'left' | 'center' | 'right' = 'left'): void {
  const said = ellipsised(c, text, ink, width);
  c.textAlign = align;
  if (ink.shaded) {
    c.shadowColor = 'rgba(0,0,0,0.85)';
    c.shadowBlur = 31;
    c.shadowOffsetY = 2;
  }
  c.fillText(said, x, baseline);
  if (ink.shaded) {
    c.shadowColor = 'transparent';
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
  }
  c.textAlign = 'left';
}

export function wrapped(c: Ctx, text: string, ink: Ink, width: number): string[] {
  use(c, ink);
  const lines: string[] = [];
  let row = '';
  for (const word of text.split(' ').filter(Boolean)) {
    const next = row ? `${row} ${word}` : word;
    if (row && c.measureText(next).width > width) {
      lines.push(row);
      row = word;
    } else row = next;
  }
  if (row) lines.push(row);
  return lines;
}

/** [wrapped] with its lines about as long as each other, so no word is left alone at the end. */
export function balanced(c: Ctx, text: string, ink: Ink, width: number): string[] {
  const wanted = wrapped(c, text, ink, width).length;
  let room = width;
  const holds = (at: number) => {
    const rows = wrapped(c, text, ink, at);
    return rows.length === wanted && rows.every((r) => c.measureText(r).width <= width);
  };
  while (room > width * 0.4 && holds(room - 20)) room -= 20;
  return wrapped(c, text, ink, room);
}

// ── Backdrop ────────────────────────────────────────────────────────────────

const BACKDROP_STEP = 4;
const GRAIN = 256;
/** The colours of the app's own liquid icon, for a picture with no sleeve to take them from. */
const AUDEN_COLORS: readonly (readonly [number, number, number])[] = [[0x16, 0x20, 0x4a], [0x3f, 0x6b, 0xff], [0x8a, 0x6b, 0xff], [0x10, 0x14, 0x26], [0xe7, 0x7f, 0xc4], [0x57, 0xc7, 0xe8]];

const luma = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114;
const wave = (turns: number) => Math.sin(turns * 2 * Math.PI);
const clamp = (v: number, from: number, to: number) => Math.min(Math.max(v, from), to);

/** More colour, and a lightness white type can sit on: 0..1 channels in, 0..255 out. */
export function toned(r: number, g: number, b: number, light: number): [number, number, number] {
  const l = clamp(luma(r, g, b), 0.02, 1);
  const target = (0.1 + 0.4 * l) * light;
  // Less added to what is already vivid, and a ceiling on it: violets and blues weigh so little that bringing them up to the tone would
  // otherwise turn them neon.
  const most = Math.max(r, g, b, 0.02);
  const boost = 1.7 - (0.8 * (most - Math.min(r, g, b))) / most;
  const top = l + (most - l) * boost;
  const scale = Math.min(target / l, 0.66 / top);
  const channel = (v: number) => clamp(Math.trunc(Math.max(l + (v - l) * boost, 0) * scale * 255), 0, 255);
  return [channel(r), channel(g), channel(b)];
}

const SIDE = 7;

/**
 * Averaging a sleeve brings all of it towards one mud. This pushes its light and dark apart again and centres them, so a dim sleeve and a
 * pale one both give a lit backdrop.
 */
function spread(cells: Float32Array): void {
  const lumas = Array.from({ length: SIDE * SIDE }, (_, i) => luma(cells[i * 3]!, cells[i * 3 + 1]!, cells[i * 3 + 2]!));
  const mean = lumas.reduce((a, b) => a + b, 0) / lumas.length;
  const reach = Math.max(0.03, ...lumas.map((l) => Math.abs(l - mean)));
  // A flat sleeve stays nearly flat: there is only so much to find in it.
  const gain = Math.min(0.42 / reach, 3);
  lumas.forEach((l, i) => {
    const by = clamp(0.52 + (l - mean) * gain, 0.06, 1) / Math.max(l, 0.03);
    for (let k = 0; k < 3; k++) cells[i * 3 + k]! *= by;
  });
}

/** A sleeve reduced to a handful of blurred cells. */
function cellsOf(cover: Cover): Float32Array {
  const cells = new Float32Array(SIDE * SIDE * 3);
  let pixels: Uint8ClampedArray | null = null;
  if (cover) {
    // Halving in steps averages the whole sleeve; one jump to seven pixels would only pick at it.
    let from: CanvasImageSource = cover;
    for (let side = SIDE * 16; side >= SIDE; side /= 2) {
      const small = document.createElement('canvas');
      small.width = small.height = side;
      const x = small.getContext('2d', { willReadFrequently: true });
      if (!x) break;
      x.imageSmoothingQuality = 'high';
      x.drawImage(from, 0, 0, side, side);
      from = small;
      if (side === SIDE) {
        try {
          pixels = x.getImageData(0, 0, SIDE, SIDE).data;
        } catch {
          pixels = null;
        }
      }
    }
  }
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const i = y * SIDE + x;
      const color = pixels ? [pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!] : AUDEN_COLORS[(Math.trunc(x / 2) + Math.trunc(y / 2) * 2 + ((x * y) % 3)) % AUDEN_COLORS.length]!;
      for (let k = 0; k < 3; k++) cells[i * 3 + k] = color[k]! / 255;
    }
  if (pixels) spread(cells);
  return cells;
}

const mirrored = (t: number) => 1 - Math.abs(1 - (t - 2 * Math.floor(t / 2)));
const eased = (t: number) => t * t * (3 - 2 * t);

let grain: HTMLCanvasElement | null = null;
/** Too fine to see, and what keeps wide gradients from banding once a chat app recompresses them. */
function grainTile(): HTMLCanvasElement {
  if (grain) return grain;
  grain = document.createElement('canvas');
  grain.width = grain.height = GRAIN;
  const x = grain.getContext('2d');
  if (!x) return grain;
  const data = x.createImageData(GRAIN, GRAIN);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < data.data.length; i += 4) {
    const alpha = Math.floor(random() * 9);
    data.data.fill(random() < 0.5 ? 255 : 0, i, i + 3);
    data.data[i + 3] = alpha;
  }
  x.putImageData(data, 0, 0);
  return grain;
}

/**
 * [cover] melted: its own colours, where they were, stirred until nothing of the picture is left but light. Worked out small and drawn
 * large; a sleeve without colour gives a backdrop without colour rather than an invented one.
 */
export function drawLiquidBackdrop(c: Ctx, cover: Cover, width = SHARE_W, height = SHARE_H): void {
  const cells = cellsOf(cover);
  const w = Math.trunc(width / BACKDROP_STEP);
  const h = Math.max(1, Math.trunc(height / BACKDROP_STEP));
  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  const x = small.getContext('2d');
  if (!x) return;
  const image = x.createImageData(w, h);
  const out = [0, 0, 0];
  // The stir keeps its scale on a short card instead of being squashed into it.
  const tall = h / ((w * 16) / 9);
  for (let py = 0; py < h; py++) {
    const v = (py / h) * tall;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const cx = mirrored(u * 0.8 + 0.1 + 0.2 * wave(v * 1.05 + 0.1) + 0.07 * wave(u * 1.2 + v * 1.7)) * (SIDE - 1);
      const cy = mirrored(v * 0.8 + 0.1 + 0.15 * wave(u * 0.85 + 0.35) + 0.06 * wave(v * 1.9 - u * 0.8)) * (SIDE - 1);
      const x0 = Math.min(Math.trunc(cx), SIDE - 2);
      const y0 = Math.min(Math.trunc(cy), SIDE - 2);
      const fx = eased(cx - x0);
      const fy = eased(cy - y0);
      const at = (y0 * SIDE + x0) * 3;
      for (let k = 0; k < 3; k++) {
        const top = cells[at + k]! * (1 - fx) + cells[at + 3 + k]! * fx;
        const bottom = cells[at + SIDE * 3 + k]! * (1 - fx) + cells[at + SIDE * 3 + 3 + k]! * fx;
        out[k] = top * (1 - fy) + bottom * fy;
      }
      // Lit from above, so that even a flat sleeve has some depth to it.
      const [r, g, b] = toned(out[0]!, out[1]!, out[2]!, 1.12 - (0.34 * py) / h);
      const i = (py * w + px) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = 255;
    }
  }
  x.putImageData(image, 0, 0);
  c.imageSmoothingQuality = 'high';
  c.drawImage(small, 0, 0, width, height);
  const tile = c.createPattern(grainTile(), 'repeat');
  if (!tile) return;
  c.fillStyle = tile;
  c.fillRect(0, 0, width, height);
}

// ── Pieces ──────────────────────────────────────────────────────────────────

function vertical(c: Ctx, top: number, bottom: number, from: number, to: number): CanvasGradient {
  const g = c.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, `rgba(255,255,255,${from})`);
  g.addColorStop(1, `rgba(255,255,255,${to})`);
  return g;
}

export function rounded(c: Ctx, x: number, y: number, w: number, h: number, radius: number): void {
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
}

/** The app's glass: smoked, a little light falling on it from above, and a rim that catches it. */
export function glass(c: Ctx, x: number, y: number, w: number, h: number, radius: number): void {
  rounded(c, x, y, w, h, radius);
  c.fillStyle = 'rgba(0,0,0,0.322)';
  c.fill();
  c.fillStyle = vertical(c, y, y + h, 0.122, 0.031);
  c.fill();
  rounded(c, x + 1, y + 1, w - 2, h - 2, radius - 1);
  c.lineWidth = 2;
  c.strokeStyle = vertical(c, y, y + h, 0.361, 0.078);
  c.stroke();
}

/** A cover cropped to its square; where none loaded, a quiet tile with the app's mark on it. [lift] puts it above the backdrop instead of on it. */
export function sleeve(c: Ctx, cover: Cover, x: number, y: number, size: number, radius: number, lift = false): void {
  c.save();
  if (lift) {
    c.shadowColor = 'rgba(0,0,0,0.45)';
    c.shadowBlur = size * 0.105;
    c.shadowOffsetY = size * 0.045;
  }
  rounded(c, x, y, size, size, radius);
  c.fillStyle = '#2a2a2e';
  c.fill();
  c.restore();
  if (!cover) {
    const height = size * 0.34;
    mark(c, x + (size - height * MARK_RATIO) / 2, y + (size - height) / 2, height, 'rgba(255,255,255,0.4)');
    return;
  }
  c.save();
  rounded(c, x, y, size, size, radius);
  c.clip();
  c.imageSmoothingQuality = 'high';
  const side = Math.min(cover.width, cover.height);
  c.drawImage(cover, (cover.width - side) / 2, (cover.height - side) / 2, side, side, x, y, size, size);
  c.restore();
}

const MARK_RATIO = 1261 / 1435;
const markPath = () => markSvg.match(/\sd="([^"]+)"/)?.[1] ?? '';

/** The mark alone, [height] tall from its top left. Returns its width. */
export function mark(c: Ctx, left: number, top: number, height: number, color = INK): number {
  c.save();
  c.translate(left, top);
  c.scale(height / 1435, height / 1435);
  c.fillStyle = color;
  c.fill(new Path2D(markPath()), 'evenodd');
  c.restore();
  return height * MARK_RATIO;
}

/** The mark and the name, centred: how every one of these pictures is signed. */
export function signature(c: Ctx, type: ShareType, center = SHARE_CENTER, baseline = SIGNATURE_BASELINE): void {
  const name = type.title(44);
  const height = 46;
  const gap = 14;
  const width = measure(c, 'Auden', name);
  const left = center - (height * MARK_RATIO + gap + width) / 2;
  mark(c, left, baseline - 39, height);
  line(c, 'Auden', name, left + height * MARK_RATIO + gap, baseline, width + 1);
}

// ── Covers ──────────────────────────────────────────────────────────────────

/** A picture the canvas may still be read after; null when the host will not allow that. */
export async function loadArt(url: string): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(url);
    return res.ok ? await createImageBitmap(await res.blob()) : null;
  } catch {
    return null;
  }
}

/** Every cover of [urls] at [px], by its own address. */
export async function loadCovers(urls: readonly string[], px = 600): Promise<Map<string, Cover>> {
  const loaded = await Promise.all(urls.map((url) => loadArt(artworkAtPixels(url, px))));
  return new Map(urls.map((url, i) => [url, loaded[i]!]));
}
