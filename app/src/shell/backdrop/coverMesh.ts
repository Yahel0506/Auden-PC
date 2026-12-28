import { fromHsl, toHsl } from '@/lib/artPalette';
import type { Rgb } from '@/lib/meshPalette';
import { boxBlurred, coverPixels, rememberedByCover } from './coverPixels';

/**
 * Continuation's colours, read as the phone reads them (ArtworkMeshBackdrop.kt, meshOf): the sleeve averaged into a
 * square of means, the row against its bottom edge kept in place and every other flipped and carried sideways, so it
 * goes on from the cover without reading as its reflection.
 */
const MESH_PX = 120;
const MESH_GRID = 6;
export const MESH_TEX = 64;
const COVER_GRID = 12;
const COVER_BLUR_RADIUS = 3;
const BLUR_TOP = 1;
const BLUR_BOTTOM = 3;
const BLUR_PASSES = 2;
const BLUR_PEAK = 0.5;
const VIBRANCE = 1.12;
const FLOOR = 0.045;
const SOFT_PASSES = 3;

export interface CoverMesh {
  /** From the cover's edge down. */
  image: Uint8ClampedArray<ArrayBuffer>;
  /** The same, blurrier, for the lyrics and the queue. */
  soft: Uint8ClampedArray<ArrayBuffer>;
  /** What stands behind the artwork: the cover, blurred, the right way up. */
  cover: Uint8ClampedArray<ArrayBuffer>;
}

export const smoothstep = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** The averaging greys a colour: this gives back about what it took, and lifts pure black a hair. */
function lifted(rgb: Rgb): Rgb {
  const [h, s, l] = toHsl(rgb);
  return fromHsl(h, Math.min(1, s * VIBRANCE), Math.max(FLOOR, l));
}

function averaged(pixels: Uint8ClampedArray, side: number, grid: number, flipped: boolean): Rgb[] {
  const sums = Array.from({ length: grid * grid }, () => [0, 0, 0, 0]);
  for (let y = 0; y < side; y++) {
    const row = Math.floor(((flipped ? side - 1 - y : y) * grid) / side);
    for (let x = 0; x < side; x++) {
      const cell = sums[row * grid + Math.floor((x * grid) / side)]!;
      const i = (y * side + x) * 4;
      cell[0]! += pixels[i]!;
      cell[1]! += pixels[i + 1]!;
      cell[2]! += pixels[i + 2]!;
      cell[3]!++;
    }
  }
  return sums.map(([r, g, b, n]) => lifted([r! / n!, g! / n!, b! / n!]));
}

/** Always the same for the same cover, so a colour never changes place under it. */
function seedOf(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(31, hash) + text.charCodeAt(i)) | 0;
  hash ^= hash >>> 15;
  return (Math.imul(hash, 0x2c1b3c6d) ^ (hash >>> 12)) >>> 0;
}

/** Every row but the first carried sideways by one amount, and mirrored half the time: each keeps its neighbours. */
export function rotatedBelowSeam(cells: Rgb[], grid: number, seed: number): Rgb[] {
  const mirror = (seed & 1) === 1;
  const shift = (seed >>> 1) % grid;
  return cells.map((cell, i) => {
    const row = Math.floor(i / grid);
    if (row === 0) return cell;
    const x = i % grid;
    return cells[row * grid + (((mirror ? grid - 1 - x : x) + shift) % grid)]!;
  });
}

function resampled(cells: Rgb[], grid: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(MESH_TEX * MESH_TEX * 4));
  const axis = Array.from({ length: MESH_TEX }, (_, t) => {
    const f = ((t + 0.5) / MESH_TEX) * grid - 0.5;
    const from = Math.min(grid - 1, Math.max(0, Math.floor(f)));
    return { from, to: Math.min(grid - 1, from + 1), w: smoothstep(f - from) };
  });
  axis.forEach((v, ty) =>
    axis.forEach((h, tx) => {
      const i = (ty * MESH_TEX + tx) * 4;
      for (let c = 0; c < 3; c++) {
        const at = (row: number, col: number) => cells[row * grid + col]![c]!;
        const top = at(v.from, h.from) + (at(v.from, h.to) - at(v.from, h.from)) * h.w;
        const foot = at(v.to, h.from) + (at(v.to, h.to) - at(v.to, h.from)) * h.w;
        out[i + c] = top + (foot - top) * v.w;
      }
      out[i + 3] = 255;
    }),
  );
  return out;
}

/** [from] turning into [to] row by row, by [weight] of how far down the row is. */
function blendRows(from: Uint8ClampedArray, to: Uint8ClampedArray, weight: (at: number) => number): void {
  for (let row = 0; row < MESH_TEX; row++) {
    const w = smoothstep(weight(row / (MESH_TEX - 1)));
    for (let x = 0; x < MESH_TEX * 4; x++) {
      const i = row * MESH_TEX * 4 + x;
      from[i] = from[i]! + (to[i]! - from[i]!) * w;
    }
  }
}

export function meshOf(pixels: Uint8ClampedArray, side: number, seed: number): CoverMesh {
  const base = resampled(rotatedBelowSeam(averaged(pixels, side, MESH_GRID, true), MESH_GRID, seed), MESH_GRID);
  const image = boxBlurred(base, MESH_TEX, BLUR_TOP, BLUR_PASSES);
  // The blur deepens down the screen, and is at its heaviest from the middle on.
  blendRows(image, boxBlurred(base, MESH_TEX, BLUR_BOTTOM, BLUR_PASSES), (at) => at / BLUR_PEAK);
  const cover = boxBlurred(resampled(averaged(pixels, side, COVER_GRID, false), COVER_GRID), MESH_TEX, COVER_BLUR_RADIUS, BLUR_PASSES);
  return { image, cover, soft: boxBlurred(image, MESH_TEX, Math.max(2, Math.floor(MESH_TEX / 12)), SOFT_PASSES) };
}

export const coverMeshes = rememberedByCover(async (url) => {
  const { data } = await coverPixels(url, MESH_PX);
  return meshOf(data, MESH_PX, seedOf(url));
}, 64);
