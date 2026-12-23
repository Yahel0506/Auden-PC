/**
 * The pure parts of the Replay Year story: curves, the liquid's spring, its look per card, and the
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

// ── The look of a card ──────────────────────────────────────────────────────

/** Where the liquid sits for one card: its fold phase, how high it is poured, and the two softboxes. */
export interface Look {
  phase: number;
  level: number;
  a: Rgb;
  b: Rgb;
}

/** The look of the card at [index], lit by its picture's two colours (0..255), as the phone's per-card looks: irregular on purpose. */
export function lookOf(glows: readonly [Rgb, Rgb], index: number): Look {
  const unit = (c: Rgb): Rgb => [c[0] / 255, c[1] / 255, c[2] / 255];
  return {
    phase: 0.7 + index * 1.9,
    level: 0.33 + ((index * 37) % 5) * 0.025,
    a: unit(glows[0]),
    b: unit(glows[1]),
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
