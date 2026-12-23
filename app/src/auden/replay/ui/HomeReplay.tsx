import { useEffect, useRef } from 'react';
import drops from '@/assets/video/replay-drops.mp4?url';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { cancelFrame, requestFrame } from '@/lib/frames';
import { PrefetchLink } from '@/components/PrefetchLink';
import { useReducedMotion } from '@/lib/reduceMotion';
import { useOnStage } from '@/lib/useOnStage';
import { isReplayYearSeason, replayYearOf } from '../year';

const SEASON_KEY = 'auden:replay-season';

/**
 * Whether the year story is on offer: 1 to 31 December. For screenshots the season can be forced with `?replay=season`
 * or the `auden:replay-season` key in localStorage set to `on`.
 */
export function replaySeasonOn(now: Date, search: string): boolean {
  if (isReplayYearSeason(now)) return true;
  if (new URLSearchParams(search).get('replay') === 'season') return true;
  try {
    return globalThis.localStorage?.getItem(SEASON_KEY) === 'on';
  } catch {
    return false;
  }
}

/** The year the banner speaks of: the year ending in December, else this year (when forced). */
export const replaySeasonYear = (now: Date): number => replayYearOf(now) ?? now.getFullYear();

/**
 * The travelling rim: each stretch's width, how much of the way round it shows, how bright, and which way it turns
 * (RIM_ARCS). Long and thin to short and thick over one another, and a fainter pair the other way.
 */
const RIM_ARCS = [
  { width: 1.4, span: 0.46, strength: 0.8, back: false },
  { width: 2.6, span: 0.3, strength: 0.9, back: false },
  { width: 4.2, span: 0.15, strength: 1, back: false },
  { width: 1.2, span: 0.34, strength: 0.55, back: true },
  { width: 2.2, span: 0.18, strength: 0.65, back: true },
];

/** Once round the card. */
const RIM_TURN_MS = 7000;
/** Sixty a second is smooth for a turn this slow: a faster screen is not drawn for twice as often. */
const RIM_FRAME_MS = 1000 / 60;

/** The card's corner (squircle-[26px] in global.css): its radius, and superellipse(1.824) as an exponent. */
const CORNER = 26 * 1.607;
const CORNER_POWER = 2 ** 1.824;
const CORNER_STEPS = 16;

