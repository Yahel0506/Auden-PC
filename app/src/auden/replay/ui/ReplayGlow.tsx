import { useEffect, useState } from 'react';
import { cachedBackdropTrio, loadBackdropTrio, type Vec3 } from '@/lib/meshPalette';

const rgbOf = (v: Vec3): string => `rgb(${Math.round(v[0] * 255)} ${Math.round(v[1] * 255)} ${Math.round(v[2] * 255)})`;

/** A hue from a name, so a page with no artwork still has one colour of its own. */
function hashHue(seed: string): number {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}

/**
 * The slow glow behind the Replay's header: one absolutely positioned element, a radial fade (a mask, not a blur),
 * in the dominant colour of the top artist's picture. It changes colour with the spring curve and never animates on
 * its own, so it costs nothing while the page is still.
 */
export function ReplayGlow({ artwork, seed }: { artwork: string | null; seed: string }) {
  const [tint, setTint] = useState<string | null>(() => {
    const known = artwork ? cachedBackdropTrio(artwork) : null;
    return known ? rgbOf(known.prim) : null;
  });

  useEffect(() => {
    let alive = true;
    if (!artwork) {
      setTint(null);
      return;
    }
    const known = cachedBackdropTrio(artwork);
    if (known) {
      setTint(rgbOf(known.prim));
      return;
    }
    loadBackdropTrio(artwork)
      .then((trio) => alive && setTint(rgbOf(trio.prim)))
      .catch(() => alive && setTint(null));
    return () => {
      alive = false;
    };
  }, [artwork]);

  const colour = tint ?? `hsl(${hashHue(seed)} 60% 44%)`;
  const fade = 'radial-gradient(ellipse 70% 100% at 30% 0%, #000 0%, transparent 72%)';
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[440px] opacity-45 transition-[background-color] duration-700 [transition-timing-function:var(--spring-soft)]"
      style={{ backgroundColor: colour, maskImage: fade, WebkitMaskImage: fade }}
    />
  );
}
