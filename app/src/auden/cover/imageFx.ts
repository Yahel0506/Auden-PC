/**
 * What can be done to a picture on the cover, any number at once. Each effect has a strength from 0 to 1, and they run
 * in a fixed order (the order of IMAGE_EFFECTS): colour first, then the picture's detail, then the light, then the cut
 * of its outline, so the result does not depend on the order they were switched on in.
 */
import {
  BRAND, type ImageEffect, type ImageEffects, type ImageShape, IMAGE_EFFECTS, clamp, mulberry32,
} from './design';
import { type Ctx2D, type Surface, copySurface, ctx2d, makeSurface, roundRectPath } from './surface';

const WORK_SIDE = 900;
const TAU = Math.PI * 2;

type Pixels = Uint8ClampedArray;
type Fx = (src: Surface, amount: number) => Surface;

/** A picture as the cover draws it: scaled to at most WORK_SIDE, with its effects, cut to its shape. */
export function imageLayerSurface(
  src: CanvasImageSource, srcW: number, srcH: number, effects: ImageEffects, shape: ImageShape,
): Surface {
  const big = Math.max(srcW, srcH);
  const k = big > WORK_SIDE ? WORK_SIDE / big : 1;
  const work = scaled(src, Math.max(1, Math.floor(srcW * k)), Math.max(1, Math.floor(srcH * k)), true);
  return shapeImage(applyImageEffects(work, effects), shape);
}

/** Runs the effects that are set, in IMAGE_EFFECTS order. */
export function applyImageEffects(src: Surface, effects: ImageEffects): Surface {
  let b = src;
  for (const fx of IMAGE_EFFECTS) {
    const amount = effects[fx];
    if (amount !== undefined) b = FX[fx](b, clamp(amount, 0, 1));
  }
  return b;
}

const FX: Record<ImageEffect, Fx> = {
  GRAYSCALE: grayscale,
  SEPIA: sepia,
  DUOTONE: duotone,
  INVERT: invert,
  POSTERIZE: posterize,
  BLUR: blur,
  PIXELATE: pixelate,
  HALFTONE: halftone,
  GLITCH: glitch,
  GLOW: glow,
  VIGNETTE: vignette,
};

// ---- Helpers ----

const px = (d: Pixels, i: number): number => d[i] ?? 0;

/** A copy of [src] with every pixel's channels rewritten by [f] (alpha is left as it is). */
function mapPixels(src: Surface, f: (d: Pixels, i: number) => void): Surface {
  const out = copySurface(src);
  const c = ctx2d(out);
  const img = c.getImageData(0, 0, out.width, out.height);
  for (let i = 0; i < img.data.length; i += 4) f(img.data, i);
  c.putImageData(img, 0, 0);
  return out;
}

/** [src] drawn at [w] by [h]. */
function scaled(src: CanvasImageSource, w: number, h: number, smooth: boolean): Surface {
  const out = makeSurface(w, h);
  const c = ctx2d(out);
  c.imageSmoothingEnabled = smooth;
  c.imageSmoothingQuality = 'high';
  c.drawImage(src, 0, 0, w, h);
  return out;
}

/** Moves channel [k] of the pixel at [i] toward [target] by [amount] (0 keeps it, 1 is [target]). */
function lerpPixel(d: Pixels, i: number, k: number, target: number, amount: number): void {
  d[i + k] = px(d, i + k) + (target - px(d, i + k)) * amount;
}

const luma = (r: number, g: number, b: number): number => 0.213 * r + 0.715 * g + 0.072 * b;

// ---- Colour ----

function grayscale(src: Surface, amount: number): Surface {
  const s = 1 - amount;
  return mapPixels(src, (d, i) => {
    const r = px(d, i), g = px(d, i + 1), b = px(d, i + 2);
    const l = luma(r, g, b);
    d[i] = l + s * (r - l);
    d[i + 1] = l + s * (g - l);
    d[i + 2] = l + s * (b - l);
  });
}

function sepia(src: Surface, amount: number): Surface {
  return mapPixels(src, (d, i) => {
    const r = px(d, i), g = px(d, i + 1), b = px(d, i + 2);
    lerpPixel(d, i, 0, 0.393 * r + 0.769 * g + 0.189 * b, amount);
    lerpPixel(d, i, 1, 0.349 * r + 0.686 * g + 0.168 * b, amount);
    lerpPixel(d, i, 2, 0.272 * r + 0.534 * g + 0.131 * b, amount);
  });
}

/** Shadows to deep violet, lights to coral: the picture's tones mapped onto two of Auden's colours. */
function duotone(src: Surface, amount: number): Surface {
  const dark = [BRAND.VIOLET >>> 16 & 255, BRAND.VIOLET >>> 8 & 255, BRAND.VIOLET & 255].map((v) => v * 0.35);
  const light = [BRAND.SUN >>> 16 & 255, BRAND.SUN >>> 8 & 255, BRAND.SUN & 255];
  return mapPixels(src, (d, i) => {
    const l = luma(px(d, i), px(d, i + 1), px(d, i + 2)) / 255;
    for (let k = 0; k < 3; k++) {
      const dc = dark[k] ?? 0;
      lerpPixel(d, i, k, dc + ((light[k] ?? 0) - dc) * l, amount);
    }
  });
}

