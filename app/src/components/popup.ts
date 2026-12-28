import { prefersReducedMotion } from '@/lib/reduceMotion';
import type { Box } from './liquid/liquidMorph';
import { isInSight, PopupMorph, type MorphSource } from './liquid/morphPopup';

/*
 * How a menu or a dialog comes and goes: it is made of what opened it (liquid/morphPopup.ts), and goes back into it. A
 * submenu, or a small card over a menu, only settles into place from almost its size. The surface itself is never faded:
 * opacity on it would hide the page from its own glass (a backdrop root), so each layer inside fades instead.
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

export const DIALOG_MOTION: PopupMotionSpec = { from: 0.96, origin: 'center', damping: 1, stiffness: 900, leaveMs: 110 };
export const menuMotion = (origin: string): PopupMotionSpec => ({ from: 0.94, origin, damping: 1, stiffness: 1200, leaveMs: 90 });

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

const morphs = new WeakMap<HTMLElement, PopupMorph>();

/** A menu that has just closed: a dialog its row opened in the same breath grows out of the menu itself. */
let leaving: { card: HTMLElement; morph: PopupMorph; shape: { box: Box; radius: number }; taken: HTMLElement | null } | null = null;

/** What was pressed last, and when: what a dialog that opens now is made of. */
let pressed: { el: HTMLElement; at: number } | null = null;
const PRESSED_FOR = 700;
if (typeof document !== 'undefined') {
  const note = (event: Event) => {
    const el = (event.target as Element | null)?.closest?.<HTMLElement>('button, a[href], [role="button"], [role="switch"], [role="radio"], summary');
    pressed = el ? { el, at: performance.now() } : null;
  };
  document.addEventListener('click', note, true);
}

/** Plays a menu or a dialog in, out of [source]; a dialog with none is made of whatever was just pressed. */
export function morphIn(card: HTMLElement, scrim: HTMLElement | null, spec: PopupMotionSpec, source?: MorphSource): void {
  if (!canAnimate(card)) return;
  if (prefersReducedMotion()) return enterPopup(card, scrim, spec);
  const before = morphs.get(card);
  if (before) return before.open();
  let from: MorphSource | null = source ?? null;
  let back: HTMLElement | null = null;
  if (!from && leaving) {
    leaving.taken = card;
    back = leaving.morph.source;
    from = { box: leaving.shape };
  } else if (!from && pressed && performance.now() - pressed.at < PRESSED_FOR && isInSight(pressed.el)) {
    from = { el: pressed.el };
  }
  const morph = new PopupMorph(card, scrim, from, back);
  morphs.set(card, morph);
  morph.open();
}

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
  const surface = root.matches('[data-popup-card]') ? root : root.querySelector<HTMLElement>('[data-popup-card]');
  const morph = surface ? morphs.get(surface) : undefined;
  const exit = surface && morph ? { card: surface, morph, shape: morph.outline(), taken: null as HTMLElement | null } : null;
  if (exit) leaving = exit;
  const ghost = root.cloneNode(true) as HTMLElement;
  ghost.querySelectorAll('.morph-stage, .flex-light').forEach((el) => el.remove());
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
    if (leaving === exit) leaving = null;
    // Still there: React only ran the effect again (StrictMode), nothing closed.
    if (root.isConnected) return;
    // A dialog is made of this menu now: there is nothing of it left to leave.
    if (exit?.taken) return exit.morph.drop();
    document.body.append(ghost);
    const all = ghost.querySelectorAll<HTMLElement>('*');
    for (const [i, top] of scrolled) all[i]!.scrollTop = top;
    if (exit) {
      const card = ghost.matches('[data-popup-card]') ? ghost : ghost.querySelector<HTMLElement>('[data-popup-card]')!;
      card.style.transform = '';
      exit.morph.close(card, ghost.querySelector<HTMLElement>('[data-popup-scrim]'), () => ghost.remove());
      return;
    }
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
