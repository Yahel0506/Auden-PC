import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { artColours, FALLBACK_COLOURS, fromHsl, toHsl } from '@/lib/artPalette';
import { fastOutSlowIn } from '@/lib/easing';
import type { Rgb } from '@/lib/meshPalette';
import { useReducedMotion } from '@/lib/reduceMotion';
import type { BackdropMotion, PlayerTheme } from '@/state/ui';
import { backdropRenderer, FLOW_SPEED, FLOW_STRENGTH, forgetBackdropRenderer } from './backdropRenderer';
import { blurredCovers, CoverBlur } from './CoverBlur';
import { coverMeshes, type CoverMesh } from './coverMesh';

/** A slow drift needs no more than about thirty pictures a second. */
const FRAME_MS = 1000 / 30;
const MESH_FADE_MS = 900;
const PANEL_MS = 560;
const COLOUR_FADE_MS = 1400;
const DRIFT_MS = 8000;
const DRIFT = Math.PI * 0.45;

interface Props {
  theme: PlayerTheme;
  motion: BackdropMotion;
  artworkUrl: string | null;
  /** The song: the classic mesh drifts when it changes. */
  trackKey: string;
  playing: boolean;
  /** False while the player is still opening or closing, or under a video: what is drawn holds still. */
  active: boolean;
  /** The lyrics or the queue are open. */
  panels: boolean;
  /** The artwork's box: Continuation goes on from its bottom edge. */
  artwork: React.RefObject<HTMLElement | null>;
}

/** What the full-screen player stands on, one of the phone's three (PlayerTheme): Continuation, Colors or Blur. */
export function PlayerBackdrop(props: Props) {
  return (
    <div className="pointer-events-none absolute inset-0 -z-1 overflow-hidden bg-[#121212]" data-player-backdrop={props.theme} aria-hidden="true">
      {props.theme === 'blur' ? <CoverBlur artworkUrl={props.artworkUrl} /> : <Drawn key={props.theme} {...props} />}
    </div>
  );
}

/** Any cover makes a rich mesh: a little more colour, and neither too dark nor too light (Color.tuned, Color.dimmed). */
const tuned = (c: Rgb): Rgb => {
  const [h, s, l] = toHsl(c);
  return fromHsl(h, Math.min(1, s * 1.35), Math.min(0.58, Math.max(0.28, l)));
};
const dimmed = (c: Rgb): Rgb => {
  const [h, s] = toHsl(c);
  return fromHsl(h, s, 0.12);
};
/** The classic mesh's floor and its four colours. */
export const blobColours = (found: readonly Rgb[]): Rgb[] => {
  const four = [...found, ...FALLBACK_COLOURS].slice(0, 4).map(tuned);
  return [dimmed(four[0]!), ...four];
};
const mixed = (from: Rgb[], to: Rgb[], k: number): Rgb[] => to.map((c, i) => c.map((v, j) => from[i]![j]! + (v - from[i]![j]!) * k) as Rgb);

/** A value on its way to another. */
interface Move {
  from: number;
  to: number;
  start: number;
}
const REST = -Infinity;
const along = (start: number, ms: number, now: number) => (start === REST ? 1 : fastOutSlowIn((now - start) / ms));
const valueOf = (m: Move, ms: number, now: number) => m.from + (m.to - m.from) * along(m.start, ms, now);

