import { useEffect, useRef, type RefObject } from 'react';
import { glassRefractionScale, useGlass } from '@/auden/appearance/glass';
import { DropController } from './dropController';

/** Mounts the selection drop on the list's layers; `route` makes it look again when the page changes. */
export function useSidebarDrop(
  scroll: RefObject<HTMLElement | null>,
  fillRegion: RefObject<HTMLElement | null>,
  lensRegion: RefObject<HTMLElement | null>,
  bar: RefObject<HTMLElement | null>,
  route: string,
): void {
  const controller = useRef<DropController | null>(null);
  const opacity = useGlass((s) => s.opacity);
  useEffect(() => {
    if (!scroll.current || !fillRegion.current || !lensRegion.current || !bar.current) return;
    const c = new DropController({ scroll: scroll.current, fillRegion: fillRegion.current, lensRegion: lensRegion.current, bar: bar.current });
    controller.current = c;
    return () => {
      c.dispose();
      controller.current = null;
    };
  }, [scroll, fillRegion, lensRegion, bar]);
  useEffect(() => controller.current?.setAmountScale(glassRefractionScale(opacity)), [opacity]);
  // The router sets aria-current in the same commit, which the controller's observer also sees; this covers a same-row change.
  useEffect(() => controller.current?.scheduleSync(), [route]);
}
