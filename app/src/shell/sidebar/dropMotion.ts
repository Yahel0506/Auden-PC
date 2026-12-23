/*
 * The sidebar selector's motion: the selection drop of the phone's floating tab bar
 * (GlassSelectionPill.kt: GlassPillMotion and PillSquashModel), on the vertical axis. Its constants are the phone's, and
 * so is the maths: a travel spring, a lift on two under-damped springs that is held for the whole journey and released
 * at 92 % of it, a fast critically damped material spring, the acceleration squash and the glass-to-flat hand-off.
 *
 * Positions are in rows (1 = one row pitch) so the springs are the phone's tab-step springs unchanged; the squash
 * model is fed the position in CSS px, as the phone feeds it dp. Pure: the caller owns the clock.
 */

export const TRAVEL_STIFFNESS = 280;
export const TRAVEL_DAMPING = 31.4;
export const LIFT_STIFFNESS = 250;
export const LIFT_DAMPING_ACROSS = 16;
export const LIFT_DAMPING_ALONG = 19;
export const MATERIAL_STIFFNESS = 1000;
export const MATERIAL_DAMPING = 63.3;
export const HANDOVER_START = 0.92;
export const HANDOVER_TAU = 0.09;
export const GLASS_RETURN_TAU = 0.05;
export const SIGN_TAU = 0.25;
/** The pill's way to a finger: critically damped, over in about a fifth of a second. */
export const APPROACH_STIFFNESS = 520;
export const APPROACH_DAMPING = 45.6;
/** How near the pointer, in rows, the drop counts as there. */
export const ARRIVE_EPS = 0.12;
export const FOLLOW_TAU = 0.05;
/** The whole bar swells this much while a pointer holds the selection. */
export const HELD_BAR_SCALE = 1.045;

const SAMPLE_WINDOW = 0.22;
const SENSITIVITY = 0.0001;
/** +-17 %: the drop travels inside the bar, and more would climb out of it. */
export const MAX_DEFORMATION = 0.17;
const RESPONSE_TIME = 0.12;

/** Semi-implicit Euler in 1/240 s substeps, so a long frame cannot blow it up. */
export function springStep(x: number, vel: number, target: number, dt: number, stiffness: number, damping: number): [number, number] {
  let t = dt;
  let px = x;
  let pv = vel;
  while (t > 0) {
    const step = t > 1 / 240 ? 1 / 240 : t;
    const accel = -stiffness * (px - target) - damping * pv;
    pv += accel * step;
    px += pv * step;
    t -= step;
  }
  return [px, pv];
}

/** A spring step snapped to its target once it has nothing left to say. */
export function stepLift(x: number, vel: number, target: number, dt: number, stiffness: number, damping: number): [number, number] {
  const r = springStep(x, vel, target, dt, stiffness, damping);
  return Math.abs(r[0] - target) < 0.0008 && Math.abs(r[1]) < 0.01 ? [target, 0] : r;
}

/**
 * Acceleration to deformation: the position over a short window, differentiated twice and averaged, scaled and
 * clamped, then eased so a single noisy frame cannot flick it. Tuned in px/s^2.
 */
export class SquashModel {
  private history: Array<[number, number]> = [];
  tracking = false;
  private value = 0;

  start(): void {
    this.history = [];
    this.value = 0;
    this.tracking = true;
  }

  stop(): void {
    this.tracking = false;
    this.history = [];
    this.value = 0;
  }

  track(x: number, now: number, dt: number): number {
    if (!this.tracking) return this.value;
    this.history.push([x, now]);
    const cutoff = now - SAMPLE_WINDOW;
    this.history = this.history.filter((h) => h[1] >= cutoff);
    const raw = Math.max(-MAX_DEFORMATION, Math.min(MAX_DEFORMATION, this.averageAcceleration() * SENSITIVITY));
    const ease = Math.max(0, Math.min(1, dt / RESPONSE_TIME));
    this.value += (raw - this.value) * ease;
    return this.value;
  }

