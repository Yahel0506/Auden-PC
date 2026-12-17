import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton } from '@/components/Dialog';
import { toast } from '@/state/toast';

/** The square a cover is framed in on screen, in CSS pixels. */
const VIEW = 300;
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
    ctx.clearRect(0, 0, VIEW, VIEW);
    ctx.drawImage(picture, VIEW / 2 + frame.x - w / 2, VIEW / 2 + frame.y - h / 2, w, h);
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
          width={VIEW}
          height={VIEW}
          aria-label={translateUi('cover_crop.title')}
          className="size-[300px] max-w-full cursor-grab touch-none rounded-[12px] bg-black active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onWheel={onWheel}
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