function invert(src: Surface, amount: number): Surface {
  return mapPixels(src, (d, i) => {
    for (let k = 0; k < 3; k++) lerpPixel(d, i, k, 255 - px(d, i + k), amount);
  });
}

/** Fewer levels per channel as the strength grows. */
function posterize(src: Surface, amount: number): Surface {
  const levels = clamp(Math.round(8 - amount * 6), 2, 8);
  const step = 255 / (levels - 1);
  const q = (c: number) => clamp(Math.round(Math.round(c / step) * step), 0, 255);
  return mapPixels(src, (d, i) => {
    for (let k = 0; k < 3; k++) d[i + k] = q(px(d, i + k));
  });
}

/** One channel only, the others zeroed. */
function channel(src: Surface, keep: number): Surface {
  return mapPixels(src, (d, i) => {
    for (let k = 0; k < 3; k++) if (k !== keep) d[i + k] = 0;
  });
}

// ---- Detail ----

/** Taken down a few times by half and brought back up: a soft blur at a fraction of the cost. */
function blur(src: Surface, amount: number): Surface {
  let small = src;
  let halves = 1 + Math.round(amount * 4);
  while (halves > 0 && Math.min(small.width, small.height) > 8) {
    halves--;
    small = scaled(small, Math.floor(small.width / 2), Math.floor(small.height / 2), true);
  }
  return scaled(small, src.width, src.height, true);
}

function pixelate(src: Surface, amount: number): Surface {
  const block = Math.round(3 + amount * 40);
  const small = scaled(src, Math.max(2, Math.floor(src.width / block)), Math.max(2, Math.floor(src.height / block)), false);
  return scaled(small, src.width, src.height, false);
}

/** Dots on black, each as large as the picture is dark under it and in the colour that is there. */
function halftone(src: Surface, amount: number): Surface {
  const cell = 6 + amount * 16;
  const sw = Math.max(1, Math.round(src.width / cell));
  const sh = Math.max(1, Math.round(src.height / cell));
  const pixels = ctx2d(scaled(src, sw, sh, true)).getImageData(0, 0, sw, sh).data;
  const out = makeSurface(src.width, src.height);
  const c = ctx2d(out);
  c.fillStyle = '#000';
  c.fillRect(0, 0, out.width, out.height);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = (y * sw + x) * 4;
    const r = px(pixels, i), g = px(pixels, i + 1), b = px(pixels, i + 2);
    const lum = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
    c.fillStyle = `rgb(${r},${g},${b})`;
    c.beginPath();
    c.arc((x + 0.5) * src.width / sw, (y + 0.5) * src.height / sh, cell * (0.12 + 0.5 * lum), 0, TAU);
    c.fill();
  }
  return out;
}

/** The colour channels pulled apart, and a few torn strips across the picture. */
function glitch(src: Surface, amount: number): Surface {
  const shift = amount * 0.05 * src.width;
  const out = makeSurface(src.width, src.height);
  const c = ctx2d(out);
  c.fillStyle = '#000';
  c.fillRect(0, 0, out.width, out.height);
  c.globalCompositeOperation = 'lighter';
  c.drawImage(channel(src, 0), -shift, 0);
  c.drawImage(channel(src, 1), 0, 0);
  c.drawImage(channel(src, 2), shift, 0);
  c.globalCompositeOperation = 'source-over';

  const torn = copySurface(out);
  const rng = mulberry32(src.width + src.height);
  const strips = 2 + Math.round(amount * 6);
  for (let n = 0; n < strips; n++) {
    const y0 = Math.floor(rng() * (src.height - 4));
    const h = 3 + Math.floor(rng() * Math.max(4, Math.round(src.height * 0.06)));
    const dx = (rng() * 2 - 1) * shift * 3;
    c.save();
    c.beginPath();
    c.rect(0, y0, src.width, h);
    c.clip();
    c.drawImage(torn, dx, 0);
    c.restore();
  }
  return out;
}

/** A bloom: the picture, blurred, laid over itself so that its lights spill. */
function glow(src: Surface, amount: number): Surface {
  const out = copySurface(src);
  const c = ctx2d(out);
  c.globalCompositeOperation = 'screen';
  c.globalAlpha = amount;
  c.drawImage(blur(src, 0.8), 0, 0, out.width, out.height);
  return out;
}

function vignette(src: Surface, amount: number): Surface {
  const out = copySurface(src);
  const c = ctx2d(out);
  const cx = src.width / 2;
  const cy = src.height / 2;
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(src.width, src.height) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.45, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${Math.round(amount * 235) / 255})`);
  c.fillStyle = g;
  c.fillRect(0, 0, out.width, out.height);
  return out;
}

/** The picture cut to its outline: a rectangle keeps the picture as it is. */
function shapeImage(src: Surface, shape: ImageShape): Surface {
  if (shape === 'RECTANGLE') return src;
  const w = src.width;
  const h = src.height;
  const out = makeSurface(w, h);
  const c: Ctx2D = ctx2d(out);
  c.beginPath();
  if (shape === 'CIRCLE') c.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, TAU);
  else roundRectPath(c, 0, 0, w, h, Math.min(w, h) * 0.14);
  c.fill();
  c.globalCompositeOperation = 'source-in';
  c.drawImage(src, 0, 0);
  return out;
}
