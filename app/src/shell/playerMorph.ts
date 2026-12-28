/*
 * The player bar becoming the player, and the player going back into the bar (the phone's PlayerMorph.kt). There is one
 * card, from the bar's rectangle to the window's, and two things drawn in it: the bar's own glass, stretched to it, and
 * over that the player, cut to the very same outline, whose colours come up through the glass until they are all there is.
 * The player rides the card's top edge, the bar's lines give way to it, and the cover flies from one to the other.
 */
import { FlexSpring } from '@/components/liquid/flexSpring';
import type { Box } from '@/components/liquid/liquidMorph';
import { prefersReducedMotion } from '@/lib/reduceMotion';

/** How much of the way the bar's lines last, its buttons, and until the player is opaque. */
const LINES_SPAN = 0.14;
const TRANSPORT_SPAN = 0.25;
const PLAYER_OPAQUE = 0.42;
/** Where the lyrics and the queue set off: a moment before the cover is in its place. */
const NEARLY = 0.94;
/** PlayerSheetMotion's springs, with no bounce: a stiffness as a response. */
const responseOf = (stiffness: number) => (2 * Math.PI) / Math.sqrt(stiffness);
const OPENING = responseOf(324);
const CLOSING = responseOf(520);

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number) => x * x * (3 - 2 * x);
const px = (v: number) => `${v.toFixed(2)}px`;
const boxOf = (el: Element): Box => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height };
};
export const mixBox = (a: Box, b: Box, t: number): Box => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), width: mix(a.width, b.width, t), height: mix(a.height, b.height, t) });

/** How much of the player there is over the glass, [t] of the way. */
export const playerShare = (t: number) => smooth(clamp(t / PLAYER_OPAQUE));

/** [card], in the pixels of a full window that is moved to its top edge and scaled about its middle. */
export function clipFor(card: Box, view: { width: number; height: number }, scale: number, radius: number): { top: number; clip: string } {
  const top = card.y - ((1 - scale) * view.height) / 2;
  const left = (card.x - view.width / 2) / scale + view.width / 2;
  const right = view.width - (left + card.width / scale);
  const bottom = view.height - card.height / scale;
  return { top, clip: `inset(0px ${px(right)} ${px(bottom)} ${px(left)} round ${px(radius / scale)})` };
}

const pillOf = () => document.querySelector<HTMLElement>('[data-player-pill]');

