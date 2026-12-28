import type { CSSProperties } from 'react';

/** How much of the page's colour lies over the blur along the top edge. Short of whole, so the blur still shows through. */
const WASH_MAX = 0.75;
/** Enough stops for the wash's whole run, which is the strip's. */
const WASH_STOPS = 16;

/** y of CSS's ease-in-out at x. */
function easeInOut(x: number): number {
  let [low, high] = [0, 1];
  for (let i = 0; i < 20; i++) {
    const u = (low + high) / 2;
    if (3 * (1 - u) ** 2 * u * 0.42 + 3 * (1 - u) * u * u * 0.58 + u ** 3 < x) low = u;
    else high = u;
  }
  const u = (low + high) / 2;
  return 3 * u * u - 2 * u ** 3;
}

/** The wash over the blur, on the blur's own curve and of its own height. */
export const washGradient = `linear-gradient(${Array.from({ length: WASH_STOPS + 1 }, (_, i) => {
  const t = i / WASH_STOPS;
  const alpha = WASH_MAX * (1 - easeInOut(t));
  return `color-mix(in srgb, var(--scroll-edge-color) ${(alpha * 100).toFixed(2)}%, transparent) ${(t * 100).toFixed(2)}%`;
}).join(', ')})`;

/**
 * The phone's blur, 24 of radius along the top edge and none at the foot, in steps: each layer blurs what the one before
 * left, down to where it gives out. [blur, whole down to, gone at], in px and in parts of the strip.
 */
const BLURS = [
  [1.9, 60, 100],
  [5.7, 35, 75],
  [8.1, 10, 50],
  [6.5, 0, 25],
] as const;

/**
 * The scroll edge at the top of the page (TopFadeBlur on the phone): what scrolls up under the window's top is blurred,
 * hardest along the edge, under a wash of the page's own colour on the same curve (AUD-68), and not cut in a line. It is
 * not there with the page at rest: it comes in over the page's heading, or, over an artist's picture, once most of the
 * picture has gone. The fade follows the page's own scrolling, in CSS (`scroll-edge` in global.css).
 */
export function ScrollEdge() {
  return (
    <div className="scroll-edge" aria-hidden="true">
      <div>
        {BLURS.map(([blur, whole, gone]) => {
          const mask = `linear-gradient(#000 ${whole}%, transparent ${gone}%)`;
          return <i key={gone} style={{ backdropFilter: `blur(${blur}px)`, maskImage: mask } as CSSProperties} />;
        })}
        <i style={{ background: washGradient }} />
      </div>
    </div>
  );
}
