/*
 * How a list's or an artist's page comes in: one element after another, each rising a little into its place, from the
 * moment the page is open (the phone's PageEntrance.kt). What loads later does the same when it arrives. An element says
 * which group it is of with `data-enter`: a group comes in once in the life of a page, so a row that is only scrolled to
 * is simply there, and so is all of a page that is come back to. `data-enter="photo"` waits for its picture.
 */
import { useLayoutEffect, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router';
import { springAt } from '@/components/popup';
import { prefersReducedMotion } from '@/lib/reduceMotion';
import { flyIfReady, pageIs, pageArrivesAt } from './coverFlight';

/** Between one element and the next, and the most any waits for. */
const STEP_MS = 18;
const MAX_STEPS = 13;
/** What arrives this close together comes in as one wave. */
const WAVE_MS = 120;

interface Way {
  rise: number;
  stiffness: number;
}
const ELEMENT: Way = { rise: 24, stiffness: 180 };
/** A picture the width of the page takes longer, and comes from further: at a row's pace it only looks swapped. */
const PHOTO: Way = { rise: 40, stiffness: 80 };

/** The way in as keyframes, and how long it takes. The fade is behind the slide, which covers most of its way at once. */
export function entranceFrames({ rise, stiffness }: Way): { frames: Keyframe[]; duration: number } {
  const seconds = 9.2 / Math.sqrt(stiffness);
  const frames = Array.from({ length: 25 }, (_, i) => {
    const at = i === 24 ? 1 : springAt((i / 24) * seconds, 1, stiffness);
    return { opacity: at ** 1.8, translate: `0 ${((1 - at) * rise).toFixed(2)}px` };
  });
  return { frames, duration: seconds * 1000 };
}

/** Which groups have come in, and the turn of each element of a wave. */
export class Entrance {
  private readonly began = new Map<string, number>();
  private waveAt = -Infinity;
  private place = 0;

  /** How long an element of [group] that is there at [now] waits, or null where it is to be there already. */
  turn(group: string, now: number): number | null {
    const start = this.began.get(group);
    if (start !== undefined && now - start > WAVE_MS) return null;
    if (start === undefined) {
      if (now - this.waveAt > WAVE_MS) {
        this.waveAt = now;
        this.place = 0;
      }
      this.began.set(group, now);
    }
    return Math.max(0, this.waveAt + Math.min(this.place++, MAX_STEPS) * STEP_MS - now);
  }
}

/** A list, an album, an artist, a folder: pages with one thing on them. */
const PAGES = /^\/(album|playlist|artist|toppick|local\/playlist|spotify\/playlist|browse|library\/folders)(\/|$)/;

export function usePageEntrance(content: RefObject<HTMLElement | null>): void {
  const { key, pathname } = useLocation();
  const type = useNavigationType();
  useLayoutEffect(() => {
    const page = content.current;
    pageIs(decodeURIComponent(pathname));
    if (!page || typeof MutationObserver !== 'function' || prefersReducedMotion()) return;
    const path = decodeURIComponent(pathname);
    const entrance = new Entrance();
    const seen = new WeakSet<Element>();
    const still = type === 'POP' || !PAGES.test(path);
    const look = () => {
      flyIfReady(page, path);
      const now = performance.now();
      const hold = Math.max(0, pageArrivesAt() - now);
      for (const el of page.querySelectorAll<HTMLElement>('[data-enter]')) {
        if (seen.has(el)) continue;
        const group = el.dataset.enter!;
        const photo = group.startsWith('photo');
        if (photo && el instanceof HTMLImageElement && !('loaded' in el.dataset)) continue;
        seen.add(el);
        if (still || typeof el.animate !== 'function') continue;
        if (el.getBoundingClientRect().top > window.innerHeight) continue;
        const wait = entrance.turn(group, now);
        if (wait === null) continue;
        const { frames, duration } = entranceFrames(photo ? PHOTO : ELEMENT);
        el.animate(frames, { duration, delay: hold + wait, fill: 'backwards' });
      }
    };
    look();
    const observer = new MutationObserver(look);
    observer.observe(page, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-enter', 'data-loaded'] });
    return () => observer.disconnect();
  }, [content, key, pathname, type]);
}
