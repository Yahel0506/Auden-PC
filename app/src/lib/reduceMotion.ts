import { useSyncExternalStore } from 'react';

/**
 * Reduce animation (Settings › General): the app's own switch, which acts like the system's
 * prefers-reduced-motion everywhere. CSS follows `<html data-reduce-animation>`; code asks
 * [prefersReducedMotion] or [useReducedMotion] (or [reducedMotionMedia] where it wants a MediaQueryList).
 */
const KEY = 'auden:reduce-animation';
const QUERY = '(prefers-reduced-motion: reduce)';

const listeners = new Set<() => void>();
let own = (() => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();

const system = () => typeof matchMedia === 'function' && matchMedia(QUERY).matches;

function apply() {
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-reduce-animation', own);
}
apply();

export const reduceAnimation = (): boolean => own;

export function setReduceAnimation(on: boolean): void {
  own = on;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Storage unavailable: the choice holds for this session.
  }
  apply();
  for (const l of [...listeners]) l();
}

/** The switch or the system's setting. */
export const prefersReducedMotion = (): boolean => own || system();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  const query = typeof matchMedia === 'function' ? matchMedia(QUERY) : null;
  query?.addEventListener?.('change', onChange);
  return () => {
    listeners.delete(onChange);
    query?.removeEventListener?.('change', onChange);
  };
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}

/** The app's switch alone, for the settings page. */
export function useReduceAnimationSetting(): boolean {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    reduceAnimation,
    () => false,
  );
}

const media = new Map<() => void, () => void>();
/** A MediaQueryList-shaped view of [prefersReducedMotion], for code that subscribes to `change`. */
export const reducedMotionMedia = {
  get matches() {
    return prefersReducedMotion();
  },
  addEventListener(_type: 'change', cb: () => void) {
    media.get(cb)?.();
    media.set(cb, subscribe(cb));
  },
  removeEventListener(_type: 'change', cb: () => void) {
    media.get(cb)?.();
    media.delete(cb);
  },
};
