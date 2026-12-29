/*
 * The sidebar selector as a DOM controller: one drop that travels between rows on the springs of dropMotion.ts, written
 * straight to element styles on requestAnimationFrame (no React render per frame; the loop stops when settled).
 *
 * Layers, bottom to top (the bar's glass is a sibling layer under all of them, so nothing here has a backdrop root above
 * the lens but the page itself):
 *   fill   (under the rows)  the selection's dark well: the row's rounded rectangle at rest, fading as the material comes on;
 *   rows                      the real list;
 *   group  (over the rows)    ghost: a copy of the list, every glyph in the accent and every cover in its own colours,
 *                             clipped to the drop's shape; boost:
 *                             the bar's film laid once more; lens: backdrop-filter with the drop's own lens; shadow, rim.
 * Every layer is drawn at the drop's live size and cut to one outline, which goes from the row's rounded rectangle (at
 * rest) to the lifted pill and back, so what lands is exactly the selection that stays. Only the lens is scaled: its map
 * is made once, for the lifted size.
 */
import { acquireLensFilter, type LensFilterHandle } from '@/auden/appearance/glass/lensFilter';
import { CORNER_SMOOTHING, PILL_SMOOTHING, squirclePath, squircleRing } from '@/auden/appearance/shape/squircle';
import { RIM_WIDTH_PX } from '@/auden/appearance/glass/material';
import { prefersReducedMotion, reducedMotionMedia } from '@/lib/reduceMotion';
import { DropMotion, rimOf } from './dropMotion';

/** The phone's drop: LENS_HEIGHT 22 dp, LENS_AMOUNT 12 dp, chromaticStrength 0.4, BAR_GLASS_BOOST 0.4 (1 dp = 1 px). */
export const LENS_HEIGHT = 22;
export const LENS_AMOUNT = 12;
export const CHROMATIC_STRENGTH = 0.4;
export const BAR_GLASS_BOOST = 0.4;
/**
 * The lifted drop's size over its row: the phone's pill stands taller than the bar by padding plus 7 dp but hardly wider
 * (about +29 dp by +6 dp measured on its video), so it overhangs its lane along the axis and stays inside it across.
 */
export const LIFT_ALONG = 18;
export const LIFT_ACROSS = 10;
/** How far the layers reach above and below the list so the lifted drop is not cut at the first and last row. */
export const REGION_BLEED = 8;

/** The rows' own corner (Sidebar.tsx, `item`): the selection at rest is that rounded rectangle. */
export const ROW_RADIUS = 11;

const NS = 'http://www.w3.org/2000/svg';

export interface DropElements {
  /** Under the rows, same box as the list. */
  fillRegion: HTMLElement;
  /** Over the rows, same box as the list. */
  lensRegion: HTMLElement;
  /** The scrolling list. */
  scroll: HTMLElement;
}

interface Target {
  el: HTMLElement;
  /** Content-space top of the row, left and size in px, and the row pitch. */
  top: number;
  left: number;
  width: number;
  height: number;
  pitch: number;
}

interface TapNode { el: Element; attr: string; base: number }

const px = (n: number) => `${Math.round(n * 100) / 100}px`;

export class DropController {
  private motion = new DropMotion(0);
  private fill = document.createElement('div');
  private group = document.createElement('div');
  private ghostWrap = document.createElement('div');
  private boost = document.createElement('div');
  private ghost = document.createElement('div');
  private glyphs = document.createElement('div');
  private pictures = document.createElement('div');
  private lens = document.createElement('div');
  private shadow = document.createElement('div');
  private rim = document.createElement('div');
  private tint: SVGSVGElement;
  private flood: SVGElement;

