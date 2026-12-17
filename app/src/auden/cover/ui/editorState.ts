/**
 * The cover creator's state as plain functions, with no DOM and no canvas: the reducer over the design and the
 * selection, and the geometry the canvas and its overlay share (a layer's size, hit tests, the handles that scale and
 * turn it, where its toolbar sits). The layer geometry follows CoverRenderer.sizeOf and hits on Android. The text
 * bounds follow render.ts's setText, so a selection outline hugs what is drawn.
 */
import {
  type CoverBackground, type CoverDesign, type CoverLayer, type LabelLayer, type TextLayer, bringForward, sendBackward,
  nextLayerId, newTextLayer, parseDesign, randomBackground, clamp,
} from '../design';
import { FONT_STACK, wrapLines } from '../render';
import { stickerAspect } from '../stickers';

export type CoverTab = 'background' | 'text' | 'image' | 'labels' | 'stickers';

export interface EditorState {
  design: CoverDesign;
  selectedId: number | null;
  tab: CoverTab;
}

export type EditorAction =
  | { type: 'select'; id: number | null }
  | { type: 'tab'; tab: CoverTab }
  | { type: 'background'; background: CoverBackground }
  | { type: 'replace'; layer: CoverLayer }
  | { type: 'add'; build: (id: number) => CoverLayer }
  | { type: 'delete'; id: number }
  | { type: 'forward'; id: number }
  | { type: 'backward'; id: number }
  | { type: 'duplicate'; id: number }
  /** A text whose typing has ended: dropped when it was left empty. */
  | { type: 'finishText'; id: number };

/** What a playlist's first cover is: its name, large, on a random colour (the Android creator's start). */
export function initialEditorState(title: string, initialDesign?: string, rng: () => number = Math.random): EditorState {
  if (initialDesign) {
    try {
      return { design: parseDesign(initialDesign), selectedId: null, tab: 'background' };
    } catch {
      // A design that will not read is replaced by a new cover rather than failing the whole dialog.
    }
  }
  const text = title.trim() === '' ? ' ' : title;
  return {
    design: { background: randomBackground(rng), layers: [newTextLayer(1, text)] },
    selectedId: null,
    tab: 'background',
  };
}

export function tabFor(layer: CoverLayer): CoverTab {
  switch (layer.kind) {
    case 'text': return 'text';
    case 'image': return 'image';
    case 'label': return 'labels';
    case 'sticker': return 'stickers';
  }
}

export function selectedLayer(state: EditorState): CoverLayer | null {
  return state.design.layers.find((l) => l.id === state.selectedId) ?? null;
}

const withLayers = (state: EditorState, layers: CoverLayer[]): EditorState => ({
  ...state,
  design: { ...state.design, layers },
});

/** The duplicate sits a little up and to the right of the original, on top of everything. */
const OFFSET = 0.04;

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'select': {
      const next = action.id === null ? null : state.design.layers.find((l) => l.id === action.id) ?? null;
      // A text left empty is not kept once the selection moves off it.
      const previous = selectedLayer(state);
      const base = previous?.kind === 'text' && previous.text.trim() === '' && previous.id !== next?.id
        ? withLayers(state, state.design.layers.filter((l) => l.id !== previous.id))
        : state;
      if (next === null) return { ...base, selectedId: null };
      return { ...base, selectedId: next.id, tab: tabFor(next) };
    }
    case 'tab':
      return action.tab === state.tab ? state : { ...state, tab: action.tab };
    case 'background':
      return { ...state, design: { ...state.design, background: action.background } };
    case 'replace': {
      if (!state.design.layers.some((l) => l.id === action.layer.id)) return state;
      return withLayers(state, state.design.layers.map((l) => (l.id === action.layer.id ? action.layer : l)));
    }
    case 'add': {
      const id = nextLayerId(state.design);
      const layer = action.build(id);
      return { ...withLayers(state, [...state.design.layers, layer]), selectedId: id };
    }
    case 'delete': {
      if (!state.design.layers.some((l) => l.id === action.id)) return state;
      return {
        ...withLayers(state, state.design.layers.filter((l) => l.id !== action.id)),
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      };
    }
    case 'forward':
      return withLayers(state, bringForward(state.design.layers, action.id));
    case 'backward':
      return withLayers(state, sendBackward(state.design.layers, action.id));
    case 'duplicate': {
      const original = state.design.layers.find((l) => l.id === action.id);
      if (!original) return state;
      const id = nextLayerId(state.design);
      const copy = {
        ...original,
        id,
        cx: clamp(original.cx + OFFSET, 0, 1),
        cy: clamp(original.cy + OFFSET, 0, 1),
      } as CoverLayer;
      return { ...withLayers(state, [...state.design.layers, copy]), selectedId: id, tab: tabFor(copy) };
    }
    case 'finishText': {
      const layer = state.design.layers.find((l) => l.id === action.id);
      if (layer?.kind !== 'text' || layer.text.trim() !== '') return state;
      return {
        ...withLayers(state, state.design.layers.filter((l) => l.id !== action.id)),
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      };
    }
  }
}

