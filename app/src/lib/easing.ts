/** Compose's FastOutSlowInEasing, cubic-bezier(0.4, 0, 0.2, 1), for what is drawn by hand rather than by CSS. */
export function fastOutSlowIn(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // x(t) = 3(1-t)²t·0.4 + 3(1-t)t²·0.2 + t³, solved by halving; y(t) = 3(1-t)t² + t³.
  let lo = 0;
  let hi = 1;
  let t = x;
  for (let i = 0; i < 14; i++) {
    const u = 1 - t;
    if (3 * u * u * t * 0.4 + 3 * u * t * t * 0.2 + t * t * t < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return 3 * (1 - t) * t * t + t * t * t;
}
