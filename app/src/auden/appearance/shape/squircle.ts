import type { CSSProperties } from 'react';

/*
 * Apple's continuous corner, as the phone cuts every surface (ContinuousCornerShape.kt, SquirclePillShape.kt): the
 * curvature ramps in over a cubic either side of a shorter arc (Figma's corner smoothing) instead of jumping from none
 * to a circle's. Each corner smooths into each of its two edges as far as that edge has straight run to spare, so a
 * pill keeps round ends while its long edges ease into them, and a circle stays a circle.
 */

/** GLASS_CORNER_SMOOTHING: a rounded rectangle. */
export const CORNER_SMOOTHING = 0.607;
/** SQUIRCLE_PILL_SMOOTHING: pills, and the glass of menus and alerts. */
export const PILL_SMOOTHING = 0.82;

/**
 * The same corner as CSS draws it without measuring anything, for rounded rectangles: a corner box (1 + smoothing)
 * times the radius, filled with the superellipse closest to the curve (1.1 % of the radius off at most: 0.3 px at 28).
 */
export const CSS_REACH = 1 + CORNER_SMOOTHING;
export const CSS_CORNER_SHAPE = 'superellipse(1.824)';

/** Inline style of a squircle of [radius]; a percentage (a circle) is left as it is. */
export function squircleStyle(radius: CSSProperties['borderRadius']): CSSProperties {
  if (radius === undefined) return {};
  const value = typeof radius === 'number' ? `${radius}px` : radius;
  if (value.includes('%') || value === '0' || value === '0px') return { borderRadius: radius };
  return { borderRadius: `min(calc(${value} * ${CSS_REACH}), 50%)`, cornerShape: CSS_CORNER_SHAPE } as CSSProperties;
}

/** The radius a corner was asked for, whether it is drawn round or as a CSS squircle. */
export function cornerRadiusOf(el: Element): number {
  const style = getComputedStyle(el);
  const drawn = parseFloat(style.borderTopLeftRadius) || 0;
  const shape = style.getPropertyValue('corner-top-left-shape');
  return shape && shape !== 'round' ? drawn / CSS_REACH : drawn;
}

function edgeSmoothing(smoothing: number, radius: number, otherRadius: number, length: number): number {
  if (radius <= 0) return 0;
  const straight = Math.max(0, length - radius - otherRadius);
  return Math.min(smoothing, straight / (radius + otherRadius));
}

/** Half a smoothed corner, along and in from its edge. */
function half(radius: number, smoothing: number) {
  const turn = (Math.PI / 4) * smoothing;
  const edge = (1 + smoothing) * radius;
  const arcAlong = radius - radius * Math.sin(turn);
  const arcDepth = radius * (1 - Math.cos(turn));
  const c = radius * Math.tan(turn / 2) * Math.cos(turn);
  const b = (edge - arcAlong - c) / 3;
  return { edge, arcAlong, arcDepth, a: 2 * b, b };
}

type Point = readonly [number, number];

/**
 * The outline as SVG path data, clockwise. [inset] shrinks it evenly (its corners with it), for a line along the rim;
 * [kx] and [ky] stretch the result, for an element whose own transform will undo it.
 */
export function squirclePath(width: number, height: number, radius: number, smoothing: number, inset = 0, kx = 1, ky = 1): string {
  const w = width - 2 * inset;
  const h = height - 2 * inset;
  if (w <= 0 || h <= 0) return '';
  const r = Math.min(Math.max(0, radius - inset), w / 2, h / 2);
  const n = (v: number) => String(Math.round(v * 1000) / 1000);
  const at = ([x, y]: Point) => `${n((x + inset) * kx)} ${n((y + inset) * ky)}`;
  if (r <= 0) return `M${at([0, 0])}L${at([w, 0])}L${at([w, h])}L${at([0, h])}Z`;

  const corner = (c: Point, inward: Point, outward: Point, sIn: number, sOut: number): string => {
    const i = half(r, sIn);
    const o = half(r, sOut);
    const alongIn = (distance: number, depth = 0): Point => [c[0] - inward[0] * distance + outward[0] * depth, c[1] - inward[1] * distance + outward[1] * depth];
    const alongOut = (distance: number, depth = 0): Point => [c[0] + outward[0] * distance - inward[0] * depth, c[1] + outward[1] * distance - inward[1] * depth];
    let d = `L${at(alongIn(i.edge))}`;
    if (sIn > 0) d += `C${at(alongIn(i.edge - i.a))} ${at(alongIn(i.edge - i.a - i.b))} ${at(alongIn(i.arcAlong, i.arcDepth))}`;
    d += `A${n(r * kx)} ${n(r * ky)} 0 0 1 ${at(alongOut(o.arcAlong, o.arcDepth))}`;
    if (sOut > 0) d += `C${at(alongOut(o.edge - o.a - o.b))} ${at(alongOut(o.edge - o.a))} ${at(alongOut(o.edge))}`;
    return d;
  };
  const across = edgeSmoothing(smoothing, r, r, w);
  const down = edgeSmoothing(smoothing, r, r, h);
  return (
    `M${at([r * (1 + across), 0])}` +
    corner([w, 0], [1, 0], [0, 1], across, down) +
    corner([w, h], [0, 1], [-1, 0], down, across) +
    corner([0, h], [-1, 0], [0, -1], across, down) +
    corner([0, 0], [0, -1], [1, 0], down, across) +
    'Z'
  );
}

/** The band of [thickness] just inside the outline, for `clip-path: path(evenodd, …)`. */
export const squircleRing = (width: number, height: number, radius: number, smoothing: number, thickness: number): string =>
  squirclePath(width, height, radius, smoothing) + squirclePath(width, height, radius, smoothing, thickness);
