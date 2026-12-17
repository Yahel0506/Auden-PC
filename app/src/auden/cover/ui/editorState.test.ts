import { describe, expect, it } from 'vitest';
import {
  type CoverDesign, type ImageLayer, type StickerLayer, type TextLayer, newImageLayer, newLabelLayer, newStickerLayer, newTextLayer,
  randomBackground, serializeDesign, mulberry32,
} from '../design';
import {
  type EditorState, type LayerEnv, ROTATE_OFFSET, editorReducer, handleAt, handlePoints, initialEditorState, layerAt, layerSize,
  rotateDrag, scaleDrag, selectedLayer, textBox, toolbarPlacement,
} from './editorState';

/** Text is measured at half an em per letter; pictures are twice as wide as tall; labels are 200 by 100. */
const env: LayerEnv = {
  measure: (text, font, letterSpacing) => {
    const px = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 0);
    return [...text].length * (px * 0.5 + letterSpacing);
  },
  imageAspect: () => 0.5,
  labelSize: () => [200, 100],
};

const SIDE = 1000;

function stateOf(layers: CoverDesign['layers'], selectedId: number | null = null): EditorState {
  return {
    design: { background: randomBackground(mulberry32(1)), layers },
    selectedId,
    tab: 'background',
  };
}

describe('initialEditorState', () => {
  it('starts with the playlist name as one large text on a background', () => {
    const s = initialEditorState('Road trip', undefined, mulberry32(3));
    expect(s.design.layers).toHaveLength(1);
    expect(s.design.layers[0]).toMatchObject({ kind: 'text', text: 'Road trip', size: 100 });
    expect(s.selectedId).toBeNull();
    expect(s.tab).toBe('background');
  });

  it('uses a space for a blank name, so the text still exists to be edited', () => {
    const s = initialEditorState('   ', undefined, mulberry32(3));
    expect((s.design.layers[0] as TextLayer).text).toBe(' ');
  });

  it('reads a saved design back as it was saved', () => {
    const saved = stateOf([newTextLayer(4, 'Hi'), newStickerLayer(5, 'DJ')]);
    const s = initialEditorState('ignored', serializeDesign(saved.design));
    expect(s.design).toEqual(saved.design);
  });

  it('starts a new cover when the saved design will not read', () => {
    const s = initialEditorState('Mix', '{not json');
    expect((s.design.layers[0] as TextLayer).text).toBe('Mix');
  });
});

