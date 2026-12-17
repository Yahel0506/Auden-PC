import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BACKGROUND_STYLES, IMAGE_EFFECTS, TEXT_EFFECTS, type CoverDesign, type CoverLayer, effectDefaults, newImageLayer,
  newLabelLayer, newStickerLayer, newTextLayer,
} from './design';
import { applyImageEffects } from './imageFx';
import { renderCover, renderCoverToBlob } from './render';
import { InertPath2D } from './recordingCanvas';
import type { Surface } from './surface';

// A recording stand-in for OffscreenCanvas and its 2D context: every call and property write goes into LOG, so two
// renders can be compared call by call. Pixel reads and writes keep a real buffer, so pixel effects can be checked.

let LOG: string[] = [];

const fmt = (a: unknown): string => (typeof a === 'number' ? a.toFixed(2) : typeof a === 'object' && a !== null ? 'obj' : String(a));

class FakeCtx {
  constructor(readonly canvas: FakeCanvas) {}

  measureText(s: string) {
    LOG.push(`measure(${s})`);
    return { width: s.length * 10 };
  }

  createLinearGradient() {
    LOG.push('linear');
    return { addColorStop: (o: number, c: string) => LOG.push(`stop(${o.toFixed(2)},${c})`) };
  }

  createRadialGradient() {
    LOG.push('radial');
    return { addColorStop: (o: number, c: string) => LOG.push(`stop(${o.toFixed(2)},${c})`) };
  }

  createPattern() {
    LOG.push('pattern');
    return {};
  }

  createImageData(w: number, h: number) {
    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  }

  getImageData(_x: number, _y: number, w: number, h: number) {
    LOG.push('getImageData');
    return { width: w, height: h, data: new Uint8ClampedArray(this.canvas.store ?? new Uint8ClampedArray(w * h * 4)) };
  }

  putImageData(img: { data: Uint8ClampedArray }) {
    LOG.push('putImageData');
    this.canvas.store = new Uint8ClampedArray(img.data);
  }

  drawImage(src: unknown, ...args: number[]) {
    const name = (src as { constructor: { name: string } }).constructor.name;
    LOG.push(`drawImage(${name},${args.map(fmt).join(',')})`);
    // Copying a whole surface at the origin keeps its pixels, which is what the pixel effects rely on.
    if (src instanceof FakeCanvas && src.store && args[0] === 0 && args[1] === 0 && src.width === this.canvas.width && src.height === this.canvas.height) {
      this.canvas.store = new Uint8ClampedArray(src.store);
    }
  }
}

for (const m of [
  'save', 'restore', 'translate', 'rotate', 'scale', 'setTransform', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'arc', 'arcTo', 'rect',
  'clip', 'fill', 'fillRect', 'fillText', 'strokeText', 'stroke', 'ellipse', 'quadraticCurveTo', 'bezierCurveTo', 'setLineDash',
  'clearRect',
]) {
  Object.defineProperty(FakeCtx.prototype, m, {
    value(this: unknown, ...args: unknown[]) {
      LOG.push(`${m}(${args.map(fmt).join(',')})`);
    },
  });
}

