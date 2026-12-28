import { useImperativeHandle, useRef, type Ref } from 'react';
import { acquireLensFilter, type LensFilterHandle } from '@/auden/appearance/glass/lensFilter';
import type { LensPose, LensSize } from './liquidLens';

export interface LensDropHandle {
  show: (pose: LensPose, resting: boolean) => void;
}

/**
 * The drop itself, over what it stands on: the page of the control under it bent toward its rim (LENS_SHADER), a shadow
 * inside the rim, the light along its top and bottom, and round it on light a little shadow to see it by. It is always
 * as large as it gets, and moved and sized as one piece, so nothing is worked out again as it goes.
 */
export function LensDrop({ ref, kind }: { ref: Ref<LensDropHandle>; kind: 'thumb' | 'control' }) {
  const drop = useRef<HTMLSpanElement>(null);
  const held = useRef<{ size: LensSize; filter: LensFilterHandle | null } | null>(null);

  useImperativeHandle(ref, () => ({
    show(pose, resting) {
      const el = drop.current;
      if (!el) return;
      if (resting || pose.lift === 0) {
        if (!held.current) return;
        held.current.filter?.release();
        held.current = null;
        el.style.display = 'none';
        el.style.backdropFilter = '';
        return;
      }
      const near = (a: number, b: number) => Math.abs(a - b) < 14;
      if (!held.current || !near(held.current.size.width, pose.width) || !near(held.current.size.height, pose.height)) {
        const size = { width: Math.round(pose.width), height: Math.round(pose.height) };
        const before = held.current;
        const filter = acquireLensFilter({ ...size, radius: size.height / 2, refractionHeight: 0, refractionAmount: 0, drop: kind });
        before?.filter?.release();
        held.current = { size, filter };
        el.style.display = 'block';
        el.style.width = `${size.width}px`;
        el.style.height = `${size.height}px`;
        el.style.marginTop = `${-size.height / 2}px`;
        el.style.backdropFilter = filter ? filter.ref : 'saturate(1.2) brightness(1.06)';
      }
      const { size } = held.current;
      el.style.opacity = pose.lift.toFixed(3);
      el.style.transform = `translate3d(${(pose.x - size.width / 2).toFixed(2)}px,0,0) scale(${(pose.width / size.width).toFixed(4)},${(pose.height / size.height).toFixed(4)})`;
    },
  }));

  return <span ref={drop} aria-hidden="true" data-lens={kind} className="lens-drop" style={{ display: 'none' }} />;
}
