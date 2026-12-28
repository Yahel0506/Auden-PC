/*
 * A menu or a dialog that is made of what was pressed: the drops of liquidMorph.ts on the page. While it moves, its glass
 * is one layer cut to the drops' outline and its contents ride inside it; at rest it is the popup's own glass again.
 */
import { dropOutline } from './dropOutline';
import { LiquidMorph, type Box, type MorphKind } from './liquidMorph';

/** What a popup grows out of. A point is where a right click landed. */
export interface MorphSource {
  el?: HTMLElement | null;
  point?: { x: number; y: number } | null;
  /** A shape that was there and is gone: a menu whose row opened a dialog. */
  box?: { box: Box; radius: number } | null;
}

const SVG = 'http://www.w3.org/2000/svg';
const boxOf = (el: Element): Box => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height };
};
const radiusOf = (el: Element) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;

/** There, and to be seen: what is scrolled away, folded or gone has nothing to go back to. */
export function isInSight(el: HTMLElement | null | undefined): el is HTMLElement {
  if (!el?.isConnected) return false;
  const { x, y, width, height } = el.getBoundingClientRect();
  if (width < 4 || height < 4 || x + width <= 0 || y + height <= 0 || x >= window.innerWidth || y >= window.innerHeight) return false;
  return typeof el.checkVisibility !== 'function' || el.checkVisibility();
}

function kindOf(el: HTMLElement): MorphKind {
  if (el.matches('.glass-round, .glass-bar, .glass-menu, .glass-alert')) return 'bubble';
  const { width, height } = el.getBoundingClientRect();
  return width > 72 && width > height * 1.6 ? 'card' : 'glyph';
}

export class PopupMorph {
  private readonly morph = new LiquidMorph();
  private readonly stage = document.createElement('div');
  private readonly glass = document.createElement('div');
  private readonly shadow = document.createElement('div');
  private readonly rim = document.createElementNS(SVG, 'path');
  private glyph: HTMLElement | null = null;
  private button: HTMLElement | null = null;
  private box: { box: Box; radius: number } | null = null;
  private kind: MorphKind = 'glyph';
  /** Its opacity as the page had it, while it is out of sight. */
  private hidden: string | null = null;
  private raf = 0;
  private last = 0;
  private anchor: 0 | 1 = 0;
  private cardBox: Box = { x: 0, y: 0, width: 0, height: 0 };
  private rises = false;
  private done: (() => void) | null = null;

  constructor(
    private card: HTMLElement,
    private scrim: HTMLElement | null,
    source: MorphSource | null,
    /** What it goes back into, when it came from a shape that is gone. */
    private readonly back: HTMLElement | null = null,
  ) {
    this.stage.className = `morph-stage ${[...card.classList].filter((name) => /^glass-(menu|alert|dark)$/.test(name)).join(' ')}`;
    this.stage.setAttribute('aria-hidden', 'true');
    this.shadow.className = 'morph-shadow';
    this.glass.className = 'glass-back';
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'morph-rim');
    svg.innerHTML = '<defs><linearGradient id="morph-rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.3" stop-color="#fff" stop-opacity="0.12"/><stop offset="0.7" stop-color="#fff" stop-opacity="0.12"/><stop offset="1" stop-color="#fff" stop-opacity="0.4"/></linearGradient></defs>';
    svg.append(this.rim);
    this.stage.append(this.shadow, this.glass, svg);
    this.stage.style.zIndex = getComputedStyle(card).zIndex;

