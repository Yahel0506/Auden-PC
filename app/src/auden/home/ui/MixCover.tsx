import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/reduceMotion';
import { useUi } from '@/state/ui';
import { drawMixCover, mixCoverPeriodMs, type CoverScene } from '../mixCovers';
import { topPickImages, type TopPick } from '../topPicks';

/** The covers' clips are filmed at thirty frames a second; here the scene is drawn at the same rate. */
const FRAME_MS = 1000 / 30;

/** Pictures already read, by address; the oldest goes when there are more than a full row of covers uses. */
const loaded = new Map<string, Promise<ImageBitmap | HTMLImageElement | null>>();
const MAX_LOADED = 80;

async function read(url: string): Promise<ImageBitmap | HTMLImageElement> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  image.decoding = 'async';
  image.src = url;
  await image.decode();
  // Decoded once and kept: an <img> can be decoded again in the middle of the loop.
  return typeof createImageBitmap === 'function' ? createImageBitmap(image) : image;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function picture(url: string): Promise<ImageBitmap | HTMLImageElement | null> {
  const have = loaded.get(url);
  if (have) {
    loaded.delete(url);
    loaded.set(url, have);
    return have;
  }
  // YouTube's image host answers bursts with 429: one more try after a pause, and then the cover does without it.
  const pending = read(url)
    .catch(() => pause(1500).then(() => read(url)))
    .catch(() => {
      loaded.delete(url);
      return null;
    });
  loaded.set(url, pending);
  while (loaded.size > MAX_LOADED) loaded.delete(loaded.keys().next().value as string);
  return pending;
}

/** Every cover on screen shares one clock, so they are drawn together and nothing is asked for when none moves. */
const moving = new Set<(now: number) => void>();
let frame = 0;
let last = 0;

function tick(now: number): void {
  frame = moving.size > 0 ? requestAnimationFrame(tick) : 0;
  if (now - last < FRAME_MS - 2) return;
  last = now;
  for (const draw of moving) draw(now);
}

function run(draw: (now: number) => void): () => void {
  moving.add(draw);
  if (frame === 0) frame = requestAnimationFrame(tick);
  return () => void moving.delete(draw);
}

export function coverSceneOf(pick: TopPick, page: boolean): CoverScene {
  return { kind: pick.kind, images: topPickImages(pick), label: pick.title, page };
}

/**
 * A generated list's cover, moving: the phone's scene and glass, on its clock. Still on its first frame with motion
 * reduced, and stopped where it is while it is out of sight, under the full-screen player or in a hidden window.
 */
export function MixCover({ pick, page = false, className }: { pick: TopPick; page?: boolean; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  const covered = useUi((s) => s.fullScreen);
  const scene = useMemo(() => coverSceneOf(pick, page), [pick, page]);
  const paused = useRef(false);
  paused.current = covered;
  const resume = useRef<() => void>(() => undefined);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d', { alpha: false });
    if (!el || !ctx) return;
    const pics = new Map<string, ImageBitmap | HTMLImageElement>();
    const period = still ? 0 : mixCoverPeriodMs(scene.kind);
    const font = getComputedStyle(el).fontFamily;
    let phase = 0;
    let before = 0;
    let inView = false;
    let alive = true;
    let stop: (() => void) | null = null;
    const draw = () => drawMixCover(ctx, scene, pics, phase, font);
    const step = (now: number) => {
      // The time spent stopped is not counted toward the loop.
      if (before > 0) phase = (phase + (now - before) / period) % 1;
      before = now;
      draw();
    };
    const decide = () => {
      const go = alive && period > 0 && inView && !document.hidden && !paused.current;
      if (go && !stop) {
        before = 0;
        stop = run(step);
      } else if (!go && stop) {
        stop();
        stop = null;
      }
    };
    resume.current = decide;
    const size = new ResizeObserver(() => {
      const ratio = window.devicePixelRatio || 1;
      const w = Math.round(el.clientWidth * ratio);
      const h = Math.round(el.clientHeight * ratio);
      if (w === 0 || h === 0 || (el.width === w && el.height === h)) return;
      el.width = w;
      el.height = h;
      draw();
    });
    size.observe(el);
    const seen = new IntersectionObserver(([entry]) => {
      inView = entry?.isIntersecting ?? false;
      decide();
    });
    seen.observe(el);
    document.addEventListener('visibilitychange', decide);
    for (const url of new Set(scene.images)) {
      void picture(url).then((image) => {
        if (!alive || !image) return;
        pics.set(url, image);
        if (!stop) draw();
      });
    }
    void document.fonts?.ready.then(() => alive && !stop && draw());
    return () => {
      alive = false;
      decide();
      size.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', decide);
      resume.current = () => undefined;
    };
  }, [scene, still]);

  useEffect(() => resume.current(), [covered]);

  return <canvas ref={canvas} aria-hidden="true" data-cover={pick.kind} className={className} />;
}

/** The cover's first frame as a picture's address, for what needs one (the header's glow, the full-bleed backdrop). */
export function useMixCoverStill(pick: TopPick | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!pick) return;
    let alive = true;
    let made: string | null = null;
    const scene = coverSceneOf(pick, true);
    void Promise.all(scene.images.map(async (u) => [u, await picture(u)] as const)).then((all) => {
      const el = document.createElement('canvas');
      el.width = el.height = 544;
      const ctx = el.getContext('2d', { alpha: false });
      if (!alive || !ctx) return;
      const pics = new Map(all.flatMap(([u, image]) => (image ? [[u, image] as const] : [])));
      drawMixCover(ctx, scene, pics, 0, getComputedStyle(document.body).fontFamily);
      el.toBlob((blob) => {
        if (!blob || !alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      }, 'image/jpeg', 0.9);
    });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [pick]);
  return pick ? url : null;
}
