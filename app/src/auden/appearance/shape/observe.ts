import { PILL_SMOOTHING, squirclePath, squircleRing } from './squircle';
import { EDGE_TINT_INSET, RIM_WIDTH_PX } from '../glass/material';

/*
 * Pills and glass are cut to the exact outline, which depends on their size: one ResizeObserver for all of them writes
 * it as a variable whenever they change (before paint, so a menu that grows is right in every frame). Until then, and
 * where `border-shape` is unknown, the plain round corner stands.
 *
 *  --sq            the outline, for the element's own `border-shape` (fill, shadow, clipping). Not inherited.
 *  --glass-clip    the same, for the glass layers inside the surface (`clip-path`: a backdrop-filter ignores border-shape).
 *  --glass-core    the outline less the edge tint's line; --glass-line and --glass-edge: the bands of the rim and of that line.
 */
export const PILL = 'rounded-pill';
const GLASS = ['glass-bar', 'glass-layer', 'glass-menu', 'glass-alert'];
/** A big rounded surface whose shadow and content are cut to the exact outline too (the bar on the left). */
const EXACT = 'squircle-exact';
const SELECTOR = [PILL, EXACT, ...GLASS].map((c) => `.${c}`).join(',');

export function shapeElement(el: HTMLElement, width: number, height: number): void {
  if (width <= 0 || height <= 0) return;
  const pill = el.classList.contains(PILL);
  const radius = pill ? Math.min(width, height) / 2 : parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const outline = squirclePath(width, height, radius, PILL_SMOOTHING);
  el.style.setProperty('--sq', `path("${outline}")`);
  if (!GLASS.some((c) => el.classList.contains(c))) return;
  el.style.setProperty('--glass-clip', `path("${outline}")`);
  el.style.setProperty('--glass-core', `path("${squirclePath(width, height, radius, PILL_SMOOTHING, EDGE_TINT_INSET)}")`);
  el.style.setProperty('--glass-line', `path(evenodd, "${squircleRing(width, height, radius, PILL_SMOOTHING, RIM_WIDTH_PX)}")`);
  el.style.setProperty('--glass-edge', `path(evenodd, "${squircleRing(width, height, radius, PILL_SMOOTHING, EDGE_TINT_INSET)}")`);
}

/** Watches the page for pills and glass. Returns how to stop. */
export function observeShapes(root: HTMLElement = document.body): () => void {
  if (typeof ResizeObserver === 'undefined' || typeof CSS === 'undefined' || !CSS.supports('border-shape', 'path("M0 0L1 0L1 1Z")')) return () => {};
  const sizes = new ResizeObserver((entries) => {
    for (const { target, borderBoxSize } of entries) {
      const box = borderBoxSize[0];
      if (box && target.isConnected) shapeElement(target as HTMLElement, box.inlineSize, box.blockSize);
    }
  });
  const each = (node: Node, act: (el: Element) => void) => {
    if (!(node instanceof Element)) return;
    if (node.matches(SELECTOR)) act(node);
    for (const el of node.querySelectorAll(SELECTOR)) act(el);
  };
  const tree = new MutationObserver((records) => {
    for (const { addedNodes, removedNodes } of records) {
      for (const n of removedNodes) if (!n.isConnected) each(n, (el) => sizes.unobserve(el));
      for (const n of addedNodes) if (n.isConnected) each(n, (el) => sizes.observe(el));
    }
  });
  each(root, (el) => sizes.observe(el));
  tree.observe(root, { childList: true, subtree: true });
  return () => (sizes.disconnect(), tree.disconnect());
}
