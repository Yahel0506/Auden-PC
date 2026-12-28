/** cubic-bezier(x1, y1, x2, y2), for what is drawn by hand rather than by CSS. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const curve = (a: number, b: number, t: number) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    // Solved by halving.
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 14; i++) {
      if (curve(x1, x2, t) < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return curve(y1, y2, t);
  };
}

/** Compose's FastOutSlowInEasing. */
export const fastOutSlowIn = cubicBezier(0.4, 0, 0.2, 1);