/** What lies within [edge] of a w × h card's outline, all in canvas pixels: the card less the same shape that much smaller. */
function rimPath(w: number, h: number, ratio: number, edge: number): Path2D {
  const radius = Math.max(0, Math.min(CORNER * ratio, w / 2, h / 2) - edge);
  const path = new Path2D();
  path.rect(0, 0, w, h);
  // Clockwise from the top right corner; each corner's curve starts where the straight side ends.
  for (const [sx, sy, swap] of [[1, -1, false], [1, 1, true], [-1, 1, false], [-1, -1, true]] as const) {
    for (let i = 0; i <= CORNER_STEPS; i++) {
      const angle = ((swap ? CORNER_STEPS - i : i) / CORNER_STEPS) * (Math.PI / 2);
      const along = Math.sin(angle) ** (2 / CORNER_POWER);
      const down = Math.cos(angle) ** (2 / CORNER_POWER);
      const x = w / 2 + sx * (w / 2 - edge - radius + radius * along);
      const y = h / 2 + sy * (h / 2 - edge - radius + radius * down);
      if (sx === 1 && sy === -1 && i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
  }
  path.closePath();
  return path;
}

/** The five stretches of light on [ctx], each within its own rim, [share] of the way round. */
function drawRim(ctx: CanvasRenderingContext2D, paths: Path2D[], share: number): void {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  RIM_ARCS.forEach(({ span, strength, back }, i) => {
    const light = ctx.createConicGradient((back ? -1 : 1) * share * 2 * Math.PI, w / 2, h / 2);
    light.addColorStop(0, 'rgb(255 255 255 / 0)');
    light.addColorStop(0.25 - span / 2, 'rgb(255 255 255 / 0)');
    light.addColorStop(0.25, `rgb(255 255 255 / ${strength})`);
    light.addColorStop(0.25 + span / 2, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = light;
    ctx.fill(paths[i]!, 'evenodd');
  });
}

/**
 * The glass edge: a bright arc of light goes round the card's rim, thin at its ends and thickest at its middle. One canvas
 * the card's size: as five turning layers more than twice as wide as the card, all painted anew at each new width, they
 * took half of Home's frames while the side panel slid in or the window was resized.
 */
function Rim({ moving }: { moving: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const turned = useRef(0);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || typeof ctx.createConicGradient !== 'function') return;
    let paths: Path2D[] = [];
    const draw = () => drawRim(ctx, paths, turned.current / RIM_TURN_MS);
    const fit = () => {
      const ratio = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(el.clientWidth * ratio));
      const h = Math.max(1, Math.round(el.clientHeight * ratio));
      if (paths.length && el.width === w && el.height === h) return;
      el.width = w;
      el.height = h;
      paths = RIM_ARCS.map(({ width }) => rimPath(w, h, ratio, Math.round(width * ratio)));
      draw();
    };
    fit();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    observer?.observe(el);
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestFrame(tick);
      if (last && now - last < RIM_FRAME_MS - 1) return;
      if (last) turned.current = (turned.current + now - last) % RIM_TURN_MS;
      last = now;
      draw();
    };
    if (moving) frame = requestFrame(tick);
    return () => {
      cancelFrame(frame);
      observer?.disconnect();
    };
  }, [moving]);
  return <canvas ref={canvas} aria-hidden="true" className="replay-rim pointer-events-none absolute inset-0 size-full squircle-[26px]" />;
}

/**
 * The year story's way in, at the top of Home while it is on offer (ReplayYearBanner.kt): the logo's drops, in the
 * phone's own looping clip, on black whatever the theme; the year in large type and REPLAY small above it. Opens the story.
 */
export function ReplayYearBanner({ year }: { year: number }) {
  const title = translateUi('replay.title');
  const card = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const still = useReducedMotion();
  const moving = useOnStage(card) && !still;
  useEffect(() => {
    if (moving) void video.current?.play()?.catch(() => undefined);
    else video.current?.pause();
  }, [moving]);
  return (
    <PrefetchLink
      to="/replay/year"
      aria-label={`${title} ${year}`}
      className="mx-(--body-gutter) block py-2 text-white transition-transform duration-200 ease-panel active:scale-[0.98]"
    >
      <div ref={card} data-moving={moving ? '' : undefined} className="@container relative isolate h-44 overflow-hidden squircle-[26px] bg-black">
        {/* A square as wide as the card, centred on it: the card is a window on its middle. */}
        <video
          ref={video}
          src={drops}
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          aria-hidden="true"
          tabIndex={-1}
          className="pointer-events-none absolute top-1/2 left-0 aspect-square w-full max-w-none -translate-y-1/2 object-cover"
        />
        <span aria-hidden="true" className="replay-edge squircle-[26px]" />
        <div className="absolute inset-0 flex translate-y-[19px] flex-col items-center justify-center">
          <span className="text-[15px] leading-5 font-black tracking-[2px]">REPLAY</span>
          <span className="translate-y-[-0.13em] leading-none font-black tracking-[-3px] [font-size:min(132px,35cqw)]">{year}</span>
        </div>
        <Rim moving={moving} />
      </div>
    </PrefetchLink>
  );
}

/** Outside the season: the Replay as a small plain chip in the Home header row. */
export function ReplayChip() {
  return (
    <PrefetchLink to="/replay" className="inline-flex h-8 items-center rounded-pill bg-quaternary px-3.5 type-callout-emphasized text-primary transition-[background-color] hover:bg-quinary">
      {translateUi('replay.title')}
    </PrefetchLink>
  );
}
