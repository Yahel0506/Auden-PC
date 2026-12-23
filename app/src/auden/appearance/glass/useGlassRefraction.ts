import { useEffect, type RefObject } from 'react';
import { useGlass } from '../glass';
import { barLens } from './material';
import { acquireLensFilter, supportsLensFilter, type LensFilterHandle } from './lensFilter';

/**
 * Gives an element the glass's lens: the displacement filter for its size and the slider's refraction, set as
 * `--glass-refraction` (which glass-bar / glass-layer put last in their backdrop-filter, after saturate and blur).
 * Maps are made once per size (and per slider step), cached, and nothing runs per frame. Without Chromium's
 * `backdrop-filter: url()`, in solid mode, or if the filter cannot be made, the variable is unset: the glass is
 * the same without the bending.
 */
export function useGlassRefraction(ref: RefObject<HTMLElement | null>, enabled = true): void {
  const solid = useGlass((s) => s.solid);
  const opacity = useGlass((s) => s.opacity);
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
      const next = acquireLensFilter({ width, height, radius, ...barLens(opacity) });
      if (!next) {
        el.style.removeProperty('--glass-refraction');
        return;
      }
      el.style.setProperty('--glass-r', `${radius}px`);
      el.style.setProperty('--glass-refraction', next.ref);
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
  }, [ref, enabled, solid, opacity]);
}
