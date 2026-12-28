import { prefersReducedMotion } from '@/lib/reduceMotion';
import { useGlass } from '@/auden/appearance/glass';
import { FlexSpring } from './flexSpring';

/*
 * The lens the switches, the sliders and the segmented choices lift under the pointer: the phone's (LiquidLens.kt),
 * after UiUi's LiquidLensView (https://github.com/ktiays/UiUi, MIT License, Copyright (c) 2026 ktiays). Its springs and
 * its give are the phone's; its sizes are taken down by [scale], for a pointer in place of a finger.
 */

export interface LensPose {
  /** Its middle along the control, and its size, in px. */
  x: number;
  width: number;
  height: number;
  /** How much of it is glass, 0 to 1. */
  lift: number;
}

export interface LensSize {
  width: number;
  height: number;
}

const bulk = ({ width, height }: LensSize) => Math.min(1, Math.max(0, (Math.min(width, height) - 37) / 33));

/** Longer and flatter as it gathers speed, shorter and taller as it loses it. [size] is its size lifted, unscaled. */
export function lensStretch(acceleration: number, size: LensSize): [number, number] {
  const t = bulk(size);
  const mix = (a: number, b: number) => a + (b - a) * t;
  const reach = mix(10, 100);
  const low = (side: number) => Math.max(mix(0.9, 0.75), 1 - reach / side);
  const high = (side: number) => Math.min(mix(1.1, 1.15), 1 + reach / side);
  const soft = (value: number, lo: number, hi: number) => {
    const tail = (hi - lo) / 3;
    if (value < lo) return lo + tail * Math.tanh((0.55 * (value - lo)) / tail);
    if (value > hi) return hi + tail * Math.tanh((0.55 * (value - hi)) / tail);
    return value;
  };
  const a = acceleration / mix(2000, 2500);
  return [
    soft(1 + a * (high(size.width) - 1), low(size.width), high(size.width)),
    soft(1 + a * (low(size.height) - 1), low(size.height), high(size.height)),
  ];
}

/** The least it stays up, so that a quick click is seen. */
const HANG = 0.22;
const SMOOTH = 0.3;

export class LiquidLens {
  private placed = false;
  private x = new FlexSpring(0);
  private toX = 0;
  private paceX = 0.3;
  private dampX = 1;
  private width = new FlexSpring(0);
  private height = new FlexSpring(0);
  private to: LensSize = { width: 0, height: 0 };
  private lifted = false;
  private dropping = false;
  private upFor = 0;
  private expansion = new FlexSpring(0);
  private glass = new FlexSpring(0);
  private lastX = NaN;
  private lastSpeed = 0;
  private speed = 0;
  private acceleration = 0;
  private scaleX = new FlexSpring(1);
  private scaleY = new FlexSpring(1);
  private shift = new FlexSpring(0);
  private frame = 0;
  private last = 0;
  readonly growth: LensSize;

  /** [small] is the thumbs' of the switches and the sliders. [draw] is given every pose, and whether it is at rest. */
  constructor(
    private readonly small: boolean,
    private readonly scale: number,
    private readonly draw: (pose: LensPose, resting: boolean) => void,
  ) {
    this.growth = small ? { width: 21 * scale, height: (115 / 3 - 24) * scale } : { width: 24 * scale, height: 16 * scale };
  }

  /** Where it rests, and how large. At once the first time, with less motion asked for, or when [animate] is false. */
  moveTo(x: number, size: LensSize, response: number, damping: number, animate = true): void {
    this.toX = x;
    this.to = size;
    this.paceX = response;
    this.dampX = damping;
    if (!this.placed || !animate || prefersReducedMotion()) {
      this.placed = true;
      this.x.snap(x);
      this.width.snap(size.width);
      this.height.snap(size.height);
      this.lastX = NaN;
      this.draw(this.pose(), !this.frame);
    } else this.run();
  }

  lift(): void {
    // Solid surfaces have no glass anywhere, this included: it slides as the plain fill it is.
    if (prefersReducedMotion() || useGlass.getState().solid) return;
    this.dropping = false;
    if (this.lifted) return;
    this.lifted = true;
    this.upFor = 0;
    if (this.small) this.nudge(1, 0.27, 0.032);
    this.run();
  }