  private averageAcceleration(): number {
    const h = this.history;
    if (h.length < 3) return 0;
    const velocities: Array<[number, number]> = [];
    for (let i = 1; i < h.length; i++) {
      const dt = h[i]![1] - h[i - 1]![1];
      if (dt <= 0) continue;
      velocities.push([(h[i]![0] - h[i - 1]![0]) / dt, (h[i]![1] + h[i - 1]![1]) / 2]);
    }
    if (velocities.length < 2) return 0;
    let total = 0;
    let count = 0;
    for (let i = 1; i < velocities.length; i++) {
      const dt = velocities[i]![1] - velocities[i - 1]![1];
      if (dt <= 0) continue;
      total += (velocities[i]![0] - velocities[i - 1]![0]) / dt;
      count++;
    }
    return count === 0 ? 0 : total / count;
  }
}

const signOf = (span: number): number => (Math.abs(span) < 1e-6 ? 0 : Math.sign(span));

export interface DropFrame {
  /** Where the drop is, in rows. */
  position: number;
  /** Size lifts: 0 at rest, 1 at the raised size, overshooting both. */
  liftAcross: number;
  liftAlong: number;
  /** How much of the material is on, 0..1. */
  material: number;
  /** Squash along the travel axis: along scales by 1 + this, across by 1 - this. */
  deviation: number;
  /** How much of the drop still reads as glass, 1 lifted to 0 flat. */
  glassPresence: number;
  /** Nothing left but a flat fill at rest size. */
  isFlat: boolean;
}

export class DropMotion {
  position: number;
  liftAcross = 0;
  liftAlong = 0;
  material = 0;
  deviation = 0;
  glassPresence = 0;
  isFlat = true;
  /** Where the drop is drawn this frame, in rows: under a pointer it is the pointer's chase, otherwise the travel. */
  shown = 0;
  /** One row pitch in px, which the squash model samples the travel in. */
  stepPx = 0;
  reduceMotion = false;

  target: number;
  private from: number;
  vel = 0;
  private travelActive = false;
  private lifted = false;
  private liftAcrossPos = 0;
  private liftAcrossVel = 0;
  private liftAlongPos = 0;
  private liftAlongVel = 0;
  private matPos = 0;
  private matVel = 0;
  /** A pointer is down on the bar and the drop is answering it. */
  held = false;
  private index = 0;
  private touching = false;
  private dragging = false;
  private approaching = false;
  private approachVel = 0;
  private landOnArrival = false;
  private dragFollow = 0;
  private dragTarget = 0;
  private travelSign = 0;
  private travelSignEased = 0;
  private handover = 1;
  private squash = 0;
  private readonly squashModel = new SquashModel();

  constructor(initial = 0) {
    this.position = initial;
    this.target = initial;
    this.from = initial;
  }

  get moving(): boolean {
    return !this.isFlat;
  }

  /** A row was chosen: travel there, lifted. A new target mid-travel keeps position and velocity. */
  animateTo(next: number): void {
    if (this.reduceMotion) return this.snapTo(next);
    if (next === this.target && this.travelActive) return;
    if (next === this.position && !this.travelActive) return;
    this.index = next;
    this.travelActive = true;
    this.lifted = true;
    this.from = this.position;
    this.target = next;
    this.travelSign = signOf(next - this.from);
    this.isFlat = false;
  }

  /** The rows moved under the drop (a list grew, a section appeared): it goes with them, keeping its motion. */
  shift(delta: number): void {
    this.position += delta;
    this.target += delta;
    this.from += delta;
    this.dragFollow += delta;
    this.dragTarget += delta;
    this.shown += delta;
  }