// ---- Geometry ----

/** What the geometry needs from the outside world: text measured in the renderer's face, pictures' proportions, plates' sizes. */
export interface LayerEnv {
  /** The advance of [text] in [font] (a CSS font shorthand), with [letterSpacing] px between letters. */
  measure(text: string, font: string, letterSpacing: number): number;
  /** Height over width of the picture [blobId]; 1 when it is not known. */
  imageAspect(blobId: string): number;
  /** The width and height of a label plate, in pixels of a cover [side] wide. */
  labelSize(layer: LabelLayer, side: number): [number, number];
}

/** The font a text is set in, at [px]: the weight clamped to 1..1000, as the renderer does. */
export function textFont(l: TextLayer, px: number): string {
  return `${clamp(l.weight, 1, 1000)} ${px}px ${FONT_STACK[l.font]}`;
}

/** A text's unscaled box, in pixels of a cover [side] wide: the lines it wraps to, with the room effects spill into. */
export function textBox(l: TextLayer, side: number, measure: LayerEnv['measure']): { w: number; h: number } {
  const px = side * 0.15 * (l.size / 100);
  const stretch = l.stretch;
  const font = textFont(l, px);
  const spacing = l.spacing * px;
  const widthOf = (s: string) => measure(s, font, spacing) * stretch;
  const raw = l.caps ? l.text.toUpperCase() : l.text;
  const text = raw.trim() === '' ? ' ' : raw;
  const lines = wrapLines(text, side * 0.9 * Math.max(1, stretch), widthOf);
  const widest = Math.max(1, ...lines.map(widthOf));
  const lineH = px * 1.2 * l.leading;
  const sw = l.stroke !== null ? px * 0.1 : 0;
  const pad = Math.ceil(px * 0.2 + sw);
  return { w: Math.ceil(widest) + pad * 2, h: lines.length * lineH + pad * 2 };
}

/** The unscaled size of [layer] in pixels of a cover [side] wide (CoverRenderer.sizeOf). */
export function layerSize(layer: CoverLayer, side: number, env: LayerEnv): [number, number] {
  switch (layer.kind) {
    case 'text': {
      const b = textBox(layer, side, env.measure);
      return [b.w, b.h];
    }
    case 'label':
      return env.labelSize(layer, side);
    case 'image': {
      const w = side * 0.62;
      return [w, w * env.imageAspect(layer.blobId)];
    }
    case 'sticker': {
      const w = side * 0.3;
      return [w, w * stickerAspect(layer.sticker)];
    }
  }
}

const DEG = Math.PI / 180;

/** Maps a point of the cover into a layer's own unscaled frame (centre at 0, 0). */
function toLocal(layer: CoverLayer, side: number, x: number, y: number): [number, number] {
  const dx = x - layer.cx * side;
  const dy = y - layer.cy * side;
  const r = -layer.rotation * DEG;
  return [
    (dx * Math.cos(r) - dy * Math.sin(r)) / layer.scale,
    (dx * Math.sin(r) + dy * Math.cos(r)) / layer.scale,
  ];
}

/** Whether the point ([x], [y]) of the cover is on [layer]. */
export function layerContains(layer: CoverLayer, side: number, x: number, y: number, env: LayerEnv): boolean {
  const [w, h] = layerSize(layer, side, env);
  const [lx, ly] = toLocal(layer, side, x, y);
  return Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2;
}