describe('editorReducer', () => {
  it('selects a layer and opens the tab that styles its kind', () => {
    const s = stateOf([newTextLayer(1, 'A'), newStickerLayer(2, 'LOGO')]);
    expect(editorReducer(s, { type: 'select', id: 2 })).toMatchObject({ selectedId: 2, tab: 'stickers' });
    expect(editorReducer(s, { type: 'select', id: 1 })).toMatchObject({ selectedId: 1, tab: 'text' });
    expect(editorReducer(s, { type: 'select', id: null }).selectedId).toBeNull();
  });

  it('adds a layer on top, selects it, and keeps the tab the user is on', () => {
    const s = { ...stateOf([newTextLayer(1, 'A')]), tab: 'stickers' as const };
    const next = editorReducer(s, { type: 'add', build: (id) => newStickerLayer(id, 'STAR') });
    expect(next.design.layers.map((l) => l.id)).toEqual([1, 2]);
    expect(next.selectedId).toBe(2);
    expect(next.tab).toBe('stickers');
  });

  it('replaces a layer by id, and ignores a layer that is not there', () => {
    const s = stateOf([newTextLayer(1, 'A')]);
    const moved = editorReducer(s, { type: 'replace', layer: { ...(s.design.layers[0] as TextLayer), cx: 0.1 } });
    expect(moved.design.layers[0]?.cx).toBe(0.1);
    expect(editorReducer(s, { type: 'replace', layer: newTextLayer(9, 'X') })).toBe(s);
  });

  it('deletes a layer, and the selection goes with it', () => {
    const s = stateOf([newTextLayer(1, 'A'), newTextLayer(2, 'B')], 2);
    const next = editorReducer(s, { type: 'delete', id: 2 });
    expect(next.design.layers.map((l) => l.id)).toEqual([1]);
    expect(next.selectedId).toBeNull();
    expect(editorReducer(s, { type: 'delete', id: 7 })).toBe(s);
  });

  it('moves a layer forward and backward in the stacking order', () => {
    const s = stateOf([newTextLayer(1, 'A'), newTextLayer(2, 'B'), newTextLayer(3, 'C')]);
    expect(editorReducer(s, { type: 'forward', id: 1 }).design.layers.map((l) => l.id)).toEqual([2, 1, 3]);
    expect(editorReducer(s, { type: 'backward', id: 3 }).design.layers.map((l) => l.id)).toEqual([1, 3, 2]);
  });

  it('duplicates a layer on top, a little offset, and selects the copy', () => {
    const s = stateOf([newTextLayer(1, 'A', { cx: 0.5, cy: 0.5 })]);
    const next = editorReducer(s, { type: 'duplicate', id: 1 });
    const copy = next.design.layers[1] as TextLayer;
    expect(copy.id).toBe(2);
    expect(copy.text).toBe('A');
    expect(copy.cx).toBeCloseTo(0.54);
    expect(copy.cy).toBeCloseTo(0.54);
    expect(next.selectedId).toBe(2);
    expect(next.tab).toBe('text');
  });

  it('drops a text left empty when the selection moves off it, and keeps one that has words', () => {
    const blank = stateOf([newTextLayer(1, ''), newTextLayer(2, 'Words')], 1);
    expect(editorReducer(blank, { type: 'select', id: 2 }).design.layers.map((l) => l.id)).toEqual([2]);
    const filled = stateOf([newTextLayer(1, 'Words'), newTextLayer(2, '')], 1);
    expect(editorReducer(filled, { type: 'select', id: 2 }).design.layers.map((l) => l.id)).toEqual([1, 2]);
  });

  it('finishes typing: a text left blank goes, a text with words stays', () => {
    const blank = stateOf([newTextLayer(1, '   ')], 1);
    expect(editorReducer(blank, { type: 'finishText', id: 1 }).design.layers).toEqual([]);
    const filled = stateOf([newTextLayer(1, 'Hi')], 1);
    expect(editorReducer(filled, { type: 'finishText', id: 1 })).toBe(filled);
  });

  it('changes the background and the tab', () => {
    const s = stateOf([]);
    const bg = { ...s.design.background, style: 'RADIAL' as const };
    expect(editorReducer(s, { type: 'background', background: bg }).design.background.style).toBe('RADIAL');
    expect(editorReducer(s, { type: 'tab', tab: 'labels' }).tab).toBe('labels');
  });
});

describe('selectedLayer', () => {
  it('is the layer whose id is selected, or null', () => {
    const s = stateOf([newTextLayer(1, 'A'), newTextLayer(2, 'B')], 2);
    expect(selectedLayer(s)?.id).toBe(2);
    expect(selectedLayer({ ...s, selectedId: 9 })).toBeNull();
  });
});

describe('textBox', () => {
  it('is the text at its size with room for the effects around it', () => {
    // 100 is 15 per cent of the side: 150px; "Hi" is 2 * 75 = 150 wide, and the pad is a fifth of an em.
    expect(textBox(newTextLayer(1, 'Hi'), SIDE, env.measure)).toEqual({ w: 210, h: 240 });
  });

  it('wraps a long line at the cover width into more lines', () => {
    const short = textBox(newTextLayer(1, 'one two'), SIDE, env.measure);
    const long = textBox(newTextLayer(1, 'one two three four five six seven eight nine ten'), SIDE, env.measure);
    expect(long.h).toBeGreaterThan(short.h);
    expect(long.w).toBeLessThanOrEqual(SIDE * 0.9 + 60);
  });

  it('is taller with a line break than without', () => {
    const one = textBox(newTextLayer(1, 'A'), SIDE, env.measure);
    const two = textBox(newTextLayer(1, 'A\nB'), SIDE, env.measure);
    expect(two.h).toBeGreaterThan(one.h);
  });

  it('counts a blank text as a single space', () => {
    expect(textBox(newTextLayer(1, ''), SIDE, env.measure).w).toBeGreaterThan(0);
  });
});

describe('layerSize', () => {
  it('sizes a sticker, a picture and a label as the renderer does', () => {
    const sticker = newStickerLayer(1, 'AUTOMIX');
    expect(layerSize(sticker, SIDE, env)).toEqual([300, 300 * 0.42]);
    const picture: ImageLayer = newImageLayer(2, 'a');
    expect(layerSize(picture, SIDE, env)).toEqual([620, 620 * 0.5]);
    expect(layerSize(newLabelLayer(3, 'TICKET', 'Mix'), SIDE, env)).toEqual([200, 100]);
  });
});