export class PlayerMorph {
  private readonly at = new FlexSpring(0);
  private to: 0 | 1 = 1;
  private raf = 0;
  private last = 0;
  private stage: HTMLElement | null = null;
  private glass: HTMLElement | null = null;
  private lines: HTMLElement | null = null;
  private cover: HTMLElement | null = null;
  private bar: Box = { x: 0, y: 0, width: 0, height: 0 };
  private barCover: { box: Box; radius: number } | null = null;
  private openCover: { box: Box; radius: number } | null = null;
  /** Where the open player stands: the window, or wherever it was let go of. */
  private open: Box = { x: 0, y: 0, width: 0, height: 0 };
  private openScale = 1;
  private openRadius = 0;
  private done: (() => void) | null = null;
  private near: (() => void) | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly art: () => HTMLElement | null,
  ) {}

  get moving() {
    return this.raf !== 0;
  }

  /** Out of the bar, or on up from wherever it is. [near]: all but there, for what is to come in as the cover lands. */
  toOpen(near: () => void): void {
    this.near = near;
    if (!this.stage) {
      this.at.snap(0);
      this.openScale = 1;
      this.openRadius = 0;
      if (!this.set()) return this.land(1);
    }
    this.start(1);
  }

  /** Back into the bar, from where the player stands now. */
  toBar(done: () => void): void {
    this.near = null;
    this.done = done;
    if (!this.stage) {
      this.at.snap(1);
      const now = getComputedStyle(this.root);
      const matrix = new DOMMatrixReadOnly(now.transform === 'none' ? undefined : now.transform);
      this.openScale = matrix.a || 1;
      this.openRadius = parseFloat(now.borderTopLeftRadius) || 0;
      const { innerWidth: w, innerHeight: h } = window;
      const s = this.openScale;
      const stands = { x: ((1 - s) * w) / 2 + matrix.e, y: ((1 - s) * h) / 2 + matrix.f, width: w * s, height: h * s };
      if (!this.set(stands)) {
        // No bar to go into: it is only gone, a frame on.
        requestAnimationFrame(() => this.done === done && this.land(0));
        return;
      }
    }
    this.start(0);
  }

  /** Gone from the page: nothing of it stays. */
  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.done = this.near = null;
    this.strip();
    this.showBar(true);
  }

  /** The two ends measured and what flies between them made. False where there is no bar to come from. */
  private set(from?: Box): boolean {
    const pill = pillOf();
    const { root } = this;
    if (!pill || prefersReducedMotion() || typeof root.animate !== 'function') return false;
    this.bar = boxOf(pill);
    if (this.bar.width < 1 || this.bar.height < 1) return false;
    this.open = from ?? { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };

    const shown = this.art();
    const small = pill.querySelector<HTMLElement>('[data-pill-artwork]');
    const large = shown ? boxOf(shown) : null;
    const little = small ? boxOf(small) : null;
    this.openCover = large && large.width > 1 && shown ? { box: large, radius: (parseFloat(getComputedStyle(shown).borderTopLeftRadius) || 0) * this.openScale } : null;
    this.barCover = little && little.width > 1 && small ? { box: little, radius: parseFloat(getComputedStyle(small).borderTopLeftRadius) || 0 } : null;

    const stage = document.createElement('div');
    stage.className = 'player-morph';
    stage.setAttribute('aria-hidden', 'true');
    stage.inert = true;
    this.glass = Object.assign(document.createElement('div'), { className: 'player-morph-glass glass-bar' });
    const back = pill.querySelector('.glass-back')?.cloneNode(true);
    if (back) this.glass.append(back);
    stage.append(this.glass);

    const content = pill.querySelector<HTMLElement>('[data-pill-content]');
    if (content) {
      const lines = content.cloneNode(true) as HTMLElement;
      const box = boxOf(content);
      lines.className += ' @container';
      Object.assign(lines.style, { position: 'absolute', left: px(box.x), top: '0', width: px(box.width), height: px(box.height), opacity: '1', transition: 'none' });
      for (const el of lines.querySelectorAll('[id]')) el.removeAttribute('id');
      if (this.openCover) lines.querySelector<HTMLElement>('[data-pill-artwork]')?.style.setProperty('visibility', 'hidden');
      this.lines = lines;
      stage.append(lines);
    }
    root.before(stage);
    this.stage = stage;

    if (this.openCover && this.barCover && shown && small) {
      const cover = Object.assign(document.createElement('div'), { className: 'player-morph-cover' });
      cover.setAttribute('aria-hidden', 'true');
      // The bar's own picture is there from the first frame; the large one comes over it.
      const large = [...shown.querySelectorAll('img')].filter((img) => !img.className.includes('blur-') && !img.className.includes('cover-out')).at(-1);
      for (const img of [small.matches('img') ? small : small.querySelector('img'), large]) {
        if (!(img instanceof HTMLImageElement) || !img.src) continue;
        const copy = Object.assign(new Image(), { referrerPolicy: 'no-referrer', src: img.currentSrc || img.src, alt: '' });
        cover.append(copy);
      }
      root.after(cover);
      this.cover = cover;
      shown.style.visibility = 'hidden';
    }
    root.style.transition = 'none';
    root.style.borderRadius = '';
    root.style.willChange = 'clip-path, transform, opacity';
    this.showBar(false);
    return true;
  }

  private start(to: 0 | 1): void {
    this.to = to;
    this.draw();
    if (this.raf) return;
    this.last = performance.now();
    const frame = (now: number) => {
      const seconds = clamp((now - this.last) / 1000, 0, 1 / 30);
      this.last = now;
      this.at.advance(seconds, this.to, this.to ? OPENING : CLOSING, 1);
      if (Math.abs(this.at.value - this.to) < 0.0006) {
        this.raf = 0;
        this.land(this.to);
        return;
      }
      this.draw();
      if (this.to && this.at.value > NEARLY) this.arrive();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private land(at: 0 | 1): void {
    this.at.snap(at);
    const { root, done } = this;
    this.done = null;
    if (at) this.arrive();
    if (at) this.strip();
    else {
      // The bar is itself again in the same frame the player goes.
      root.style.opacity = '0';
      this.showBar(true);
      this.strip(true);
    }
    done?.();
  }

  private arrive(): void {
    const { near } = this;
    this.near = null;
    near?.();
  }

  private strip(gone = false): void {
    this.stage?.remove();
    this.cover?.remove();
    this.stage = this.glass = this.lines = this.cover = null;
    const shown = this.art();
    if (shown) shown.style.visibility = '';
    const { style } = this.root;
    style.clipPath = style.transform = style.borderRadius = style.transition = '';
    style.willChange = 'auto';
    if (!gone) style.opacity = '';
  }

  private showBar(on: boolean): void {
    const surface = pillOf()?.querySelector<HTMLElement>('.glass-bar');
    if (surface) surface.style.visibility = on ? '' : 'hidden';
  }

  private draw(): void {
    const t = clamp(this.at.value);
    const { root, bar, open } = this;
    const card = mixBox(bar, open, t);
    // Round for most of the way: square only as it reaches the window.
    const radius = mix(bar.height / 2, this.openRadius, t ** 5);
    const scale = mix(1, this.openScale, t);
    const { top, clip } = clipFor(card, { width: window.innerWidth, height: window.innerHeight }, scale, radius);
    const share = playerShare(t);
    root.style.transform = `translate3d(0, ${px(top)}, 0) scale(${scale.toFixed(5)})`;
    root.style.clipPath = clip;
    root.style.opacity = share.toFixed(3);
    if (this.glass) {
      Object.assign(this.glass.style, { left: px(card.x), top: px(card.y), width: px(card.width), height: px(card.height), borderRadius: px(radius), display: share >= 1 ? 'none' : '' });
    }
    if (this.lines) {
      const { lines } = this;
      lines.style.transform = `translate3d(0, ${px(card.y)}, 0)`;
      const text = 1 - smooth(clamp(t / LINES_SPAN));
      const buttons = clamp(1 - t / TRANSPORT_SPAN);
      [...lines.children].forEach((part, i) => ((part as HTMLElement).style.opacity = (i === 1 ? text : buttons).toFixed(3)));
    }
    if (this.cover && this.barCover && this.openCover) {
      const box = mixBox(this.barCover.box, this.openCover.box, t);
      Object.assign(this.cover.style, { left: px(box.x), top: px(box.y), width: px(box.width), height: px(box.height), borderRadius: px(mix(this.barCover.radius, this.openCover.radius, t)), boxShadow: `0 8px 32px rgb(0 0 0 / ${(0.25 * t).toFixed(3)})` });
    }
  }
}
