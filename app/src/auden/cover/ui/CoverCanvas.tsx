import { useEffect, useRef, useState, type Dispatch, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { MdContentCopy, MdDelete, MdKeyboardArrowDown, MdKeyboardArrowUp, MdTextFields } from '@/components/icons/mobile';
import { t } from '@/auden/backup/ui/i18n';
import type { CoverDesign, CoverLayer } from '../design';
import { renderCover } from '../render';
import {
  type EditorAction, type LayerEnv, ROTATE_OFFSET, TOOL_BUTTON, handleAt, handlePoints, layerAt, layerSize, rotateDrag,
  scaleDrag, toolbarPlacement,
} from './editorState';

/** The most the square is drawn at, in CSS pixels; it shrinks to fit a narrow column. */
export const SQUARE_MAX = 480;
const SQUARE_MIN = 160;
/** How far a press may travel and still count as a tap, in pixels. */
const TAP_SLOP = 3;

type Gesture =
  | { kind: 'move'; layer: CoverLayer; start: [number, number]; moved: boolean; wasSelected: boolean }
  | { kind: 'scale' | 'rotate'; layer: CoverLayer; start: [number, number]; centre: [number, number] };

export interface CoverCanvasProps {
  design: CoverDesign;
  selectedId: number | null;
  images: Map<string, CanvasImageSource>;
  /** Changes when a picture arrives, so the cover is drawn again. */
  imageVersion: number;
  env: LayerEnv;
  dispatch: Dispatch<EditorAction>;
  /** Asked for when a selected text is tapped again, or edited from its toolbar. */
  onEditText: (id: number) => void;
}

/**
 * The square cover: drawn with renderCover on every change, and handled with the pointer. A press on a layer selects
 * it and a drag moves it; on a selected layer the corner handles scale it and the handle above turns it. The outline,
 * the handles and the toolbar are DOM over the canvas, placed by the same geometry the hit tests use.
 */
export function CoverCanvas({ design, selectedId, images, imageVersion, env, dispatch, onEditText }: CoverCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [side, setSide] = useState(SQUARE_MAX);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setSide(Math.max(SQUARE_MIN, Math.min(SQUARE_MAX, Math.floor(el.clientWidth))));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const px = Math.round(side * (window.devicePixelRatio || 1));
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext('2d');
      if (ctx) renderCover(ctx, design, px, images);
    });
    return () => cancelAnimationFrame(frame);
  }, [design, side, images, imageVersion]);

  const selected = design.layers.find((l) => l.id === selectedId) ?? null;
  const pointOf = (e: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const [x, y] = pointOf(e);
    if (selected) {
      const handle = handleAt(selected, side, x, y, env);
      if (handle) {
        const { centre } = handlePoints(selected, side, env);
        gesture.current = { kind: handle.kind === 'rotate' ? 'rotate' : 'scale', layer: selected, start: [x, y], centre };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }
    const hit = layerAt(design.layers, side, x, y, env);
    dispatch({ type: 'select', id: hit?.id ?? null });
    if (hit) {
      gesture.current = { kind: 'move', layer: hit, start: [x, y], moved: false, wasSelected: hit.id === selectedId };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    if (!g) return;
    const [x, y] = pointOf(e);
    if (g.kind === 'move') {
      if (!g.moved && Math.hypot(x - g.start[0], y - g.start[1]) <= TAP_SLOP) return;
      g.moved = true;
      dispatch({
        type: 'replace',
        layer: { ...g.layer, cx: g.layer.cx + (x - g.start[0]) / side, cy: g.layer.cy + (y - g.start[1]) / side },
      });
    } else if (g.kind === 'scale') {
      dispatch({ type: 'replace', layer: { ...g.layer, scale: scaleDrag(g.layer.scale, g.centre, g.start, [x, y]) } });
    } else {
      dispatch({ type: 'replace', layer: { ...g.layer, rotation: rotateDrag(g.layer.rotation, g.centre, g.start, [x, y]) } });
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    gesture.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    // A tap on a text that was already selected is a tap to type into it.
    if (g?.kind === 'move' && !g.moved && g.wasSelected && g.layer.kind === 'text') onEditText(g.layer.id);
  };

  const top = design.layers.at(-1)?.id;
  const bottom = design.layers[0]?.id;
  const overlay = selected ? overlayOf(selected, side, env) : null;
  const toolbar = selected ? toolbarPlacement(selected, side, env) : null;

  return (
    <div
      ref={wrapRef}
      data-cover-square
      data-layers={design.layers.map((l) => `${l.kind}:${l.id}`).join(' ')}
      className="relative aspect-square w-full max-w-[480px] select-none"
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={t('cover_creator.title')}
        className="block h-full w-full cursor-default touch-none squircle-[12px] shadow-glass"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      {selected && overlay && (
        <div
          data-testid="selection"
          data-layer-id={selected.id}
          className="pointer-events-none absolute left-0 top-0 border-[1.5px] border-key"
          style={{
            width: overlay.width,
            height: overlay.height,
            transform: `translate(${overlay.left}px, ${overlay.top}px) rotate(${selected.rotation}deg)`,
          }}
        >
          {overlay.corners.map(([x, y], i) => (
            <span
              key={i}
              data-handle="scale"
              className="absolute block h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-key bg-page"
              style={{ left: x, top: y }}
            />
          ))}
          <span className="absolute block w-px bg-key" style={{ left: overlay.width / 2, top: -ROTATE_OFFSET, height: ROTATE_OFFSET }} />
          <span
            data-handle="rotate"
            className="absolute block h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-key bg-page"
            style={{ left: overlay.width / 2, top: -ROTATE_OFFSET }}
          />
        </div>
      )}
      {selected && toolbar && (
        <div
          className="absolute flex items-center rounded-pill bg-page px-1 shadow-glass"
          style={{ left: toolbar.x, top: toolbar.y, width: toolbar.width, height: TOOL_BUTTON }}
        >
          {selected.kind === 'text' && (
            <ToolButton label={t('cover_creator.edit_text')} onClick={() => onEditText(selected.id)}>
              <MdTextFields size={18} />
            </ToolButton>
          )}
          <ToolButton label={t('cover_creator.bring_forward')} disabled={top === selected.id} onClick={() => dispatch({ type: 'forward', id: selected.id })}>
            <MdKeyboardArrowUp size={18} />
          </ToolButton>
          <ToolButton label={t('cover_creator.send_backward')} disabled={bottom === selected.id} onClick={() => dispatch({ type: 'backward', id: selected.id })}>
            <MdKeyboardArrowDown size={18} />
          </ToolButton>
          <ToolButton label={t('cover_creator.duplicate')} onClick={() => dispatch({ type: 'duplicate', id: selected.id })}>
            <MdContentCopy size={18} />
          </ToolButton>
          <ToolButton label={t('cover_creator.delete')} tone="text-destructive" onClick={() => dispatch({ type: 'delete', id: selected.id })}>
            <MdDelete size={18} />
          </ToolButton>
        </div>
      )}
    </div>
  );
}

function ToolButton({ label, onClick, disabled = false, tone = 'text-primary', children }: {
  label: string; onClick: () => void; disabled?: boolean; tone?: string; children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors hover:bg-quinary disabled:opacity-35 disabled:hover:bg-transparent ${tone}`}
    >
      {children}
    </button>
  );
}

/** The outline's box: its displayed size and where its top-left sits, with the corners and the rotate handle's place. */
function overlayOf(layer: CoverLayer, side: number, env: LayerEnv) {
  const [w, h] = layerSize(layer, side, env);
  const width = w * layer.scale;
  const height = h * layer.scale;
  return {
    width,
    height,
    left: layer.cx * side - width / 2,
    top: layer.cy * side - height / 2,
    corners: [[0, 0], [width, 0], [width, height], [0, height]] as [number, number][],
  };
}
