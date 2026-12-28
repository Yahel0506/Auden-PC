/*
 * The outline of one or two drops of glass as an SVG path. Two that are near run together as the phone's shader has them
 * (`joined` in GlassMaterial.kt): traced along the field's zero, square by square.
 */
import type { Box } from './liquidMorph';

export interface Drops {
  panel: Box;
  panelRadius: number;
  button: Box | null;
  buttonRadius: number;
  blend: number;
}

const n = (v: number) => Math.round(v * 100) / 100;

export function roundedPath({ x, y, width, height }: Box, radius: number): string {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const arc = (dx: number, dy: number) => `a${n(r)} ${n(r)} 0 0 1 ${n(dx)} ${n(dy)}`;
  return `M${n(x + r)} ${n(y)}h${n(width - 2 * r)}${arc(r, r)}v${n(height - 2 * r)}${arc(-r, r)}h${n(2 * r - width)}${arc(-r, -r)}v${n(2 * r - height)}${arc(r, -r)}Z`;
}

/** How far a point is outside a rounded rectangle (inside: below nothing). */
export function distanceTo(box: Box, radius: number, px: number, py: number): number {
  const r = Math.min(radius, box.width / 2, box.height / 2);
  const qx = Math.abs(px - box.x - box.width / 2) - box.width / 2 + r;
  const qy = Math.abs(py - box.y - box.height / 2) - box.height / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Two distances run together where they are nearer than [reach]. */
export function joined(a: number, b: number, reach: number): number {
  if (reach < 0.5) return Math.min(a, b);
  const t = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / reach));
  return b + (a - b) * t - reach * t * (1 - t);
}

/** Whether the button's drop still shows: past the panel's, or pulling its edge out. */
function apart({ panel, panelRadius, button, buttonRadius, blend }: Drops): boolean {
  if (!button || Math.min(button.width, button.height) < 1) return false;
  const reach = Math.max(blend, 0);
  const inside = distanceTo(panel, panelRadius, button.x + button.width / 2, button.y + button.height / 2);
  return inside + Math.max(button.width, button.height) / 2 + reach > 0 && buttonRadius > 0;
}

export function dropOutline(drops: Drops): string {
  const { panel, panelRadius, button, buttonRadius, blend } = drops;
  if (!button || !apart(drops)) return roundedPath(panel, panelRadius);
  if (blend < 0.5) return roundedPath(panel, panelRadius) + roundedPath(button, buttonRadius);
  const left = Math.min(panel.x, button.x) - 12;
  const top = Math.min(panel.y, button.y) - 12;
  const right = Math.max(panel.x + panel.width, button.x + button.width) + 12;
  const bottom = Math.max(panel.y + panel.height, button.y + button.height) + 12;
  const step = Math.max(3, Math.sqrt(((right - left) * (bottom - top)) / 6000));
  const cols = Math.ceil((right - left) / step) + 1;
  const rows = Math.ceil((bottom - top) / step) + 1;
  const field = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = left + i * step;
      const y = top + j * step;
      field[j * cols + i] = joined(distanceTo(panel, panelRadius, x, y), distanceTo(button, buttonRadius, x, y), blend);
    }
  }
  return trace(field, cols, rows, left, top, step);
}

/** The loops where [field] crosses zero, their corners rounded through the middles of their sides. */
function trace(field: Float32Array, cols: number, rows: number, left: number, top: number, step: number): string {
  // Each crossing lies on a side of the grid, known by a number; each square joins two of them.
  const next = new Map<number, number>();
  const points = new Map<number, readonly [number, number]>();
  const across = (i: number, j: number) => (j * cols + i) * 2;
  const down = (i: number, j: number) => (j * cols + i) * 2 + 1;
  const at = (i: number, j: number) => field[j * cols + i]!;
  const crossing = (key: number, i: number, j: number, di: number, dj: number) => {
    if (points.has(key)) return key;
    const a = at(i, j);
    const t = a / (a - at(i + di, j + dj));
    points.set(key, [left + (i + di * t) * step, top + (j + dj * t) * step]);
    return key;
  };
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const code = (at(i, j) < 0 ? 1 : 0) | (at(i + 1, j) < 0 ? 2 : 0) | (at(i + 1, j + 1) < 0 ? 4 : 0) | (at(i, j + 1) < 0 ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const T = () => crossing(across(i, j), i, j, 1, 0);
      const B = () => crossing(across(i, j + 1), i, j + 1, 1, 0);
      const L = () => crossing(down(i, j), i, j, 0, 1);
      const R = () => crossing(down(i + 1, j), i + 1, j, 0, 1);
      // The inside on the right hand of the way round.
      const join = (from: number, to: number) => next.set(from, to);
      if (code === 1) join(L(), T());
      else if (code === 2) join(T(), R());
      else if (code === 3) join(L(), R());
      else if (code === 4) join(R(), B());
      else if (code === 5) join(L(), T()), join(R(), B());
      else if (code === 6) join(T(), B());
      else if (code === 7) join(L(), B());
      else if (code === 8) join(B(), L());
      else if (code === 9) join(B(), T());
      else if (code === 10) join(T(), R()), join(B(), L());
      else if (code === 11) join(B(), R());
      else if (code === 12) join(R(), L());
      else if (code === 13) join(R(), T());
      else if (code === 14) join(T(), L());
    }
  }
  let path = '';
  while (next.size) {
    const start = next.keys().next().value as number;
    const loop: Array<readonly [number, number]> = [];
    let key: number | undefined = start;
    while (key !== undefined && next.has(key)) {
      loop.push(points.get(key)!);
      const to: number = next.get(key)!;
      next.delete(key);
      key = to;
    }
    if (loop.length < 3) continue;
    const mid = (a: readonly [number, number], b: readonly [number, number]) => `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
    path += `M${mid(loop[loop.length - 1]!, loop[0]!)}`;
    loop.forEach((point, i) => (path += `Q${n(point[0])} ${n(point[1])} ${mid(point, loop[(i + 1) % loop.length]!)}`));
    path += 'Z';
  }
  return path;
}