  /** Place the drop at rest, with no travel and no lift. */
  snapTo(target: number): void {
    this.position = target;
    this.target = target;
    this.from = target;
    this.vel = 0;
    this.travelActive = false;
    this.dragging = this.touching = this.approaching = this.landOnArrival = this.held = false;
    this.index = target;
    this.lifted = false;
    this.liftAcrossPos = this.liftAcrossVel = this.liftAlongPos = this.liftAlongVel = this.matPos = this.matVel = 0;
    this.handover = 1;
    this.squash = 0;
    this.squashModel.stop();
    this.travelSign = this.travelSignEased = 0;
    this.publish();
    this.isFlat = true;
  }

  /**
   * A pointer is down over the row at [cell]. Wherever the drop is: it lifts and goes to the pointer, fast, on a critically
   * damped spring (only lifts, when the pointer is on the row it already stands on). Let go ([touchUp]) it lands there.
   */
  touchDown(cell: number): void {
    if (this.reduceMotion) return;
    const from = this.dragging ? this.dragFollow : this.position;
    this.touching = true;
    this.landOnArrival = false;
    this.index = cell;
    this.approachVel = this.travelActive ? this.vel : 0;
    this.dragging = true;
    this.dragFollow = from;
    this.dragTarget = cell;
    this.travelActive = false;
    this.vel = 0;
    this.approaching = Math.abs(this.dragTarget - this.dragFollow) > ARRIVE_EPS;
    this.travelSign = this.approaching ? signOf(this.dragTarget - this.dragFollow) : 0;
    this.lifted = true;
    this.held = true;
    this.isFlat = false;
  }

  /** The pointer came up: the drop comes down where it is (or lands there once it arrives). */
  touchUp(): void {
    if (!this.touching) return;
    this.touching = false;
    if (this.approaching) {
      this.landOnArrival = true;
      return;
    }
    this.land();
  }

  /** The press went nowhere (the pointer left the row, say): the drop goes back to [selected]. */
  cancelTouch(selected: number): void {
    if (!this.touching) return;
    this.touching = false;
    this.approaching = false;
    this.landOnArrival = false;
    const from = this.dragFollow;
    this.dragging = false;
    this.held = false;
    this.index = selected;
    this.travelActive = true;
    this.position = from;
    this.vel = 0;
    this.from = from;
    this.target = selected;
    this.travelSign = signOf(selected - from);
  }

  private land(): void {
    this.approaching = false;
    this.landOnArrival = false;
    this.dragging = false;
    this.held = false;
    this.lifted = false;
    this.travelActive = true;
    this.position = this.dragFollow;
    this.vel = 0;
    this.from = this.dragFollow;
    this.target = this.index;
    this.travelSign = 0;
  }

  private travelProgress(): number {
    const span = Math.abs(this.target - this.from);
    if (span < 1e-6) return 1;
    return Math.max(0, Math.min(1, 1 - Math.abs(this.target - this.position) / span));
  }