for (const p of ['fillStyle', 'strokeStyle', 'globalAlpha', 'globalCompositeOperation', 'font', 'filter', 'lineWidth', 'lineJoin', 'lineCap', 'textAlign', 'textBaseline', 'imageSmoothingEnabled', 'imageSmoothingQuality', 'letterSpacing', 'fontVariantCaps', 'fontStretch', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY']) {
  Object.defineProperty(FakeCtx.prototype, p, {
    configurable: true,
    get(this: Record<string, unknown>) {
      return this[`_${p}`];
    },
    set(this: Record<string, unknown>, v: unknown) {
      LOG.push(`${p}=${fmt(v)}`);
      this[`_${p}`] = v;
    },
  });
}

class FakeCanvas {
  store: Uint8ClampedArray | null = null;
  private readonly ctx: FakeCtx;

  constructor(readonly width: number, readonly height: number) {
    LOG.push(`surface ${width}x${height}`);
    this.ctx = new FakeCtx(this);
  }

  getContext() {
    return this.ctx;
  }

  convertToBlob() {
    LOG.push('convertToBlob');
    return Promise.resolve(new Blob(['png'], { type: 'image/png' }));
  }
}

const IMAGES = new Map<string, CanvasImageSource>([['pic', { width: 40, height: 20 } as unknown as CanvasImageSource]]);
const RED = 0xffff3b30;
const BLUE = 0xff0a84ff;

beforeEach(() => {
  LOG = [];
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
  vi.stubGlobal('Path2D', InertPath2D);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Renders [design] on a fresh fake surface and returns the call log. */
function render(design: CoverDesign, side = 64, images = IMAGES): string[] {
  LOG = [];
  const surface = new FakeCanvas(side, side);
  renderCover(surface.getContext() as unknown as CanvasRenderingContext2D, design, side, images);
  return [...LOG];
}

const design = (layers: CoverLayer[], style: CoverDesign['background']['style'] = 'VERTICAL', grain = 0): CoverDesign => ({
  background: { style, colors: [RED, BLUE], seed: 5, grain },
  layers,
});

describe('backgrounds', () => {
  it.each(BACKGROUND_STYLES)('draws the %s background without failing', (style) => {
    const log = render(design([], style, 0.4));
    expect(log.length).toBeGreaterThan(2);
  });

  it('draws a single-colour background as a pair of that colour', () => {
    const log = render({ background: { style: 'VERTICAL', colors: [RED], seed: 1, grain: 0 }, layers: [] });
    const stops = log.filter((l) => l.startsWith('stop(')).map((l) => l.slice(l.indexOf(',') + 1, -1));
    expect(stops).toEqual(['rgba(255,59,48,1)', 'rgba(255,59,48,1)']);
  });
});

describe('layers', () => {
  it.each(TEXT_EFFECTS)('sets text with the %s effect', (effect) => {
    const text = { ...newTextLayer(1, 'Sunday mix', { fill: 0xffffd60a }), effect, ...effectDefaults(effect) };
    const log = render(design([text]));
    expect(log.some((l) => l.startsWith('fillText(Sunday,'))).toBe(true);
    expect(log.some((l) => l.startsWith('drawImage(FakeCanvas'))).toBe(true);
  });

  it('draws outlined, leaning, stretched and faded text', () => {
    const text = newTextLayer(1, 'Hello\nthere', { stroke: 0xff000000, slant: 0.5, stretch: 1.6, opacity: 0.5, caps: true, font: 'SMALLCAPS', spacing: 0.1, leading: 1.2 });
    const log = render(design([text]));
    expect(log.some((l) => l.startsWith('strokeText(HELLO,'))).toBe(true);
    expect(log).toContain('globalAlpha=0.50');
  });

  it('draws labels and stickers as their own drawings', () => {
    const log = render(design([
      newLabelLayer(2, 'NEON', 'Road trip', '12 songs'),
      newStickerLayer(3, 'FLIP_PHONE'),
    ]));
    expect(log.filter((l) => l.startsWith('fill(')).length).toBeGreaterThan(1);
  });

  it('draws a picture with every effect, cut to a circle', () => {
    const effects = Object.fromEntries(IMAGE_EFFECTS.map((e) => [e, 0.5]));
    const log = render(design([{ ...newImageLayer(4, 'pic', effects, 'CIRCLE'), rotation: 20, scale: 0.7 }]));
    expect(log.some((l) => l.startsWith('drawImage(FakeCanvas'))).toBe(true);
  });

  it('skips a picture whose blob is missing', () => {
    const log = render(design([newImageLayer(4, 'missing')]));
    expect(log.some((l) => l.startsWith('drawImage(FakeCanvas'))).toBe(false);
  });

  it('draws the layers bottom first, in the order they are listed', () => {
    const a = render(design([newLabelLayer(1, 'GLASS', 'a'), newStickerLayer(2, 'LOGO')]));
    const b = render(design([newStickerLayer(2, 'LOGO'), newLabelLayer(1, 'GLASS', 'a')]));
    expect(a).not.toEqual(b);
  });
});

describe('determinism', () => {
  it('draws the same calls for the same design, and different ones for another seed', () => {
    const base = design([newTextLayer(1, 'Mix', { effect: 'WAVE', ...effectDefaults('WAVE') })], 'MESH');
    const first = render(base);
    expect(render(base)).toEqual(first);
    const other = { ...base, background: { ...base.background, seed: 6 } };
    expect(render(other)).not.toEqual(first);
  });
});

describe('renderCoverToBlob', () => {
  it('resolves to a PNG blob from an OffscreenCanvas', async () => {
    const blob = await renderCoverToBlob(design([newLabelLayer(1, 'GLASS', 'Hi')]), 32, IMAGES);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('image/png');
    expect(LOG).toContain('convertToBlob');
  });
});

describe('image effects', () => {
  const pixels = (s: Surface) => [...((s as unknown as FakeCanvas).store ?? [])];
  const surfaceWith = (rgba: number[]): Surface => {
    const s = new FakeCanvas(1, 1);
    s.store = new Uint8ClampedArray(rgba);
    return s as unknown as Surface;
  };

  it('inverts pixels channel by channel', () => {
    expect(pixels(applyImageEffects(surfaceWith([10, 20, 30, 255]), { INVERT: 1 }))).toEqual([245, 235, 225, 255]);
  });

  it('greyscales a pixel to its luma', () => {
    expect(pixels(applyImageEffects(surfaceWith([255, 0, 0, 255]), { GRAYSCALE: 1 }))).toEqual([54, 54, 54, 255]);
  });

  it('leaves a picture as it is with no effects set', () => {
    expect(pixels(applyImageEffects(surfaceWith([9, 8, 7, 255]), {}))).toEqual([9, 8, 7, 255]);
  });
});
