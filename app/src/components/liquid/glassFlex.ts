/*
 * Glass that gives under the pointer: the phone's GlassFlex.kt (after UiUi, MIT License, Copyright (c) 2026 ktiays). It
 * does not go anywhere: held and dragged it stretches along the drag, thins across it and leans a little after it, and
 * springs back when it is let go. A small control also lifts; a menu gives with the pointer's pace.
 */
import { prefersReducedMotion } from '@/lib/reduceMotion';
import { FlexSpring } from './flexSpring';

export type FlexKind = 'control' | 'menu';

interface FlexSpec {
  lift: number;
  threshold: number;
  response: number;
  damping: number;
  trackingResponse: number;
  trackingDamping: number;
  spot: number;
  nudge: number;
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function flexSpec(width: number, height: number, kind: FlexKind): FlexSpec {
  if (kind === 'menu') return { lift: 0, threshold: 6000, response: 0.6, damping: 0.5, trackingResponse: 0.15, trackingDamping: 0.5, spot: 0.5, nudge: 0.016 };
  if (Math.max(width, height) < 120) return { lift: 16, threshold: 2000, response: 0.4, damping: 0.375, trackingResponse: 0.262, trackingDamping: 0.625, spot: 1, nudge: 0 };
  const t = clamp((Math.min(width, height) - 44) / 116);
  const s = clamp((Math.max(width, height) - 44) / 116);
  return {
    lift: mix(16, 4, t),
    threshold: mix(6000, 24000, t),
    response: mix(0.4, 0.36, s),
    damping: mix(0.375, 0.6, s),
    trackingResponse: mix(0.262, 0.314, s),
    trackingDamping: 0.625,
    spot: mix(0.3, 0.2, t),
    nudge: 0,
  };
}

export interface FlexTarget {
  scaleX: number;
  scaleY: number;
  shiftX: number;
  shiftY: number;
}
const REST: FlexTarget = { scaleX: 1, scaleY: 1, shiftX: 0, shiftY: 0 };

/** Held to a tenth either way, giving less and less past it. */
function soft(value: number): number {
  const tail = 0.2 / 3;
  if (value < 0.9) return 0.9 + tail * Math.tanh((0.55 * (value - 0.9)) / tail);
  if (value > 1.1) return 1.1 + tail * Math.tanh((0.55 * (value - 1.1)) / tail);
  return value;
}

/** Where a held piece is heading: [drag] in all, [inside] of it within the piece, [hangs] 0 by its top and 1 by its foot. */
export function flexTarget(width: number, height: number, drag: readonly [number, number], inside: readonly [number, number], kind: FlexKind, pace = 0, hangs = 0): FlexTarget {
  if (width <= 0 || height <= 0) return REST;
  const spec = flexSpec(width, height, kind);
  const menu = kind === 'menu';
  const pull = (total: number, within: number, side: number) => (Math.abs(total) - Math.abs(within) * (1 - (menu ? 40 / side : 0.25))) / spec.threshold;
  const lift = 1 + spec.lift / Math.max(width, height);
  const x = pull(drag[0], inside[0], width);
  const y = pull(drag[1], inside[1], height);
  const to = { scaleX: lift + x - y, scaleY: lift + y - x, shiftX: width * x * Math.sign(drag[0]), shiftY: height * y * Math.sign(drag[1]) };
  if (!menu) return to;
  const way = 1 - 2 * hangs;
  const pulse = (pace * way) / 8000;
  const taller = 1 + (pulse * 32) / height;
  return {
    scaleX: soft(to.scaleX * (1 - (pulse * 50) / width)),
    scaleY: soft(to.scaleY * taller),
    shiftX: to.shiftX,
    shiftY: to.shiftY - way * height * (1 - taller) * 0.7,
  };
}

/** The light under the pointer: a disc blurred by half its width, as stops of a gradient. */
const SPOT_REACH = 1.5;
const SPOT_FALLOFF = Array.from({ length: 13 }, (_, i) => {
  const d = (SPOT_REACH * i) / 12;
  const edge = Math.exp(-(SPOT_REACH ** 2) / 0.625);
  return (0.393 * (Math.exp((-d * d) / 0.625) - edge)) / (1 - edge);
});

/** Pressed: what has a drag of its own keeps it. */
const OWN_DRAG = 'input, textarea, select, [role="slider"], [role="radiogroup"], [role="switch"], [contenteditable], [data-own-drag]';

const running = new WeakMap<HTMLElement, (event: PointerEvent) => void>();

/** Lets [el] give under a pointer that has just come down on it, until it is let go and still again. */
export function flexFrom(el: HTMLElement, event: PointerEvent, kind: FlexKind, hangs = 0): void {
  if (event.button !== 0 || (event.target as Element).closest?.(OWN_DRAG)) return;
  const again = running.get(el);
  if (again) return again(event);
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  const spec = flexSpec(width, height, kind);
  const still = prefersReducedMotion();
  const back = el.querySelector<HTMLElement>(':scope > .glass-back');
  const light = back?.appendChild(Object.assign(document.createElement('span'), { className: 'flex-light' }));

  const scaleX = new FlexSpring(1);
  const scaleY = new FlexSpring(1);
  const shiftX = new FlexSpring(0);
  const shiftY = new FlexSpring(0);
  const pace = new FlexSpring(0);
  const glow = new FlexSpring(0);
  const spread = new FlexSpring(1);
  let heading = REST;
  let held = true;
  let seen = false;
  let rect = el.getBoundingClientRect();
  let start = [0, 0] as [number, number];
  let drag = [0, 0] as [number, number];
  let inside = [0, 0] as [number, number];
  let spot = [0, 0] as [number, number];

  const press = (at: PointerEvent) => {
    rect = el.getBoundingClientRect();
    start = [at.clientX - rect.left, at.clientY - rect.top];
    spot = start;
    drag = [0, 0];
    inside = [0, 0];
    held = true;
    seen = false;
    pace.snap(0);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  };
  const move = (to: PointerEvent) => {
    const x = to.clientX - rect.left;
    const y = to.clientY - rect.top;
    const within = [clamp(x, 0, width), clamp(y, 0, height)] as [number, number];
    drag = [x - start[0], y - start[1]];
    inside = [within[0] - start[0], within[1] - start[1]];
    spot = within;
  };
  const release = () => {
    held = false;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointercancel', release);
  };
  press(event);
  running.set(el, press);

  let last = performance.now();
  const frame = (now: number) => {
    const seconds = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    // A press over before a frame was drawn is still seen.
    const on = held || !seen;
    if (kind === 'menu') pace.advance(seconds, drag[1], 0.574, 0.548);
    const to = on && !still ? flexTarget(width, height, drag, inside, kind, pace.velocity, hangs) : REST;
    const response = on ? spec.trackingResponse : spec.response;
    const damping = on ? spec.trackingDamping : spec.damping;
    if (spec.nudge > 0 && on) {
      const push = spec.nudge * ((2 * Math.PI) / response) ** 2;
      scaleX.push((to.scaleX - heading.scaleX) * push);
      scaleY.push((to.scaleY - heading.scaleY) * push);
      shiftX.push((to.shiftX - heading.shiftX) * push);
      shiftY.push((to.shiftY - heading.shiftY) * push);
    }
    heading = to;
    scaleX.advance(seconds, to.scaleX, response, damping);
    scaleY.advance(seconds, to.scaleY, response, damping);
    shiftX.advance(seconds, to.shiftX, response, damping);
    shiftY.advance(seconds, to.shiftY, response, damping);
    const far = Math.hypot(drag[0], drag[1]) > 50;
    glow.advance(seconds, !on ? 0 : far ? 0.5 : 1, far || !on ? 0.5 : 0.1, 1);
    spread.advance(seconds, !on ? 4 : far ? 2 : 1, far || !on ? 0.5 : 0.1, 1);
    seen = true;
    const home = !held && !on && scaleX.restsAt(1, 0.0004) && scaleY.restsAt(1, 0.0004) && shiftX.restsAt(0, 0.04) && shiftY.restsAt(0, 0.04) && glow.value < 0.004;
    if (home || !el.isConnected) {
      el.style.transform = '';
      light?.remove();
      release();
      running.delete(el);
      return;
    }
    el.style.transform = `translate(${(shiftX.value * scaleX.value).toFixed(2)}px, ${(shiftY.value * scaleY.value).toFixed(2)}px) scale(${scaleX.value.toFixed(5)}, ${scaleY.value.toFixed(5)})`;
    if (light) {
      const reach = Math.min(160, 1.5 * Math.min(width, height)) * SPOT_REACH * spread.value;
      const strength = spec.spot * clamp(glow.value);
      const stops = SPOT_FALLOFF.map((a, i) => `rgb(var(--flex-spot) / ${(a * strength).toFixed(4)}) ${((100 * i) / 12).toFixed(1)}%`);
      light.style.background = `radial-gradient(circle ${reach.toFixed(1)}px at ${spot[0].toFixed(1)}px ${spot[1].toFixed(1)}px, ${stops.join(',')})`;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Every round button of glass gives under the pointer, from one place. */
export function installGlassFlex(): () => void {
  const down = (event: PointerEvent) => {
    const piece = (event.target as Element | null)?.closest?.<HTMLElement>('.glass-round');
    if (piece && !(piece as HTMLButtonElement).disabled) flexFrom(piece, event, 'control');
  };
  document.addEventListener('pointerdown', down, true);
  return () => document.removeEventListener('pointerdown', down, true);
}
