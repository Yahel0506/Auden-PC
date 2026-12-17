import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_STYLES, BLACK, CoverPalette, IMAGE_EFFECTS, TEXT_EFFECTS, WHITE, bringForward, effectDefaults,
  mulberry32, newImageLayer, newLabelLayer, newStickerLayer, newTextLayer, nextLayerId, parseDesign, placed,
  randomBackground, randomizeText, sendBackward, serializeDesign, shade, mix, type CoverDesign, type CoverLayer,
} from './design';

const RED = CoverPalette.hues[0] ?? 0;

describe('mulberry32', () => {
  it('gives the same sequence for the same seed, floats in [0, 1)', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const seq = Array.from({ length: 50 }, () => a());
    expect(seq).toEqual(Array.from({ length: 50 }, () => b()));
    for (const v of seq) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('differs between seeds', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe('palette', () => {
  it('shades from black through the base to white', () => {
    expect(shade(RED, 0)).toBe(BLACK);
    expect(shade(RED, 0.5)).toBe(RED);
    expect(shade(RED, 1)).toBe(WHITE);
  });

  it('mixes channel by channel and keeps the alpha opaque', () => {
    expect(mix(BLACK, WHITE, 0.5)).toBe(0xff7f7f7f);
    expect(mix(RED, RED, 0)).toBe(RED);
    expect(mix(0xff000000, 0xff00ff00, 1) >>> 24).toBe(0xff);
  });

  it('gives the same random colour for the same seed, always within the shade range', () => {
    const colour = (seed: number) => CoverPalette.random(mulberry32(seed));
    expect(colour(9)).toBe(colour(9));
    for (let seed = 0; seed < 20; seed++) {
      const c = colour(seed);
      expect(c >>> 24).toBe(0xff);
    }
  });
});

describe('randomBackground', () => {
  it('is deterministic for a seed and uses two colours of a patterned or linear style', () => {
    const a = randomBackground(mulberry32(3));
    expect(randomBackground(mulberry32(3))).toEqual(a);
    expect(a.colors).toHaveLength(2);
    expect(['VERTICAL', 'RADIAL', 'CORNERS', 'MESH', 'AURORA']).toContain(a.style);
    expect(a.grain).toBe(0);
  });
});

describe('factories and effects', () => {
  it('sets a new text to the Android defaults', () => {
    const t = newTextLayer(4, 'Hi');
    expect(t).toMatchObject({
      kind: 'text', id: 4, text: 'Hi', size: 100, weight: 700, slant: 0, fill: WHITE, stroke: null,
      effect: 'NONE', effectA: 3, effectB: 8, spacing: 0, leading: 1, caps: false, opacity: 1, font: 'PRO',
      stretch: 1, cx: 0.5, cy: 0.5, scale: 1, rotation: 0,
    });
  });

  it('gives every effect its two starting numbers, and the STACK and FLAG pair the same', () => {
    for (const e of TEXT_EFFECTS) {
      const { effectA, effectB } = effectDefaults(e);
      expect(Number.isFinite(effectA) && Number.isFinite(effectB)).toBe(true);
    }
    expect(effectDefaults('STACK')).toEqual(effectDefaults('FLAG'));
    expect(effectDefaults('EXTRUDE')).toEqual({ effectA: 14, effectB: 45 });
  });

  it('randomizes a text deterministically, with the effect defaults it lands on', () => {
    const base = newTextLayer(1, 'Mix');
    const r1 = randomizeText(base, mulberry32(11));
    expect(randomizeText(base, mulberry32(11))).toEqual(r1);
    expect(TEXT_EFFECTS).toContain(r1.effect);
    expect(r1).toMatchObject(effectDefaults(r1.effect));
  });
});

describe('placed', () => {
  it('changes only the placement fields and does not touch the original', () => {
    const layer = newLabelLayer(2, 'GLASS', 'Road trip', '12 songs');
    const moved = placed(layer, { cx: 0.2, rotation: 30 });
    expect(moved).toEqual({ ...layer, cx: 0.2, rotation: 30 });
    expect(layer.cx).toBe(0.5);
    expect(moved.kind).toBe('label');
    expect(moved.id).toBe(2);
  });
});

describe('z-order', () => {
  const layers: CoverLayer[] = [
    newTextLayer(1, 'a'), newStickerLayer(2, 'LOGO'), newImageLayer(3, 'blob'),
  ];
  const ids = (ls: CoverLayer[]) => ls.map((l) => l.id);

  it('brings a layer forward and sends it back one step, without mutating the input', () => {
    expect(ids(bringForward(layers, 1))).toEqual([2, 1, 3]);
    expect(ids(sendBackward(layers, 3))).toEqual([1, 3, 2]);
    expect(ids(layers)).toEqual([1, 2, 3]);
  });

  it('leaves the ends and unknown ids where they are', () => {
    expect(ids(bringForward(layers, 3))).toEqual([1, 2, 3]);
    expect(ids(sendBackward(layers, 1))).toEqual([1, 2, 3]);
    expect(ids(bringForward(layers, 99))).toEqual([1, 2, 3]);
  });

  it('picks an unused id', () => {
    expect(nextLayerId({ background: randomBackground(mulberry32(1)), layers })).toBe(4);
  });
});

describe('serialization', () => {
  const design: CoverDesign = {
    background: { style: 'AURORA', colors: [RED, 0xff0a84ff], seed: 42, grain: 0.25 },
    layers: [
      { ...newTextLayer(1, 'Sunday'), stroke: 0xff112233, effect: 'ECHO', effectA: 4, effectB: 14, caps: true, font: 'SCRIPT', stretch: 1.5 },
      newLabelLayer(2, 'CASSETTE', 'Mix', '60 songs'),
      { ...newImageLayer(3, 'blob-1', { SEPIA: 0.5, VIGNETTE: 0.8 }, 'CIRCLE'), rotation: 12, scale: 0.8 },
      newStickerLayer(4, 'RETRO_SUN'),
    ],
  };

  it('round-trips a design through JSON unchanged', () => {
    const json = serializeDesign(design);
    expect(typeof json).toBe('string');
    expect(parseDesign(json)).toEqual(design);
  });

  it('fills missing fields from the defaults and drops unknown effects', () => {
    const json = JSON.stringify({
      background: { style: 'SOLID', colors: [RED] },
      layers: [{ kind: 'image', id: 5, blobId: 'x', effects: { SEPIA: 0.3, NOPE: 1 } }],
    });
    const parsed = parseDesign(json);
    expect(parsed.background).toEqual({ style: 'SOLID', colors: [RED], seed: 1, grain: 0 });
    expect(parsed.layers[0]).toEqual(newImageLayer(5, 'x', { SEPIA: 0.3 }));
  });

  it('rejects a layer kind it does not know and a background style it does not know', () => {
    expect(() => parseDesign(JSON.stringify({ background: { style: 'SOLID', colors: [] }, layers: [{ kind: 'video', id: 1 }] }))).toThrow();
    expect(() => parseDesign(JSON.stringify({ background: { style: 'NOPE', colors: [] }, layers: [] }))).toThrow();
  });

  it('lists every style, effect and filter the model names', () => {
    expect(BACKGROUND_STYLES).toHaveLength(12);
    expect(TEXT_EFFECTS).toHaveLength(12);
    expect(IMAGE_EFFECTS).toHaveLength(11);
  });
});