/** The top-most layer under the point, if any: later layers are drawn over earlier ones. */
export function layerAt(layers: readonly CoverLayer[], side: number, x: number, y: number, env: LayerEnv): CoverLayer | null {
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i] as CoverLayer;
    if (layerContains(layer, side, x, y, env)) return layer;
  }
  return null;
}

/** How far a handle is grabbed from, in pixels. */
export const HANDLE_RADIUS = 10;
/** How far the rotate handle stands above the top edge, in pixels. */
export const ROTATE_OFFSET = 28;
export const SCALE_MIN = 0.15;
export const SCALE_MAX = 8;

export type Handle = { kind: 'scale' } | { kind: 'rotate' };

/** The displayed centre, the four corners (top-left, top-right, bottom-right, bottom-left) and the rotate handle. */
export interface HandlePoints {
  centre: [number, number];
  corners: [number, number][];
  rotate: [number, number];
}

export function handlePoints(layer: CoverLayer, side: number, env: LayerEnv): HandlePoints {
  const [w, h] = layerSize(layer, side, env);
  const hw = (w * layer.scale) / 2;
  const hh = (h * layer.scale) / 2;
  const cx = layer.cx * side;
  const cy = layer.cy * side;
  const r = layer.rotation * DEG;
  const place = (x: number, y: number): [number, number] => [
    cx + x * Math.cos(r) - y * Math.sin(r),
    cy + x * Math.sin(r) + y * Math.cos(r),
  ];
  return {
    centre: [cx, cy],
    corners: [place(-hw, -hh), place(hw, -hh), place(hw, hh), place(-hw, hh)],
    rotate: place(0, -hh - ROTATE_OFFSET),
  };
}

const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0));

/** The handle under the point, if the point is on one of the selected layer's handles. */
export function handleAt(layer: CoverLayer, side: number, x: number, y: number, env: LayerEnv): Handle | null {
  const points = handlePoints(layer, side, env);
  const p = [x, y];
  if (distance(p, points.rotate) <= HANDLE_RADIUS) return { kind: 'rotate' };
  if (points.corners.some((c) => distance(p, c) <= HANDLE_RADIUS)) return { kind: 'scale' };
  return null;
}

/** The scale a corner drag gives: the distance from the centre to the pointer, against where the drag began. */
export function scaleDrag(startScale: number, centre: readonly number[], startPointer: readonly number[], pointer: readonly number[]): number {
  const from = distance(startPointer, centre);
  if (from === 0) return startScale;
  return clamp(startScale * (distance(pointer, centre) / from), SCALE_MIN, SCALE_MAX);
}

/** The rotation a rotate drag gives, in degrees: the turn of the pointer about the centre since the drag began. */
export function rotateDrag(startRotation: number, centre: readonly number[], startPointer: readonly number[], pointer: readonly number[]): number {
  const angle = (p: readonly number[]) => Math.atan2((p[1] ?? 0) - (centre[1] ?? 0), (p[0] ?? 0) - (centre[0] ?? 0));
  return startRotation + (angle(pointer) - angle(startPointer)) / DEG;
}

export const TOOL_BUTTON = 40;
const TOOL_GAP = 10;

/**
 * Where the selection toolbar sits: above the layer, or below it when there is no room above, centred on it and kept
 * inside the cover. A text has one more button (edit), so its bar is wider.
 */
export function toolbarPlacement(layer: CoverLayer, side: number, env: LayerEnv): { x: number; y: number; width: number } {
  const [w, h] = layerSize(layer, side, env);
  const r = layer.rotation * DEG;
  const halfHeight = ((Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r))) * layer.scale) / 2;
  const buttons = layer.kind === 'text' ? 5 : 4;
  const width = TOOL_BUTTON * buttons + 8;
  const centreY = layer.cy * side;
  const above = centreY - halfHeight - TOOL_BUTTON - TOOL_GAP;
  const y = above >= 0 ? above : Math.min(centreY + halfHeight + TOOL_GAP, side - TOOL_BUTTON);
  const x = clamp(layer.cx * side - width / 2, 0, Math.max(0, side - width));
  return { x, y, width };
}
