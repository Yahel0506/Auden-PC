/**
 * The browser side of the layer geometry: text measured on a canvas in the renderer's own font, pictures' proportions
 * from the bitmaps, and the plates' sizes from labels.ts. Where there is no 2D canvas (a test environment without one)
 * the measures are estimates, so the editor still lays out; nothing is drawn there.
 */
import { type LabelLayer } from '../design';
import { labelSize } from '../labels';
import { type LayerEnv } from './editorState';

let measurer: CanvasRenderingContext2D | null | undefined;

function measuringContext(): CanvasRenderingContext2D | null {
  if (measurer === undefined) {
    try {
      measurer = typeof document === 'undefined' ? null : (document.createElement('canvas').getContext('2d') ?? null);
    } catch {
      measurer = null;
    }
  }
  return measurer;
}

/** Whether 2D canvases can be drawn on here. */
export function hasCanvas(): boolean {
  return measuringContext() !== null;
}

/** The advance of [text] in [font], with [letterSpacing] px between letters. */
export function measureText(text: string, font: string, letterSpacing: number): number {
  const c = measuringContext();
  if (!c) {
    // About the width of a Latin letter at the font's size, for the layout where no canvas can measure.
    const px = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
    return [...text].length * (px * 0.56 + letterSpacing);
  }
  c.font = font;
  (c as unknown as { letterSpacing: string }).letterSpacing = `${letterSpacing}px`;
  return c.measureText(text).width;
}

/** Height over width of a picture, from its bitmap. */
function aspectOf(src: CanvasImageSource | undefined): number {
  const s = src as { width?: number; height?: number } | undefined;
  if (!s?.width || !s.height) return 1;
  return s.height / s.width;
}

/** The layer geometry for the pictures in [images] (keyed by blob id). */
export function makeLayerEnv(images: ReadonlyMap<string, CanvasImageSource>): LayerEnv {
  return {
    measure: measureText,
    imageAspect: (blobId) => aspectOf(images.get(blobId)),
    labelSize: (layer: LabelLayer, side: number) => (hasCanvas() ? labelSize(layer, side) : [side * 0.5, side * 0.14]),
  };
}
