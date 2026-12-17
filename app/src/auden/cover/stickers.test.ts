import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newStickerLayer } from './design';
import { STICKER_KINDS, drawSticker, drawStickerPreview, stickerAspect } from './stickers';
import { balanced, installRecording, paints } from './recordingCanvas';
import type { Surface } from './surface';

let rec: ReturnType<typeof installRecording>;

beforeEach(() => {
  rec = installRecording();
});

afterEach(() => {
  rec.restore();
});

describe('sticker kinds', () => {
  it('lists the 30 kinds, in the five looks', () => {
    expect(STICKER_KINDS).toHaveLength(30);
    const groups = new Set(STICKER_KINDS.map((s) => s.group));
    expect([...groups].sort()).toEqual(['AUDEN', 'FUTURE', 'GRAPHIC', 'VINTAGE', 'Y2K']);
  });

  it.each(STICKER_KINDS.map((s) => s.kind))('draws the %s sticker with paint, leaving the context balanced', (kind) => {
    drawSticker(rec.canvas(64, 64).getContext(), newStickerLayer(1, kind), 512);
    expect(paints(rec.log).length).toBeGreaterThan(0);
    expect(balanced(rec.log)).toBe(true);
  });

  it.each(STICKER_KINDS.map((s) => s.kind))('gives the %s sticker a height as a share of its width', (kind) => {
    const a = stickerAspect(kind);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThanOrEqual(1);
  });

  it('sets the unit to 0.15 of the cover side, so the square is 0.3 across', () => {
    drawSticker(rec.canvas(64, 64).getContext(), { ...newStickerLayer(1, 'LOGO'), scale: 1 }, 512);
    // The unit is side * 0.15, so the sticker's square is 0.3 of the cover across.
    expect(rec.log).toContain('scale(76.80,76.80)');
  });

  it('draws a preview of a sticker in a surface of its own, balanced', () => {
    drawStickerPreview(rec.canvas(96, 96) as unknown as Surface, 'FLIP_PHONE');
    expect(rec.log).toContain('clearRect(0,0,96,96)');
    expect(paints(rec.log).length).toBeGreaterThan(0);
    expect(balanced(rec.log)).toBe(true);
  });
});