  private target: Target | null = null;
  private shown = false;
  private raf = 0;
  private last = -1;
  private syncRaf = 0;
  private ghostDirty = true;
  private lensHandle: LensFilterHandle | null = null;
  private lensKey = '';
  private lensTimer: ReturnType<typeof setTimeout> | undefined;
  private taps: TapNode[] = [];
  private amountScale = 1;
  private reduce = false;
  private disposed = false;
  private mo: MutationObserver;
  private ro: ResizeObserver;
  private mq = reducedMotionMedia;
  private onScroll = () => this.render();
  private rowPos(row: Element): number | null {
    const { scroll } = this.els;
    const r = row.getBoundingClientRect();
    const s = scroll.getBoundingClientRect();
    const t = this.target;
    return t ? ((r.top - s.top) / this.drawnScale(s) + scroll.scrollTop) / t.pitch : null;
  }
  private pressed: Element | null = null;
  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || !this.target || this.reduce) return;
    const row = (e.target as Element | null)?.closest('a');
    if (!row || !this.els.scroll.contains(row)) return;
    const pos = this.rowPos(row);
    if (pos === null) return;
    this.pressed = row;
    this.prepareGhost();
    this.motion.stepPx = this.target.pitch;
    this.motion.touchDown(pos);
    this.setShown(true);
    this.kick();
    this.render();
  };
  private onUp = (e: Event) => {
    if (!this.pressed) return;
    const row = this.pressed;
    this.pressed = null;
    const inside = e.type === 'pointerup' && (e.target as Element | null)?.closest('a') === row;
    if (inside) this.motion.touchUp();
    else if (this.target) this.motion.cancelTouch(this.target.top / this.target.pitch);
    this.kick();
  };
  private onMq = () => { this.reduce = prefersReducedMotion(); this.motion.reduceMotion = this.reduce; };

  constructor(private els: DropElements) {
    const { fillRegion, lensRegion, scroll } = els;
    this.fill.className = 'sidebar-drop-fill';
    fillRegion.append(this.fill);

    this.group.className = 'sidebar-drop';
    this.ghostWrap.className = 'sidebar-drop-ghostwrap';
    this.boost.className = 'sidebar-drop-boost';
    this.ghost.className = 'sidebar-drop-ghost';
    this.ghost.setAttribute('aria-hidden', 'true');
    this.ghost.setAttribute('inert', '');
    this.lens.className = 'sidebar-drop-lens';
    this.shadow.className = 'sidebar-drop-shadow';
    this.rim.className = 'sidebar-drop-rim glass-rim';
    this.ghostWrap.append(this.boost, this.ghost);
    this.group.append(this.shadow, this.ghostWrap, this.lens, this.rim);
    lensRegion.append(this.group);

    // Every glyph of the ghost takes the accent: the phone tints the row's layer with SrcIn. The covers are pictures, not
    // glyphs: they are in a copy of their own over the tinted one, which leaves their places empty (global.css).
    this.tint = document.createElementNS(NS, 'svg') as SVGSVGElement;
    this.tint.setAttribute('width', '0');
    this.tint.setAttribute('height', '0');
    this.tint.setAttribute('aria-hidden', 'true');
    this.tint.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
    this.tint.innerHTML = '<filter id="sidebar-accent-tint" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%"><feFlood result="f"/><feComposite in="f" in2="SourceAlpha" operator="in"/></filter>';
    this.flood = this.tint.querySelector('feFlood') as SVGElement;
    // The selected row's glyph colour: the accent token, which is the artist's colour on artist pages.
    this.flood.style.setProperty('flood-color', 'var(--artist-icon, var(--keyColor))');
    lensRegion.append(this.tint);
    this.glyphs.style.filter = 'url(#sidebar-accent-tint)';
    this.glyphs.dataset.ghost = 'glyphs';
    this.pictures.dataset.ghost = 'covers';
    this.ghost.append(this.glyphs, this.pictures);

    this.reduce = prefersReducedMotion();
    this.motion.reduceMotion = this.reduce;
    this.mq.addEventListener('change', this.onMq);

    scroll.addEventListener('scroll', this.onScroll, { passive: true });
    scroll.addEventListener('pointerdown', this.onDown, true);
    window.addEventListener('pointerup', this.onUp, true);
    window.addEventListener('pointercancel', this.onUp, true);
    this.mo = new MutationObserver(() => { this.ghostDirty = true; this.scheduleSync(); });
    this.mo.observe(scroll, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-current'] });
    this.ro = new ResizeObserver(() => this.scheduleSync());
    this.ro.observe(scroll);
    if (scroll.firstElementChild) this.ro.observe(scroll.firstElementChild);
    this.hideGroup();
    this.sync();
  }

  /** Where the page's glass opacity slider puts the lens amount (the phone's glassRefractionScale). */
  setAmountScale(scale: number): void {
    if (scale === this.amountScale) return;
    this.amountScale = scale;
    this.lensKey = '';
    this.sync();
  }

  scheduleSync(): void {
    if (this.syncRaf || this.disposed) return;
    this.syncRaf = requestAnimationFrame(() => { this.syncRaf = 0; this.sync(); });
  }

  /** The list may be measured while it is drawn smaller (the page steps back under a dialog): the drop is drawn in it, so its sizes are the list's own. */
  private drawnScale(drawn: DOMRect): number {
    const own = this.els.scroll.offsetWidth;
    return own > 0 && drawn.width > 0 ? drawn.width / own : 1;
  }

  private measure(): Target | null {
    const { scroll } = this.els;
    const row = scroll.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!row) return null;
    const s = scroll.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.height === 0) return null;
    const mb = parseFloat(getComputedStyle(row).marginBottom) || 0;
    const k = this.drawnScale(s);
    const height = r.height / k;
    return { el: row, top: (r.top - s.top) / k + scroll.scrollTop, left: (r.left - s.left) / k, width: r.width / k, height, pitch: height + mb };
  }

  /** Reads where the active row is and sends the drop there: a shift when the rows moved, a travel when the page changed. */
  sync(): void {
    if (this.disposed) return;
    const t = this.measure();
    const prev = this.target;
    this.target = t;
    if (!t) {
      this.setShown(false);
      return;
    }
    this.motion.stepPx = t.pitch;
    this.queueLens(t);
    const pos = t.top / t.pitch;
    if (!prev || !this.shown) {
      this.motion.snapTo(pos);
      this.setShown(true);
    } else if (prev.el !== t.el) {
      this.prepareGhost();
      this.motion.animateTo(pos);
    } else if (Math.abs(t.top - prev.top) > 0.01 || prev.pitch !== t.pitch) {
      // The rows moved under a still drop (a list expanded, a section appeared, the window changed): it goes with them.
      if (this.motion.isFlat) this.motion.snapTo(pos);
      else this.motion.shift(pos - (prev.top / prev.pitch));
    }
    this.kick();
    this.render();
  }

  private setShown(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    this.fill.style.opacity = on ? '1' : '0';
  }

  private prepareGhost(): void {
    if (this.target) this.layoutLens(this.target);
    if (!this.ghostDirty && this.glyphs.firstChild) return;
    this.ghostDirty = false;
    const { scroll } = this.els;
    for (const layer of [this.glyphs, this.pictures]) {
      layer.replaceChildren();
      for (const child of Array.from(scroll.children)) {
        const copy = child.cloneNode(true) as HTMLElement;
        copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
        copy.removeAttribute('id');
        copy.querySelectorAll('a,button').forEach((n) => n.setAttribute('tabindex', '-1'));
        // Already loaded in the list: a copy that waited to be near the window would come in late, or not at all.
        copy.querySelectorAll('img').forEach((n) => { n.loading = 'eager'; n.decoding = 'sync'; });
        layer.append(copy);
      }
      layer.className = 'px-3 py-1';
      layer.style.width = px(scroll.clientWidth);
    }
  }

  /** The lens is not seen at rest: while the bar is narrowing or widening it waits for the width it ends at, unless the drop has to lift now. */
  private queueLens(t: Target): void {
    clearTimeout(this.lensTimer);
    if (!this.lensKey || !this.motion.isFlat) this.layoutLens(t);
    else this.lensTimer = setTimeout(() => this.target && this.layoutLens(this.target), 120);
  }

  /** One lens per drop size: the lifted size, where the lens is exactly the phone's; the rest is the transform's. */
  private layoutLens(t: Target): void {
    clearTimeout(this.lensTimer);
    const lw = Math.round(t.width + LIFT_ACROSS);
    const lh = Math.round(t.height + LIFT_ALONG);
    this.lens.style.width = px(lw);
    this.lens.style.height = px(lh);
    const radius = lh / 2;
    const key = `${lw}x${lh}|${this.amountScale}`;
    if (key === this.lensKey) return;
    this.lensKey = key;
    const old = this.lensHandle;
    this.lensHandle = acquireLensFilter({
      width: lw,
      height: lh,
      radius,
      refractionHeight: LENS_HEIGHT,
      refractionAmount: LENS_AMOUNT * this.amountScale,
      chromaticStrength: CHROMATIC_STRENGTH,
    });
    old?.release();
    this.taps = [];
    const filter = this.lensHandle ? document.getElementById(this.lensHandle.id) : null;
    if (filter) {
      filter.querySelectorAll('feDisplacementMap').forEach((n) => this.taps.push({ el: n, attr: 'scale', base: Number(n.getAttribute('scale')) }));
      filter.querySelectorAll('feOffset').forEach((n) => {
        this.taps.push({ el: n, attr: 'dx', base: Number(n.getAttribute('dx')) });
        this.taps.push({ el: n, attr: 'dy', base: Number(n.getAttribute('dy')) });
      });
    }
    this.lens.style.backdropFilter = this.lensHandle ? this.lensHandle.ref : '';
    (this.lens.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter = this.lensHandle ? this.lensHandle.ref : '';
  }

  private hideGroup(): void {
    this.showGroup('hidden');
  }

  /** The covers' copy is shown piece by piece inside what is hidden (global.css), so they are told as well. */
  private showGroup(as: 'visible' | 'hidden'): void {
    this.group.style.visibility = as;
    this.group.style.setProperty('--drop-seen', as);
  }

  private kick(): void {
    if (this.raf || this.motion.isFlat) return;
    this.last = -1;
    this.raf = requestAnimationFrame(this.loop);
  }

  private loop = (ms: number): void => {
    this.raf = 0;
    if (this.disposed) return;
    const now = ms / 1000;
    const dt = this.last < 0 ? 0 : Math.min(now - this.last, 0.1);
    this.last = now;
    const moving = this.motion.tick(dt, now);
    this.render();
    if (moving && !document.hidden) this.raf = requestAnimationFrame(this.loop);
    else if (moving) this.last = -1;
  };

  /** Writes the current frame. */
  render(): void {
    const t = this.target;
    if (!t) return;
    const m = this.motion;
    const lw = t.width + LIFT_ACROSS;
    const lh = t.height + LIFT_ALONG;
    const live = m.liveSize({ w: t.width, h: t.height }, { w: lw, h: lh });
    const sx = live.w / lw;
    const sy = live.h / lh;
    // Centre of the drop in the regions' coordinates: its row's centre, as the springs have it, less the scroll.
    const cx = t.left + t.width / 2;
    const cy = m.shown * t.pitch - this.els.scroll.scrollTop + REGION_BLEED + t.height / 2;
    const x = cx - live.w / 2;
    const y = cy - live.h / 2;
    const at = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
    // One outline for every layer: the row's rounded rectangle at rest, the lifted pill once the glass is on.
    const radius = ROW_RADIUS + (live.h / 2 - ROW_RADIUS) * m.material;
    const smoothing = CORNER_SMOOTHING + (PILL_SMOOTHING - CORNER_SMOOTHING) * m.material;
    const outline = `path("${squirclePath(live.w, live.h, radius, smoothing)}")`;
    this.fill.style.width = px(live.w);
    this.fill.style.height = px(live.h);
    this.fill.style.transform = at;
    this.fill.style.clipPath = outline;
    this.fill.style.opacity = this.shown ? String(1 - m.material) : '0';
    if (m.isFlat) {
      this.hideGroup();
      return;
    }
    this.showGroup('visible');
    this.group.style.width = px(live.w);
    this.group.style.height = px(live.h);
    this.group.style.transform = at;
    this.ghostWrap.style.clipPath = outline;
    this.shadow.style.setProperty('border-shape', outline);
    this.rim.style.setProperty('--glass-r', px(radius));
    this.rim.style.setProperty('--glass-line', `path(evenodd, "${squircleRing(live.w, live.h, radius, smoothing, RIM_WIDTH_PX)}")`);
    this.lens.style.transform = `scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
    this.lens.style.clipPath = `path("${squirclePath(live.w, live.h, radius, smoothing, 0, 1 / sx, 1 / sy)}")`;
    // The copy of the list stays where the real list is: it takes back what the group moved. Both are in content space,
    // so the scroll cancels out.
    this.ghost.style.transform = `translate(${(live.w / 2 - cx).toFixed(2)}px,${(live.h / 2 - (m.shown * t.pitch + t.height / 2)).toFixed(2)}px)`;
    this.ghost.style.opacity = '1';
    this.boost.style.opacity = String(BAR_GLASS_BOOST * m.glassPresence);
    const edge = m.material * rimOf(m.glassPresence);
    this.shadow.style.opacity = String(edge);
    this.rim.style.setProperty('--rim-alpha', String(edge));
    this.lens.style.opacity = this.lensHandle && m.material > 0.001 ? '1' : '0';
    for (const tap of this.taps) tap.el.setAttribute(tap.attr, String(tap.base * m.material));
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.lensTimer);
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.syncRaf);
    this.mo.disconnect();
    this.ro.disconnect();
    this.els.scroll.removeEventListener('scroll', this.onScroll);
    this.els.scroll.removeEventListener('pointerdown', this.onDown, true);
    window.removeEventListener('pointerup', this.onUp, true);
    window.removeEventListener('pointercancel', this.onUp, true);
    this.mq.removeEventListener('change', this.onMq);
    this.lensHandle?.release();
    this.fill.remove();
    this.group.remove();
    this.tint.remove();
  }
}
