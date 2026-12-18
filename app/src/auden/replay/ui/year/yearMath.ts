import { YearSlide, hueOf } from '../../year';

/**
 * The pure parts of the Replay Year story: curves, the liquid's spring, its palette and look per card, and the
 * frame gate. No DOM, no WebGL, no clock of its own: every function takes the time it needs.
 */

export type Rgb = readonly [number, number, number];

// ── Curves (the phone's, ReplayYearMotion.kt) ───────────────────────────────

/** How far through [start]..[start]+[duration] the time [t] is, 0..1. */
export function windowOf(t: number, start: number, duration: number): number {
  return clamp01((t - start) / Math.max(duration, 1));
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function easeOutCubic(x: number): number {
  return 1 - (1 - x) ** 3;
}

export function easeOutQuint(x: number): number {
  return 1 - (1 - x) ** 5;
}

export function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** Past the end and back: the overshoot the entrances land with. */
export function easeOutBack(x: number, overshoot = 1.70158): number {
  const c3 = overshoot + 1;
  const y = x - 1;
  return 1 + c3 * y * y * y + overshoot * y * y;
}

/**
 * The count-up value at [elapsed] ms into a card, for a figure that runs to [target] from [start] over
 * [duration] ms: fast at first, then settling onto the figure. Whole numbers.
 */
export function countAt(target: number, elapsed: number, start: number, duration: number): number {
  return Math.round(target * easeOutCubic(windowOf(elapsed, start, duration)));
}

// ── The liquid's spring ─────────────────────────────────────────────────────

/** Natural frequency of the backdrop's spring, rad/s: critically damped, settling in about a second. */
export const SPRING_OMEGA = 6;

/**
 * Moves each of [values] toward its [targets] by one critically damped spring step over [dt] seconds, in
 * place. Sub-stepped so a slow frame cannot overshoot. [velocities] carries each spring's speed between frames.
 */
export function stepSprings(values: number[], velocities: number[], targets: readonly number[], dt: number, omega = SPRING_OMEGA): void {
  let left = Math.min(Math.max(dt, 0), 0.1);
  const sub = 1 / 120;
  while (left > 1e-9) {
    const h = Math.min(sub, left);
    for (let i = 0; i < values.length; i++) {
      const x = values[i]!;
      const v = velocities[i]!;
      const a = -omega * omega * (x - targets[i]!) - 2 * omega * v;
      const nv = v + a * h;
      velocities[i] = nv;
      values[i] = x + nv * h;
    }
    left -= h;
  }
}

// ── The palette and look of a card ──────────────────────────────────────────

/** HSL to RGB, all in 0..1 except the hue in degrees. */
export function hslToRgb(hue: number, sat: number, light: number): Rgb {
  const h = ((hue % 360) + 360) % 360 / 360;
  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const channel = (t0: number): number => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)];
}

/**
 * The two softboxes either side of the liquid, from a card's hue: the hue itself, and the one a half-turn of
 * the wheel away less a little, so the two lights differ.
 */
export function softboxesOf(hue: number): { a: Rgb; b: Rgb } {
  return {
    a: hslToRgb(hue, 0.85, 0.6),
    b: hslToRgb(hue + 150, 0.8, 0.62),
  };
}

/** Where the liquid sits for one card: its fold phase, how high it is poured, and the two softboxes. */
export interface Look {
  phase: number;
  level: number;
  a: Rgb;
  b: Rgb;
}

/** The look of [slide] at [index] in the story, as the phone's per-card looks: irregular on purpose. */
export function lookOf(slide: YearSlide, index: number): Look {
  const { a, b } = softboxesOf(hueOf(slide));
  return {
    phase: 0.7 + index * 1.9,
    level: 0.33 + ((index * 37) % 5) * 0.025,
    a,
    b,
  };
}

/** The look as the eight numbers the spring moves: phase, level, and the two softboxes' channels. */
export function lookValues(look: Look): number[] {
  return [look.phase, look.level, ...look.a, ...look.b];
}

// ── The frame gate ──────────────────────────────────────────────────────────

/** Whether a frame is due at [now] given the last drawn at [last], for a [fps] cap. One ms of slack for rAF jitter. */
export function frameDue(now: number, last: number, fps: number): boolean {
  return now - last >= 1000 / fps - 1;
}

/** The sway: a full turn every [loopMs], so the liquid's slow drift loops without a seam. */
export function swayAngle(nowMs: number, loopMs = 6_000): number {
  return ((nowMs % loopMs) / loopMs) * Math.PI * 2;
}