describe('layerAt and layerContains', () => {
  it('picks the top-most layer under the point', () => {
    const under = newStickerLayer(1, 'LOGO');
    const over = newStickerLayer(2, 'STAR');
    expect(layerAt([under, over], SIDE, 500, 500, env)?.id).toBe(2);
  });

  it('misses a point outside the layer', () => {
    const sticker = newStickerLayer(1, 'LOGO');
    expect(layerAt([sticker], SIDE, 10, 10, env)).toBeNull();
  });

  it('hits along a rotated layer, not its unrotated box', () => {
    // A 300 by 126 sticker turned a quarter stands 300 tall, so a point 120 above the centre is on it, and one 120 to the side is not.
    const rotated = { ...newStickerLayer(1, 'AUTOMIX'), rotation: 90 } as StickerLayer;
    expect(layerAt([rotated], SIDE, 500, 380, env)?.id).toBe(1);
    expect(layerAt([rotated], SIDE, 500 + 120, 500, env)).toBeNull();
  });

  it('hits within the scale of the layer', () => {
    const big = { ...newStickerLayer(1, 'LOGO'), scale: 2 } as StickerLayer;
    // At twice the scale the sticker is 600 across, so 280 to the side of the centre is still on it.
    expect(layerAt([big], SIDE, 780, 500, env)?.id).toBe(1);
  });
});

describe('handleAt', () => {
  it('finds the rotate handle above the top edge and a corner on the box', () => {
    const sticker = newStickerLayer(1, 'LOGO');
    const { rotate, corners } = handlePoints(sticker, SIDE, env);
    expect(rotate[1]).toBeLessThan(500 - 150);
    expect(handleAt(sticker, SIDE, rotate[0], rotate[1], env)).toEqual({ kind: 'rotate' });
    const [x, y] = corners[2] ?? [0, 0];
    expect(handleAt(sticker, SIDE, x, y, env)).toEqual({ kind: 'scale' });
  });

  it('finds nothing in the middle of the layer', () => {
    expect(handleAt(newStickerLayer(1, 'LOGO'), SIDE, 500, 500, env)).toBeNull();
  });

  it('puts the rotate handle ROTATE_OFFSET above the top edge', () => {
    const sticker = newStickerLayer(1, 'LOGO');
    const { rotate } = handlePoints(sticker, SIDE, env);
    expect(500 - rotate[1]).toBeCloseTo(150 + ROTATE_OFFSET);
  });
});

describe('scaleDrag and rotateDrag', () => {
  it('scales by how far the pointer moved from the centre', () => {
    const centre = [500, 500];
    expect(scaleDrag(1, centre, [600, 500], [700, 500])).toBeCloseTo(2);
    expect(scaleDrag(2, centre, [600, 500], [550, 500])).toBeCloseTo(1);
  });

  it('keeps the scale inside its limits', () => {
    expect(scaleDrag(1, [500, 500], [600, 500], [500, 500])).toBeCloseTo(0.15);
    expect(scaleDrag(4, [500, 500], [501, 500], [900, 500])).toBe(8);
  });

  it('turns by the angle the pointer swept about the centre, in degrees', () => {
    // From the right of the centre to below it: a quarter turn clockwise on screen.
    expect(rotateDrag(0, [500, 500], [600, 500], [500, 600])).toBeCloseTo(90);
    expect(rotateDrag(30, [500, 500], [600, 500], [600, 500])).toBeCloseTo(30);
  });
});

describe('toolbarPlacement', () => {
  it('sits above the layer when there is room', () => {
    const sticker = { ...newStickerLayer(1, 'LOGO'), cy: 0.6 } as StickerLayer;
    const bar = toolbarPlacement(sticker, SIDE, env);
    expect(bar.y).toBeLessThan(600 - 150);
    expect(bar.width).toBe(40 * 4 + 8);
  });

  it('sits below the layer when it is against the top edge', () => {
    const sticker = { ...newStickerLayer(1, 'LOGO'), cy: 0.1 } as StickerLayer;
    const bar = toolbarPlacement(sticker, SIDE, env);
    expect(bar.y).toBeGreaterThan(100);
  });

  it('keeps the bar inside the cover, and a text gets the edit button too', () => {
    const edge = { ...newStickerLayer(1, 'LOGO'), cx: 0.99 } as StickerLayer;
    const bar = toolbarPlacement(edge, SIDE, env);
    expect(bar.x + bar.width).toBeLessThanOrEqual(SIDE);
    const text = toolbarPlacement(newTextLayer(2, 'A'), SIDE, env);
    expect(text.width).toBe(40 * 5 + 8);
  });
});
