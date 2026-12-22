import { useRef, type PointerEvent } from 'react';

/** How far across a drag on the cover has to go to change the song. */
export const SWIPE_MIN_PX = 80;

/** Which way a finished drag asks to go: left = the next song, right = the one before; null = it was not a swipe. */
export function swipeDirection(dx: number, dy: number): 'next' | 'previous' | null {
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx < 0 ? 'next' : 'previous';
}

/**
 * Swipe on the full player's cover (mobile: the now-playing artwork): it follows the pointer sideways and springs back,
 * and past [SWIPE_MIN_PX] changes the song.
 */
export function useCoverSwipe(onSwipe: (direction: 'next' | 'previous') => void) {
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const settle = (el: HTMLElement) => {
    el.style.transition = 'translate 0.4s var(--spring-soft)';
    el.style.translate = '0px';
  };
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0) return;
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const from = start.current;
      if (!from || from.id !== e.pointerId) return;
      const dx = e.clientX - from.x;
      e.currentTarget.style.transition = 'none';
      e.currentTarget.style.translate = `${dx * 0.6}px`;
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const from = start.current;
      if (!from || from.id !== e.pointerId) return;
      start.current = null;
      settle(e.currentTarget);
      const direction = swipeDirection(e.clientX - from.x, e.clientY - from.y);
      if (direction) onSwipe(direction);
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) {
      start.current = null;
      settle(e.currentTarget);
    },
  };
}
