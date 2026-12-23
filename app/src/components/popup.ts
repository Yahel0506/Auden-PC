import { prefersReducedMotion } from '@/lib/reduceMotion';

/*
 * How a menu or a dialog comes and goes, as on the phone (IosMenu.kt, PopupMotion.kt): it grows on a spring from a corner
 * or its centre, and shrinks away faster than it came. The surface itself is only scaled: opacity on it would hide the
 * page from its own glass (a backdrop root), so each layer inside fades instead.
 */

export interface PopupMotionSpec {
  /** Scale it grows from. */
  from: number;
  origin: string;
  damping: number;
  stiffness: number;
  /** The way out, in ms. */
  leaveMs: number;
}

/** GlassAlertDialog, AlertScaffold: spring(0.82, StiffnessMedium) from 0.88; out in 150 ms. */
export const DIALOG_MOTION: PopupMotionSpec = { from: 0.88, origin: 'center', damping: 0.82, stiffness: 1500, leaveMs: 150 };
/** IosMenuPopover: spring(1, 600) from 0.3 at the corner by the button; out in 170 ms. */
export const menuMotion = (origin: string): PopupMotionSpec => ({ from: 0.3, origin, damping: 1, stiffness: 600, leaveMs: 170 });

/** Where a unit spring is at [t] seconds, from 0 to 1. */
export function springAt(t: number, damping: number, stiffness: number): number {
  const w = Math.sqrt(stiffness);
  if (damping >= 1) return 1 - (1 + w * t) * Math.exp(-w * t);
  const wd = w * Math.sqrt(1 - damping * damping);
  return 1 - Math.exp(-damping * w * t) * (Math.cos(wd * t) + ((damping * w) / wd) * Math.sin(wd * t));
}

/** The spring as a CSS easing, over the time it takes to come within a thousandth. */
export function springEasing(damping: number, stiffness: number): { easing: string; duration: number } {
  const seconds = (damping >= 1 ? 9.2 : 7 / damping) / Math.sqrt(stiffness);
  const steps = 32;
  const points = Array.from({ length: steps + 1 }, (_, i) => (i === steps ? 1 : springAt((i / steps) * seconds, damping, stiffness)).toFixed(4));
  return { easing: `linear(${points.join(',')})`, duration: seconds * 1000 };
}

/** Not in the tests, whose page draws nothing: a closed dialog is gone at once there. */
const canAnimate = (el: Element) => import.meta.env.MODE !== 'test' && typeof el.animate === 'function';

/** Plays [card] in, its scrim with it. */
export function enterPopup(card: HTMLElement, scrim: HTMLElement | null, spec: PopupMotionSpec): void {
  if (!canAnimate(card)) return;
  const reduced = prefersReducedMotion();
  const { easing, duration } = springEasing(spec.damping, spec.stiffness);
  const fade = { duration: reduced ? 140 : Math.round(duration * 0.4), easing: 'ease-out', fill: 'backwards' } as const;
  card.style.transformOrigin = spec.origin;
  if (!reduced) card.animate([{ transform: `scale(${spec.from})` }, { transform: 'none' }], { duration, easing });
  for (const layer of card.children) layer.animate([{ opacity: 0 }, {}], fade);
  card.animate([{ boxShadow: '0 0 0 transparent' }, {}], fade);
  scrim?.animate([{ opacity: 0 }, {}], fade);
}

/**
 * Plays [root] out after React has let go of it: whatever closed the popup, a picture of it takes its place for the time
 * of the exit. Call it as the popup unmounts, while it is still in the page.
 */
export function leavePopup(root: HTMLElement, spec: PopupMotionSpec): void {
  if (!canAnimate(root) || !root.isConnected) return;
  const ghost = root.cloneNode(true) as HTMLElement;
  const from = root.querySelectorAll<HTMLElement>('*');
  ghost.querySelectorAll<HTMLElement>('*').forEach((el, i) => {
    el.removeAttribute('id');
    el.removeAttribute('role');
    const source = from[i];
    if (source instanceof HTMLCanvasElement && source.width && source.height) (el as HTMLCanvasElement).getContext('2d')?.drawImage(source, 0, 0);
  });
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.classList.add('popup-ghost');
  const scrolled = [...from].map((el, i) => [i, el.scrollTop] as const).filter(([, top]) => top > 0);
  queueMicrotask(() => {
    // Still there: React only ran the effect again (StrictMode), nothing closed.
    if (root.isConnected) return;
    document.body.append(ghost);
    const all = ghost.querySelectorAll<HTMLElement>('*');
    for (const [i, top] of scrolled) all[i]!.scrollTop = top;
    const reduced = prefersReducedMotion();
    const timing = { duration: reduced ? 100 : spec.leaveMs, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' } as const;
    const card = ghost.matches('[data-popup-card]') ? ghost : ghost.querySelector<HTMLElement>('[data-popup-card]');
    if (card) {
      if (!reduced) card.animate([{ transform: 'none' }, { transform: `scale(${spec.from})` }], timing);
      card.animate([{}, { boxShadow: '0 0 0 transparent' }], timing);
      for (const layer of card.children) layer.animate([{}, { opacity: 0 }], timing);
    }
    ghost.querySelector('[data-popup-scrim]')?.animate([{}, { opacity: 0 }], timing);
    setTimeout(() => ghost.remove(), timing.duration);
  });
}