    if (source?.box) {
      this.kind = 'card';
      this.box = source.box;
    } else if (source?.el && isInSight(source.el)) {
      this.button = source.el;
      this.kind = kindOf(source.el);
    } else if (source?.point) {
      this.kind = 'glyph';
      this.box = { box: { x: source.point.x - 8, y: source.point.y - 8, width: 16, height: 16 }, radius: 8 };
    } else {
      this.rises = true;
    }
  }

  /** What it goes back into. */
  get source(): HTMLElement | null {
    return this.button ?? this.back;
  }

  open(): void {
    this.place();
    if (this.rises) this.morph.rise(true);
    else {
      this.takeGlyph();
      this.morph.open();
    }
    this.start();
  }

  /** Its own rectangle and corners now: what another popup may grow out of. */
  outline(): { box: Box; radius: number } {
    return { box: boxOf(this.card), radius: radiusOf(this.card) };
  }

  /** Lets go of everything at once, with the button back in sight. */
  drop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.showButton();
    this.settle();
  }

  /** Back into its button, on [card], the picture that took the popup's place.  */
  close(card: HTMLElement, scrim: HTMLElement | null, done: () => void): void {
    const moving = this.raf !== 0;
    this.card = card;
    this.scrim = scrim;
    this.done = done;
    if (!this.button && this.back && isInSight(this.back)) {
      this.button = this.back;
      this.kind = kindOf(this.back);
      this.box = null;
      this.takeGlyph();
    }
    // What it was made of has gone, or it was never pressed: it leaves where it is.
    const to = isInSight(this.button);
    this.place();
    if (!moving && !this.rises) this.morph.settle();
    if (this.rises || (!to && !(this.box && this.kind === 'glyph'))) {
      this.rises = true;
      this.showButton();
      if (!moving) this.morph.settle();
      this.morph.rise(false);
    } else {
      if (this.hidden !== null) this.takeGlyph();
      this.morph.close(
        () => !this.button || isInSight(this.button),
        () => this.showButton(),
      );
    }
    this.start();
  }

  private place(): void {
    const { card, button } = this;
    // The popup is laid out where it is to be; only what is inside it moves meanwhile.
    this.cardBox = boxOf(card);
    const from = button && isInSight(button) ? boxOf(button) : (this.box?.box ?? this.cardBox);
    this.anchor = from.y + from.height / 2 > this.cardBox.y + this.cardBox.height / 2 ? 1 : 0;
    this.morph.place({
      panel: this.cardBox,
      corner: Math.min(radiusOf(card), this.cardBox.width / 2, this.cardBox.height / 2),
      button: from,
      buttonCorner: button ? Math.min(radiusOf(button) || 10, from.height / 2) : this.box?.radius,
      kind: this.kind,
      glassy: this.kind === 'card' && this.box !== null,
      anchor: this.anchor,
    });
  }

  /** The button's own look rides over the glass, and what stays under it is out of sight. */
  private takeGlyph(): void {
    const { button } = this;
    if (!button || this.glyph || !isInSight(button)) return;
    const look = getComputedStyle(button);
    const glyph = button.cloneNode(true) as HTMLElement;
    for (const el of [glyph, ...glyph.querySelectorAll('*')]) for (const name of ['id', 'role', 'aria-haspopup', 'aria-expanded', 'aria-label']) el.removeAttribute(name);
    const box = boxOf(button);
    glyph.classList.add('morph-glyph');
    if (this.kind !== 'card') glyph.classList.add('morph-bare');
    glyph.inert = true;
    Object.assign(glyph.style, {
      position: 'absolute',
      inset: 'auto',
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: '0',
      color: look.color,
      font: look.font,
    });
    glyph.style.transition = 'none';
    this.glyph = glyph;
    this.stage.append(glyph);
    if (this.hidden !== null) return;
    this.hidden = button.style.opacity;
    button.style.transition = 'none';
    button.style.opacity = '0';
  }

  private showButton(): void {
    if (this.hidden === null || !this.button) return;
    this.button.style.opacity = this.hidden;
    this.button.style.transition = '';
    this.hidden = null;
  }

  private start(): void {
    const { card, stage } = this;
    if (stage.parentNode !== card.parentNode || stage.nextSibling !== card) card.before(stage);
    card.dataset.morphing = '';
    this.draw();
    if (this.raf) return;
    this.last = performance.now();
    const frame = (now: number) => {
      const seconds = (now - this.last) / 1000;
      this.last = now;
      if (!this.card.isConnected) {
        this.raf = 0;
        this.showButton();
        this.settle();
        this.finish();
        return;
      }
      this.place();
      const going = this.morph.advance(seconds);
      this.draw();
      if (going) {
        this.raf = requestAnimationFrame(frame);
        return;
      }
      this.raf = 0;
      if (this.morph.isOpening) {
        this.settle();
        this.reveal();
      } else {
        this.showButton();
        this.settle();
      }
      this.finish();
    };
    this.raf = requestAnimationFrame(frame);
  }

  private finish(): void {
    const { done } = this;
    this.done = null;
    done?.();
  }

  /** Open, and not over its button: that one is back in its place meanwhile. */
  private reveal(): void {
    const { button, cardBox } = this;
    if (!button || this.hidden === null) return;
    const from = boxOf(button);
    const x = from.x + from.width / 2;
    const y = from.y + from.height / 2;
    if (x > cardBox.x && x < cardBox.x + cardBox.width && y > cardBox.y && y < cardBox.y + cardBox.height) return;
    this.showButton();
    button.animate([{ opacity: 0 }, {}], { duration: 180, easing: 'ease-out' });
  }

  /** The popup as the page has it, with nothing of the motion left on it. */
  private settle(): void {
    const { card, scrim } = this;
    this.stage.remove();
    this.glyph?.remove();
    this.glyph = null;
    delete card.dataset.morphing;
    if (scrim) scrim.style.opacity = '';
    for (const layer of card.children) {
      if (layer.classList.contains('glass-back')) continue;
      const { style } = layer as HTMLElement;
      style.transform = style.transformOrigin = style.clipPath = style.opacity = '';
    }
  }

  private draw(): void {
    const { morph, card, cardBox, glass, shadow } = this;
    const drops = morph.drops();
    const path = dropOutline(drops);
    const presence = morph.presence();
    const share = morph.share();
    glass.style.clipPath = `path("${path}")`;
    this.rim.setAttribute('d', path);
    // Not on the stage: opacity there would hide the page from the glass inside it.
    const solid = presence.toFixed(3);
    glass.style.opacity = solid;
    this.rim.style.opacity = solid;
    shadow.style.opacity = solid;
    const { panel } = drops;
    Object.assign(shadow.style, { left: `${panel.x}px`, top: `${panel.y}px`, width: `${panel.width}px`, height: `${panel.height}px`, borderRadius: `${drops.panelRadius}px` });
    if (this.scrim) this.scrim.style.opacity = share.toFixed(3);

    const inside = morph.contents();
    const { scale } = inside;
    for (const layer of card.children) {
      if (layer.classList.contains('glass-back')) continue;
      const el = layer as HTMLElement;
      const originX = inside.fromCorner ? -el.offsetLeft : cardBox.width / 2 - el.offsetLeft;
      const originY = inside.fromCorner ? -el.offsetTop : cardBox.height / 2 - el.offsetTop;
      el.style.transformOrigin = `${originX}px ${originY}px`;
      el.style.transform = `translate(${inside.x.toFixed(2)}px, ${inside.y.toFixed(2)}px) scale(${scale.toFixed(5)})`;
      el.style.opacity = share.toFixed(3);
      // The drop, in this layer's own measure.
      const left = originX + (panel.x - cardBox.x - originX - el.offsetLeft - inside.x) / scale;
      const top = originY + (panel.y - cardBox.y - originY - el.offsetTop - inside.y) / scale;
      const right = el.offsetWidth - left - panel.width / scale;
      const bottom = el.offsetHeight - top - panel.height / scale;
      el.style.clipPath = `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px round ${(drops.panelRadius / scale).toFixed(1)}px)`;
    }

    if (this.glyph) {
      const look = morph.glyphs();
      this.glyph.style.transform = `translate(${look.x.toFixed(2)}px, ${look.y.toFixed(2)}px) scale(${look.scale.toFixed(4)})`;
      this.glyph.style.opacity = this.hidden === null ? '0' : look.alpha.toFixed(3);
      if (this.kind === 'card') {
        const { button } = this;
        if (button) this.glyph.style.transformOrigin = '0 0';
      }
    }
  }
}
