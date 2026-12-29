import { useEffect, type RefObject } from 'react';
import { useUi } from '@/state/ui';
import { useGlass } from '../glass';
import { ACCENTS, useAccent } from '@/auden/accent/accent';
import { acquireLensFilter, supportsLensFilter, type LensFilterHandle } from './lensFilter';
import { barLens } from './material';
import { prismFilter } from './sharedGlass';
import { tintOf, washOf } from './regular';
import { acquireRegularFilter } from './regularFilter';

/**
 * Gives an element the glass of its own size, with its lens: one filter, set as `--glass-refraction`, which glass-bar
 * and glass-layer wear in place of the one shared by every size.
 * Maps are made once per size (and per slider step), cached, and nothing runs per frame. Without Chromium's
 * `backdrop-filter: url()`, in solid mode, or if the filter cannot be made, the variable is unset: the glass is
 * the same without the bending.
 */
export function useGlassRefraction(ref: RefObject<HTMLElement | null>, enabled = true): void {
  const solid = useGlass((s) => s.solid);
  const opacity = useGlass((s) => s.opacity);
  const tinted = useGlass((s) => s.accentTint);
  const prism = useGlass((s) => s.style === 'PRISM');
  const accent = useAccent((s) => s.accent);
  const theme = useUi((s) => s.theme);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled || solid || !supportsLensFilter()) return;
    let handle: LensFilterHandle | null = null;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let first = true;

    const apply = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      if (!width || !height) return;
      const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, height / 2, width / 2);
      const dark = getComputedStyle(el).getPropertyValue('--glass-theme').trim() === 'dark';
      const tint = tintOf(opacity);
      const next = prism ? acquireLensFilter({ width, height, radius, ...barLens(opacity) }) : acquireRegularFilter({ m: Math.min(width, height), dark, tint, wash: tinted ? washOf(ACCENTS[accent], dark, tint) : null, size: { width, height, radius } });
      if (!next) {
        el.style.removeProperty('--glass-refraction');
        return;
      }
      el.style.setProperty('--glass-r', `${radius}px`);
      el.style.setProperty('--glass-refraction', prism ? prismFilter(next.ref) : next.ref);
      handle?.release();
      handle = next;
    };

    const observer = new ResizeObserver(() => {
      // The first size lands at once; a window being dragged wider is settled for a moment before each new map.
      if (first) {
        first = false;
        frame = requestAnimationFrame(apply);
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(apply, 90);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      handle?.release();
      el.style.removeProperty('--glass-refraction');
    };
  }, [ref, enabled, solid, opacity, tinted, prism, accent, theme]);
}
