/*
 * UiUi's springs (https://github.com/ktiays/UiUi, MIT License, Copyright (c) 2026 ktiays), as the phone has them
 * (FlexSpring.kt): given by a response in seconds and a damping ratio.
 */

/** A value on a spring that can be sent elsewhere at any time and keeps its speed. */
export class FlexSpring {
  velocity = 0;
  constructor(public value: number) {}

  snap(to: number): void {
    this.value = to;
    this.velocity = 0;
  }

  /** [seconds] on, towards [target]: the exact solution, so a dropped frame changes nothing. */
  advance(seconds: number, target: number, response: number, damping: number): void {
    if (seconds <= 0) return;
    const omega = (2 * Math.PI) / response;
    const from = this.value - target;
    if (damping >= 1) {
      const b = this.velocity + omega * from;
      const decay = Math.exp(-omega * seconds);
      this.value = target + (from + b * seconds) * decay;
      this.velocity = (b - omega * (from + b * seconds)) * decay;
      return;
    }
    const pull = damping * omega;
    const ring = omega * Math.sqrt(1 - damping * damping);
    const b = (this.velocity + pull * from) / ring;
    const decay = Math.exp(-pull * seconds);
    const c = Math.cos(ring * seconds);
    const s = Math.sin(ring * seconds);
    this.value = target + (from * c + b * s) * decay;
    this.velocity = ((b * ring - pull * from) * c - (from * ring + pull * b) * s) * decay;
  }

  push(by: number): void {
    this.velocity += by;
  }

  restsAt(target: number, within: number): boolean {
    return Math.abs(this.value - target) < within && Math.abs(this.velocity) < within * 10;
  }
}

export const RUBBER_LIMIT = 12;

/** How far something held gives, in px, for a pointer [past] its end: less and less, and never the limit. */
export function rubber(past: number): number {
  return past === 0 ? 0 : Math.sign(past) * RUBBER_LIMIT * (1 - 1 / ((0.55 * Math.abs(past)) / RUBBER_LIMIT + 1));
}
