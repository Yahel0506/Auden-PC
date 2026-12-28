import { artworkAtPixels } from '@/lib/artwork';

/** A cover's pixels, RGBA, at [side] x [side]. Rejects when it cannot be loaded or read. */
export async function coverPixels(url: string, side: number): Promise<ImageData> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  image.decoding = 'async';
  // 226px: a size the CDN already has for the shelves (lib/artwork.ts).
  image.src = artworkAtPixels(url, 226);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No canvas');
  context.imageSmoothingQuality = 'high';
  // Cropped to its middle square, as ContentScale.Crop does.
  const short = Math.min(image.naturalWidth, image.naturalHeight);
  context.drawImage(image, (image.naturalWidth - short) / 2, (image.naturalHeight - short) / 2, short, short, 0, 0, side, side);
  return context.getImageData(0, 0, side, side);
}

/** One box blur along rows or columns, edges held. Alpha is left opaque. */
function boxPass(from: Uint8ClampedArray, to: Uint8ClampedArray, side: number, radius: number, rows: boolean): void {
  const span = radius * 2 + 1;
  const step = rows ? 4 : side * 4;
  const line = rows ? side * 4 : 4;
  for (let fixed = 0; fixed < side; fixed++) {
    const start = fixed * line;
    for (let c = 0; c < 3; c++) {
      const at = (i: number) => from[start + Math.min(side - 1, Math.max(0, i)) * step + c]!;
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < side; i++) {
        to[start + i * step + c] = Math.round(sum / span);
        sum += at(i + radius + 1) - at(i - radius);
      }
    }
  }
}

/** [pixels] (square, RGBA) after [passes] box blurs of [radius], which approach a Gaussian. */
export function boxBlurred(pixels: Uint8ClampedArray, side: number, radius: number, passes: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(pixels.length));
  out.set(pixels);
  const scratch = new Uint8ClampedArray(out);
  for (let i = 0; i < passes; i++) {
    boxPass(out, scratch, side, radius, true);
    boxPass(scratch, out, side, radius, false);
  }
  return out;
}

/** Answers by cover address: asked for once at a time, and the last few kept. A failure is asked for again next time. */
export function rememberedByCover<T>(make: (url: string) => Promise<T>, max: number, drop?: (value: T) => void) {
  const known = new Map<string, T>();
  const pending = new Map<string, Promise<T>>();
  const peek = (url: string | null | undefined): T | null => (url ? (known.get(url) ?? null) : null);
  const load = (url: string): Promise<T> => {
    const value = known.get(url);
    if (value !== undefined) {
      // The one just asked for is the last to go.
      known.delete(url);
      known.set(url, value);
      return Promise.resolve(value);
    }
    let ask = pending.get(url);
    if (!ask) {
      ask = make(url)
        .then((made) => {
          known.set(url, made);
          if (known.size > max) {
            const [oldest, gone] = known.entries().next().value!;
            known.delete(oldest);
            drop?.(gone);
          }
          return made;
        })
        .finally(() => pending.delete(url));
      pending.set(url, ask);
    }
    return ask;
  };
  return { peek, load };
}