  /** One frame of everything. False once all of it has settled. */
  tick(dt: number, now: number): boolean {
    let travelSettled = true;
    if (this.travelActive) {
      const [p, v] = springStep(this.position, this.vel, this.target, dt, TRAVEL_STIFFNESS, TRAVEL_DAMPING);
      this.position = p;
      this.vel = v;
      travelSettled = Math.abs(p - this.target) < 0.003 && Math.abs(v) < 0.05;
      if (travelSettled) {
        this.position = this.target;
        this.vel = 0;
      }
    }
    // Under a pointer: on its way to it, flat and fast.
    if (this.dragging) {
      if (this.approaching) {
        [this.dragFollow, this.approachVel] = springStep(this.dragFollow, this.approachVel, this.dragTarget, dt, APPROACH_STIFFNESS, APPROACH_DAMPING);
        if (Math.abs(this.dragFollow - this.dragTarget) < ARRIVE_EPS) {
          this.approaching = false;
          this.approachVel = 0;
          this.travelSign = 0;
          if (this.landOnArrival) this.land();
        }
      } else {
        this.dragFollow += (this.dragTarget - this.dragFollow) * (1 - Math.exp(-dt / FOLLOW_TAU));
      }
    }
    // The lift, held for the journey and released on landing.
    if (!this.dragging && (travelSettled || this.travelProgress() >= HANDOVER_START)) this.lifted = false;
    const liftTarget = this.lifted ? 1 : 0;
    [this.liftAcrossPos, this.liftAcrossVel] = stepLift(this.liftAcrossPos, this.liftAcrossVel, liftTarget, dt, LIFT_STIFFNESS, LIFT_DAMPING_ACROSS);
    [this.liftAlongPos, this.liftAlongVel] = stepLift(this.liftAlongPos, this.liftAlongVel, liftTarget, dt, LIFT_STIFFNESS, LIFT_DAMPING_ALONG);
    [this.matPos, this.matVel] = stepLift(this.matPos, this.matVel, liftTarget, dt, MATERIAL_STIFFNESS, MATERIAL_DAMPING);
    const liftSettled = !this.lifted && this.liftAcrossPos === 0 && this.liftAlongPos === 0 && this.matPos === 0;
    // The deflation outlives the spring that carried the drop there.
    if (this.travelActive && travelSettled && liftSettled && !this.dragging) this.travelActive = false;

    if (this.stepPx > 0) {
      if (!this.squashModel.tracking) this.squashModel.start();
      this.squash = this.squashModel.track((this.dragging ? this.dragFollow : this.position) * this.stepPx, now, dt);
      if (this.travelSignEased === 0) this.travelSignEased = this.travelSign;
      else if (this.travelSignEased !== this.travelSign) {
        this.travelSignEased += (this.travelSign - this.travelSignEased) * (1 - Math.exp(-dt / SIGN_TAU));
        if (Math.abs(this.travelSign - this.travelSignEased) < 0.01) this.travelSignEased = this.travelSign;
      }
      // Keep the force's magnitude and take its sign from the direction of travel, so a trip deforms one way all along.
      const key = this.travelSignEased;
      if (key !== 0) this.squash = this.squash * (1 - Math.abs(key)) - key * Math.abs(this.squash);
    }

    const handoverTarget = this.lifted ? 0 : 1;
    const tau = handoverTarget > this.handover ? HANDOVER_TAU : GLASS_RETURN_TAU;
    this.handover += (handoverTarget - this.handover) * (1 - Math.exp(-dt / tau));
    if (Math.abs(handoverTarget - this.handover) < 0.002) this.handover = handoverTarget;

    const settled = !this.travelActive && !this.dragging && liftSettled && Math.abs(this.squash) < 0.0005 && this.handover >= 1;
    if (settled) {
      this.squashModel.stop();
      this.squash = 0;
      this.travelSign = this.travelSignEased = 0;
    }
    this.publish();
    this.isFlat = settled;
    return !settled;
  }

  private publish(): void {
    this.shown = this.dragging ? this.dragFollow : this.position;
    this.liftAcross = this.liftAcrossPos;
    this.liftAlong = this.liftAlongPos;
    this.material = Math.max(0, Math.min(1, this.matPos));
    this.deviation = this.squash;
    this.glassPresence = Math.max(0, Math.min(1, 1 - this.handover));
  }

  frame(): DropFrame {
    return { position: this.shown, liftAcross: this.liftAcross, liftAlong: this.liftAlong, material: this.material, deviation: this.deviation, glassPresence: this.glassPresence, isFlat: this.isFlat };
  }

  /** The size drawn this frame between [rest] and [lifted], squashed along the travel axis (height) and across it (width). */
  liveSize(rest: { w: number; h: number }, lifted: { w: number; h: number }): { w: number; h: number } {
    const w = rest.w + (lifted.w - rest.w) * this.liftAcross;
    const h = rest.h + (lifted.h - rest.h) * this.liftAlong;
    return { w: w * (1 - this.deviation), h: h * (1 + this.deviation) };
  }
}

/** The rim and its shadow are gone by the time the hand-off is 55 % through. */
export const rimOf = (presence: number): number => Math.max(0, Math.min(1, (presence - 0.45) / 0.55));
