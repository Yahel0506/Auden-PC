import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from '@/lib/reduceMotion';
import { springEasing } from './popup';

/** What a row opens underneath itself: it grows to its height on the menus' spring, and folds back before it goes. */
export function Unfold({ open, children }: { open: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const ref = useRef<HTMLDivElement>(null);
  const was = useRef(open);

  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    const el = ref.current;
    if (!el || import.meta.env.MODE === 'test' || typeof el.animate !== 'function' || prefersReducedMotion()) {
      if (!open) setShown(false);
      return;
    }
    // From wherever the last turn left it: a second click halfway goes back from there.
    const from = { height: `${open && el.getAnimations().length === 0 ? 0 : el.offsetHeight}px`, opacity: getComputedStyle(el).opacity };
    if (open && el.getAnimations().length === 0) from.opacity = '0';
    el.getAnimations().forEach((a) => a.cancel());
    const { easing, duration } = springEasing(1, 600);
    const run = el.animate([from, open ? { height: `${el.scrollHeight}px`, opacity: 1 } : { height: '0px', opacity: 0 }], { duration, easing, fill: open ? 'none' : 'forwards' });
    if (!open) run.onfinish = () => setShown(false);
  }, [open]);

  if (!shown) return null;
  return (
    <div ref={ref} className="overflow-hidden" inert={!open}>
      {children}
    </div>
  );
}
