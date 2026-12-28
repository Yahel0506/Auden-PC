import { useEffect, useState } from 'react';
import { boxBlurred, coverPixels, rememberedByCover } from './coverPixels';

/** The phone's fullArtworkBlurImage: a small copy blurred once and stretched, so nothing is blurred again as it moves. */
const SIDE = 128;
const RADIUS = Math.floor(SIDE / 12);
const PASSES = 3;
const FADE_MS = 320;
const SCRIM = 'linear-gradient(to bottom, rgb(0 0 0 / 0.34), rgb(0 0 0 / 0.48) 55%, rgb(0 0 0 / 0.64))';

export const blurredCovers = rememberedByCover(
  async (url) => {
    const pixels = await coverPixels(url, SIDE);
    pixels.data.set(boxBlurred(pixels.data, SIDE, RADIUS, PASSES));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    canvas.getContext('2d')!.putImageData(pixels, 0, 0);
    // PNG: a few kilobytes at this size, and JPEG's blocks would show once stretched.
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not encode the blurred cover');
    return URL.createObjectURL(blob);
  },
  8,
  // A picture still fading out is not pulled from under it.
  (gone) => setTimeout(() => URL.revokeObjectURL(gone), 5_000),
);

interface Layer {
  id: number;
  src: string;
}

/** The cover, blurred, behind the whole player. The last one is held until the next is ready, and that one fades in over it. */
export function CoverBlur({ artworkUrl }: { artworkUrl: string | null }) {
  const [layers, setLayers] = useState<Layer[]>(() => {
    const src = blurredCovers.peek(artworkUrl);
    return src ? [{ id: 1, src }] : [];
  });
  const [shown, setShown] = useState(1);

  useEffect(() => {
    if (!artworkUrl) return;
    let live = true;
    void blurredCovers.load(artworkUrl).then(
      (src) => {
        if (live) setLayers((old) => (old.at(-1)?.src === src ? old : [...old.slice(-1), { id: (old.at(-1)?.id ?? 0) + 1, src }]));
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [artworkUrl]);

  const newest = layers.at(-1);
  useEffect(() => {
    if (!newest) return;
    const frame = requestAnimationFrame(() => setShown(newest.id));
    const done = setTimeout(() => setLayers((old) => old.filter((l) => l.id === newest.id)), FADE_MS + 60);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(done);
    };
  }, [newest]);

  return (
    <>
      {layers.map((layer, i) => (
        <img
          key={layer.id}
          src={layer.src}
          alt=""
          className="absolute inset-0 size-full object-cover transition-opacity ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none"
          style={{ opacity: i === 0 || shown === layer.id ? 1 : 0, transitionDuration: `${FADE_MS}ms` }}
        />
      ))}
      <div className="absolute inset-0" style={{ background: SCRIM }} />
    </>
  );
}