  drop(): void {
    if (this.lifted) this.dropping = true;
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private nudge(way: number, response: number, share: number): void {
    const push = way * share * ((2 * Math.PI) / response) ** 2;
    this.expansion.push(push);
    if (way > 0) this.glass.push(push);
  }

  pose(): LensPose {
    const e = this.expansion.value;
    const lift = Math.min(1, Math.max(0, this.glass.value));
    return {
      x: this.x.value + this.shift.value * this.scaleX.value,
      width: Math.max(0, this.width.value + this.growth.width * e) * this.scaleX.value,
      height: Math.max(0, this.height.value + this.growth.height * e) * this.scaleY.value,
      lift: lift < 1 / 512 ? 0 : lift,
    };
  }

  private run(): void {
    if (this.frame) return;
    this.last = performance.now();
    const step = (now: number) => {
      const moving = this.advance(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      this.frame = moving ? requestAnimationFrame(step) : 0;
      this.draw(this.pose(), !moving);
    };
    this.frame = requestAnimationFrame(step);
  }

  /** One frame; false once it is home. */
  advance(seconds: number): boolean {
    if (seconds <= 0) return true;
    const { small, expansion, glass, x, width, height, to } = this;
    if (this.lifted) {
      this.upFor += seconds;
      if (this.dropping && this.upFor >= HANG) {
        this.lifted = false;
        this.dropping = false;
        if (small) this.nudge(-1, 0.5, 0.016);
      }
    }
    const up = this.lifted ? 1 : 0;
    const response = small ? (this.lifted ? 0.27 : 0.5) : 0.25;
    const damping = small ? (this.lifted ? 0.625 : 0.7) : 1;
    expansion.advance(seconds, up, response, damping);
    glass.advance(seconds, up, this.lifted ? response : 0.4, this.lifted ? damping : 1);
    x.advance(seconds, this.toX, this.paceX, this.dampX);
    width.advance(seconds, to.width, 0.25, 1);
    height.advance(seconds, to.height, 0.25, 1);
    this.stretch(seconds);
    const home =
      !this.lifted && expansion.restsAt(0, 0.001) && glass.restsAt(0, 0.001) && x.restsAt(this.toX, 0.02) &&
      width.restsAt(to.width, 0.02) && height.restsAt(to.height, 0.02) &&
      this.scaleX.restsAt(1, 0.0005) && this.scaleY.restsAt(1, 0.0005) && this.shift.restsAt(0, 0.02);
    if (!home) return true;
    for (const spring of [expansion, glass, this.shift]) spring.snap(0);
    this.scaleX.snap(1);
    this.scaleY.snap(1);
    x.snap(this.toX);
    width.snap(to.width);
    height.snap(to.height);
    this.lastX = NaN;
    return false;
  }

  private stretch(seconds: number): void {
    const { scale } = this;
    const lifted = { width: this.to.width + this.growth.width, height: this.to.height + this.growth.height };
    const whole = { width: lifted.width / scale, height: lifted.height / scale };
    let along: [number, number] = [1, 1];
    // Only glass gives: a thumb set from elsewhere slides as it is.
    if (this.lifted && !Number.isNaN(this.lastX)) {
      const here = this.lastX + SMOOTH * (this.x.value - this.lastX);
      this.speed += SMOOTH * ((here - this.lastX) / scale / seconds - this.speed);
      this.acceleration += SMOOTH * ((Math.abs(this.speed) - Math.abs(this.lastSpeed)) / seconds - this.acceleration);
      this.lastSpeed = this.speed;
      this.lastX = here;
      along = lensStretch(this.acceleration, whole);
    } else {
      this.lastX = this.x.value;
      this.speed = this.lastSpeed = this.acceleration = 0;
    }
    const t = bulk(whole);
    const response = 0.444 + 0.056 * t;
    const damping = 0.56 + (this.lifted ? 0.34 : 0.44) * t;
    this.scaleX.advance(seconds, along[0], response, damping);
    this.scaleY.advance(seconds, along[1], response, damping);
    this.shift.advance(seconds, (1 - along[0]) * lifted.width * 0.5 * Math.sign(this.speed), response, damping);
  }
}
