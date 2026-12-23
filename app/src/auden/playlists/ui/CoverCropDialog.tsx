import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton } from '@/components/Dialog';
import { toast } from '@/state/toast';

/** The square a cover is framed in on screen, in CSS pixels. */
const VIEW = 300;
/** The canvas around it: the whole picture shows, dimmed outside the square, so the listener sees what is left out. */
const CANVAS_W = 380;
const CANVAS_H = 340;
/** The side a cover is kept at, in pixels. */
export const COVER_SIDE = 1024;
const MAX_ZOOM = 6;

interface Frame {
  /** Zoom past the size at which the picture just covers the square: 1 to MAX_ZOOM. */
  zoom: number;
  /** Where the picture's centre sits from the square's centre, in square pixels. */
  x: number;
  y: number;
}

/** Screen pixels per picture pixel at zoom 1: the picture just covers the square. */
const fitScale = (w: number, h: number) => Math.max(VIEW / w, VIEW / h);

/** The frame with the picture held over the whole square: no gap can show inside it. */
function clampFrame(picture: { width: number; height: number }, next: Frame): Frame {
  const scale = fitScale(picture.width, picture.height) * next.zoom;
  const slackX = Math.max(0, (picture.width * scale - VIEW) / 2);
  const slackY = Math.max(0, (picture.height * scale - VIEW) / 2);
  return { zoom: next.zoom, x: Math.min(slackX, Math.max(-slackX, next.x)), y: Math.min(slackY, Math.max(-slackY, next.y)) };
}

/** The framed square of [picture] as a PNG, [COVER_SIDE] pixels a side. Null when the canvas cannot make one. */
async function cropToPng(picture: ImageBitmap, frame: Frame): Promise<Blob | null> {
  const scale = fitScale(picture.width, picture.height) * frame.zoom;
  const side = VIEW / scale;
  const sx = picture.width / 2 - (VIEW / 2 + frame.x) / scale;
  const sy = picture.height / 2 - (VIEW / 2 + frame.y) / scale;
  const canvas = document.createElement('canvas');
  canvas.width = COVER_SIDE;
  canvas.height = COVER_SIDE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(picture, sx, sy, side, side, 0, 0, COVER_SIDE, COVER_SIDE);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export interface CoverCropDialogProps {
  /** The picture the listener chose. */
  file: Blob;
  /** The square, as a 1024 px PNG. */
  onDone(cover: Blob): void;
  onCancel(): void;
}

/** Frames a picture as a playlist's cover: drag to pan, the wheel or the slider to zoom. */
export function CoverCropDialog({ file, onDone, onCancel }: CoverCropDialogProps) {
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [frame, setFrame] = useState<Frame>({ zoom: 1, x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragFrom = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let alive = true;
    let loaded: ImageBitmap | null = null;
    createImageBitmap(file).then(
      (bitmap) => {
        if (!alive) return bitmap.close();
        loaded = bitmap;
        setPicture(bitmap);
      },
      () => {
        if (!alive) return;
        toast(translateUi('cover_crop.failed'));
        onCancel();
      },
    );
    return () => {
      alive = false;
      loaded?.close();
    };
    // Only a new file starts a new framing; the callbacks are read when the picture arrives.
  }, [file]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !picture) return;
    const scale = fitScale(picture.width, picture.height) * frame.zoom;
    const w = picture.width * scale;
    const h = picture.height * scale;
    const cx = CANVAS_W / 2;
    const cy = CANVAS_H / 2;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.drawImage(picture, cx + frame.x - w / 2, cy + frame.y - h / 2, w, h);
    // Everything outside the square is dimmed rather than hidden, as on the phone.
    const left = cx - VIEW / 2;
    const top = cy - VIEW / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CANVAS_W, CANVAS_H);
    ctx.roundRect(left, top, VIEW, VIEW, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fill('evenodd');
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(left, top, VIEW, VIEW, 12);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i <= 2; i++) {
      ctx.moveTo(left + (VIEW / 3) * i, top);
      ctx.lineTo(left + (VIEW / 3) * i, top + VIEW);
      ctx.moveTo(left, top + (VIEW / 3) * i);
      ctx.lineTo(left + VIEW, top + (VIEW / 3) * i);
    }
    ctx.stroke();
  }, [picture, frame]);

  const update = (next: Frame) => {
    if (picture) setFrame(clampFrame(picture, next));
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    dragFrom.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const from = dragFrom.current;
    if (!from) return;
    dragFrom.current = { x: e.clientX, y: e.clientY };
    update({ ...frame, x: frame.x + e.clientX - from.x, y: frame.y + e.clientY - from.y });
  };
  const endDrag = () => {
    dragFrom.current = null;
  };
  const onWheel = (e: ReactWheelEvent<HTMLCanvasElement>) => zoomTo(frame.zoom * Math.exp(-e.deltaY * 0.0015));
  // The keyboard frames it too: arrows move the picture (Shift: further), + and - zoom.
  const onKeyDown = (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const step = e.shiftKey ? 48 : 12;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[e.key];
    if (move) update({ ...frame, x: frame.x + move[0], y: frame.y + move[1] });
    else if (e.key === '+' || e.key === '=') zoomTo(frame.zoom * 1.1);
    else if (e.key === '-' || e.key === '_') zoomTo(frame.zoom / 1.1);
    else return;
    e.preventDefault();
  };

  // Zoom keeps what is in the middle of the square in the middle: the offset scales with the zoom.
  const zoomTo = (zoom: number) => {
    const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
    update({ zoom: z, x: frame.x * (z / frame.zoom), y: frame.y * (z / frame.zoom) });
  };

  const done = async () => {
    if (!picture) return;
    const blob = await cropToPng(picture, frame);
    if (blob) onDone(blob);
    else toast(translateUi('cover_crop.failed'));
  };

  return (
    <Dialog
      title={translateUi('cover_crop.title')}
      description={translateUi('cover_crop.hint')}
      onClose={onCancel}
      actions={
        <>
          <DialogButton onClick={onCancel}>{translateUi('playlist_editor.cancel')}</DialogButton>
          <DialogButton tone="primary" disabled={!picture} onClick={() => void done()}>
            {translateUi('cover_crop.done')}
          </DialogButton>
        </>
      }
    >
      <div className="flex flex-col items-center gap-3">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          tabIndex={0}
          aria-label={translateUi('cover_crop.title')}
          className="h-auto w-[380px] max-w-full cursor-grab touch-none squircle-[12px] bg-black outline-none active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onWheel={onWheel}
          onKeyDown={onKeyDown}
        />
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={frame.zoom}
          aria-label={translateUi('cover_crop.zoom')}
          disabled={!picture}
          onChange={(e) => zoomTo(Number(e.currentTarget.value))}
          className="w-full accent-key"
        />
      </div>
    </Dialog>
  );
}