function Drawn({ theme, motion, artworkUrl, trackKey, playing, active, panels, artwork }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const [generation, setGeneration] = useState(0);
  // Kept outside React: the frame loop reads and writes these.
  const s = useRef({
    shown: coverMeshes.peek(artworkUrl) as CoverMesh | null,
    incoming: null as CoverMesh | null,
    fadeStart: REST,
    from: blobColours([]),
    to: blobColours([]),
    colourStart: REST,
    coloured: false,
    drift: { from: 0, to: 0, start: REST } as Move,
    panel: { from: Number(panels), to: Number(panels), start: REST } as Move,
    phase: 0,
    seam: -1,
    flowing: false,
    still,
    wake: () => {},
  }).current;
  s.still = still;
  s.flowing = theme === 'continuation' && motion === 'animated' && playing && active && !still;

  useEffect(() => {
    if (!artworkUrl) return;
    let live = true;
    if (theme === 'continuation') {
      void coverMeshes.load(artworkUrl).then(
        (mesh) => {
          if (!live) return;
          // One that was still coming in is what the next fades from, or a quick run of songs would never settle.
          if (s.incoming) s.shown = s.incoming;
          s.incoming = null;
          s.fadeStart = REST;
          if (s.shown && s.shown !== mesh && !s.still) {
            s.incoming = mesh;
            s.fadeStart = performance.now();
          } else s.shown = mesh;
          s.wake();
        },
        // An unreadable cover keeps the colours already there.
        () => undefined,
      );
    } else {
      void artColours(artworkUrl).then((found) => {
        if (!live || !found) return;
        const next = blobColours(found);
        const now = performance.now();
        s.from = s.coloured && !s.still ? mixed(s.from, s.to, along(s.colourStart, COLOUR_FADE_MS, now)) : next;
        s.to = next;
        s.colourStart = s.coloured && !s.still ? now : REST;
        s.coloured = true;
        s.wake();
      });
    }
    return () => {
      live = false;
    };
  }, [artworkUrl, theme, s]);

  // The blobs drift when the player opens and when the song changes, and then come to rest.
  useEffect(() => {
    if (theme !== 'colors' || !active || s.still) return;
    const now = performance.now();
    const from = valueOf(s.drift, DRIFT_MS, now);
    s.drift = { from, to: from + DRIFT, start: now };
    s.wake();
  }, [trackKey, theme, active, s]);

  useEffect(() => {
    if (s.panel.to === Number(panels)) return;
    const now = performance.now();
    s.panel = s.still ? { from: Number(panels), to: Number(panels), start: REST } : { from: valueOf(s.panel, PANEL_MS, now), to: Number(panels), start: now };
    s.wake();
  }, [panels, s]);

  useEffect(() => {
    if (s.flowing) s.wake();
  }, [s, motion, playing, active, still]);

  useLayoutEffect(() => {
    const box = host.current;
    const renderer = backdropRenderer();
    if (!box || !renderer) return;
    box.append(renderer.canvas);

    let measured = false;
    const measure = () => {
      const all = box.getBoundingClientRect();
      const art = artwork.current?.getBoundingClientRect();
      renderer.resize(all.width || window.innerWidth, all.height || window.innerHeight);
      if (art && art.height > 0) s.seam = art.bottom - all.top;
      else if (s.seam < 0) s.seam = 0;
      measured = true;
    };

    let frame = 0;
    let timer = 0;
    let last = performance.now();
    const draw = (now: number) => {
      frame = 0;
      if (!measured) measure();
      const step = Math.min(now - last, 100) / 1000;
      last = now;
      const panel = valueOf(s.panel, PANEL_MS, now);
      let moving = s.panel.start !== REST && now - s.panel.start < PANEL_MS;
      if (theme === 'continuation') {
        const fade = along(s.fadeStart, MESH_FADE_MS, now);
        if (s.incoming && fade >= 1) {
          s.shown = s.incoming;
          s.incoming = null;
          s.fadeStart = REST;
        }
        const flows = renderer.flows && motion === 'animated' && !s.still;
        if (s.flowing) s.phase += step * FLOW_SPEED;
        moving ||= s.incoming !== null || (flows && s.flowing);
        renderer.continuation({
          shown: s.shown,
          incoming: s.incoming,
          fade,
          seam: Math.max(0, s.seam) * (1 - panel),
          panel,
          flow: flows ? { phase: s.phase, strength: FLOW_STRENGTH } : null,
        });
      } else {
        const [base, ...colours] = mixed(s.from, s.to, along(s.colourStart, COLOUR_FADE_MS, now));
        moving ||= (s.colourStart !== REST && now - s.colourStart < COLOUR_FADE_MS) || (s.drift.start !== REST && now - s.drift.start < DRIFT_MS);
        renderer.blobs({ base: base!, colours, drift: valueOf(s.drift, DRIFT_MS, now) });
      }
      if (moving && !document.hidden) {
        timer = window.setTimeout(() => {
          timer = 0;
          frame = requestAnimationFrame(draw);
        }, Math.max(0, now + FRAME_MS - 4 - performance.now()));
      }
    };
    s.wake = () => {
      if (frame || timer || document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    // The first picture is there with the player, before anything moves.
    draw(performance.now());

    const resized = new ResizeObserver(() => {
      measured = false;
      s.wake();
    });
    resized.observe(box);
    if (artwork.current) resized.observe(artwork.current);
    const seen = () => s.wake();
    document.addEventListener('visibilitychange', seen);
    const lost = (event: Event) => {
      event.preventDefault();
      forgetBackdropRenderer();
      setGeneration((g) => g + 1);
    };
    renderer.canvas.addEventListener('webglcontextlost', lost);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      s.wake = () => {};
      resized.disconnect();
      document.removeEventListener('visibilitychange', seen);
      renderer.canvas.removeEventListener('webglcontextlost', lost);
      if (renderer.canvas.parentElement === box) renderer.canvas.remove();
    };
  }, [artwork, generation, motion, s, theme]);

  return <div ref={host} className="absolute inset-0" />;
}

/** Reads the cover and builds the shaders before the player opens. */
export function warmPlayerBackdrop(theme: PlayerTheme, artworkUrl: string | null | undefined): void {
  const run = () => {
    if (theme !== 'blur') backdropRenderer();
    if (!artworkUrl) return;
    const read: Promise<unknown> = theme === 'blur' ? blurredCovers.load(artworkUrl) : theme === 'continuation' ? coverMeshes.load(artworkUrl) : artColours(artworkUrl);
    void read.catch(() => undefined);
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 600 });
  else setTimeout(run, 120);
}
