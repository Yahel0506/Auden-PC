/*
 * A panel growing out of what was pressed, and going back into it: the phone's GlassMorph.kt (after UiUi, MIT License,
 * Copyright (c) 2026 ktiays), number by number.
 *
 * Two drops of glass. The panel's starts as a circle in the middle of the button and is thrown towards its place, a pill
 * until it is nearly there; the button's own shrinks after it and is swallowed. For the first moments the two run
 * together where they are close. What has a shape of its own and no glass (a row, a field) is one drop from the start.
 */
import { FlexSpring } from './flexSpring';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What it grows from: a bubble of glass, a bare glyph, or a shape with no glass (a row, a card, a field). */
export type MorphKind = 'bubble' | 'glyph' | 'card';

interface Pull {
  damping: number;
  response: number;
}
interface Form {
  cx: number;
  cy: number;
  width: number;
  height: number;
  scale: number;
  radius: number;
}

const pull = (damping: number, response: number): Pull => ({ damping, response });
const SPEED = 0.7;
const SWALLOWED = 0.25;
const SMALL = 0.88;
const PANEL_KICK = -80;
const BUTTON_KICK = 40;
const LONGEST_FRAME = 1 / 40;
/** How far apart the drops still run together. */
const FUSION = 32;
const OUTGROWN = 0.9;
const CARD_GLASS = 0.35;
const CARD_GONE = 0.6;
const EJECT = pull(0.75, 0.5);
const KICK = pull(1, 0.2);
const FUSE = pull(1, 0.1);
const PART = pull(1, 0.6);
const FADE = pull(1, 0.25);
const GONE = pull(1, 0.16);
const HAND = pull(1, 0.18);
const RISE = pull(0.82, 0.25);
const ABSORB = pull(0.8, 0.7);
const REJOIN = pull(1, 0.6);

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const cx = (b: Box) => b.x + b.width / 2;
const cy = (b: Box) => b.y + b.height / 2;

class Channel {
  readonly spring: FlexSpring;
  private response = 0.35;
  private damping = 1;
  constructor(public target: number) {
    this.spring = new FlexSpring(target);
  }
  get value() {
    return this.spring.value;
  }
  aim(to: number, how: Pull) {
    this.target = to;
    this.response = how.response * SPEED;
    this.damping = how.damping;
  }
  snap(to: number) {
    this.target = to;
    this.spring.snap(to);
  }
  advance(seconds: number) {
    this.spring.advance(seconds, this.target, this.response, this.damping);
  }
  rests(within: number) {
    return this.spring.restsAt(this.target, within);
  }
  get near() {
    return Math.abs(this.value - this.target) < 1 && Math.abs(this.spring.velocity) < 60;
  }
}

class Drop {
  readonly x = new Channel(0);
  readonly y = new Channel(0);
  readonly width = new Channel(0);
  readonly height = new Channel(0);
  readonly scale = new Channel(1);
  readonly radius = new Channel(0);
  readonly kick = new Channel(0);
  private readonly lengths = [this.x, this.y, this.width, this.height, this.radius, this.kick];

  private each(form: Form, write: (channel: Channel, to: number) => void) {
    write(this.x, form.cx);
    write(this.y, form.cy);
    write(this.width, form.width);
    write(this.height, form.height);
    write(this.scale, form.scale);
    write(this.radius, form.radius);
  }
  aim(form: Form, how: Pull) {
    this.each(form, (channel, to) => channel.aim(to, how));
  }
  snap(form: Form) {
    this.each(form, (channel, to) => channel.snap(to));
  }
  /** Where it was going, moved: on the springs it is already on. */
  redirect(form: Form) {
    this.each(form, (channel, to) => (channel.target = to));
  }
  advance(seconds: number) {
    for (const channel of this.lengths) channel.advance(seconds);
    this.scale.advance(seconds);
  }
  get landed() {
    return this.x.near && this.y.near && this.scale.rests(0.03) && this.kick.near;
  }
  get rests() {
    return this.lengths.every((channel) => channel.rests(0.1)) && this.scale.rests(0.0004);
  }
  get rect(): Box {
    const width = Math.max(0, this.width.value * this.scale.value);
    const height = Math.max(0, this.height.value * this.scale.value);
    return { x: this.x.value - width / 2, y: this.y.value + this.scale.value * this.kick.value - height / 2, width, height };
  }
  get corner() {
    return Math.max(0, clamp(this.radius.value, 0, Math.max(0, Math.min(this.width.value, this.height.value) / 2)) * this.scale.value);
  }
}

type PanelForm = 'button' | 'pill' | 'panel' | 'small';
type ButtonForm = 'button' | 'swallowed' | 'gone';

export interface MorphPlace {
  panel: Box;
  /** The panel's corners. */
  corner: number;
  button: Box;
  /** The corners of what is held, when it is a card. */
  buttonCorner?: number;
  kind: MorphKind;
  /** A card that is of glass already: a menu that turns into a dialog. */
  glassy?: boolean;
  /** Which end of the panel the button is at: 0 its top, 1 its foot. */
  anchor: number;
}

export class LiquidMorph {
  private place_: MorphPlace | null = null;
  private readonly panelDrop = new Drop();
  private readonly buttonDrop = new Drop();
  private panelForm: PanelForm = 'button';
  private buttonForm: ButtonForm = 'button';
  private readonly shown = new Channel(0);
  private readonly fusion = new Channel(0);
  private readonly faded = new Channel(1);
  private readonly handing = new Channel(0);
  private isHanding = false;
  private visible = false;
  private opening = false;
  private moving = false;
  private time = 0;
  private steps: Array<readonly [at: number, step: () => void]> = [];
  private isThere: () => boolean = () => true;
  private onLanded: () => void = () => {};

  /** Where the panel is to end up and what it comes from. Moving either carries what is under way along with it. */
  place(next: MorphPlace): void {
    const before = this.place_;
    if (before && JSON.stringify(before) === JSON.stringify(next)) return;
    this.place_ = next;
    if (this.moving) {
      this.panelDrop.redirect(this.panelAt(this.panelForm));
      this.buttonDrop.redirect(this.buttonAt(this.buttonForm));
    } else {
      this.panelDrop.snap(this.panelAt(this.panelForm));
      this.buttonDrop.snap(this.buttonAt(this.buttonForm));
    }
  }

  private panelAt(form: PanelForm): Form {
    const { panel, button, corner, kind, buttonCorner = 10 } = this.place_!;
    const whole = { cx: cx(panel), cy: cy(panel), width: panel.width, height: panel.height };
    if (form === 'button') {
      if (kind === 'card') return { cx: cx(button), cy: cy(button), width: button.width, height: button.height, scale: 1, radius: buttonCorner };
      // A circle half as tall as the button, in its middle: as wide as the panel, scaled down to that.
      const scale = (button.height * 0.5) / Math.max(1, panel.width, panel.height);
      return { cx: cx(button), cy: cy(button), width: panel.width, height: panel.width, scale, radius: panel.width / 2 };
    }
    if (form === 'pill' && kind !== 'card') return { ...whole, scale: 1, radius: panel.width };
    return { ...whole, scale: form === 'small' ? SMALL : 1, radius: corner };
  }

  private buttonAt(form: ButtonForm): Form {
    const { panel, button, kind } = this.place_!;
    if (kind === 'card') {
      const at = form === 'swallowed' ? panel : button;
      return { cx: cx(at), cy: cy(at), width: 0, height: 0, scale: 1, radius: 0 };
    }
    const width = kind === 'bubble' ? button.width : button.width / 2;
    const height = kind === 'bubble' ? button.height : button.height / 2;
    const side = Math.min(width, height);
    if (form === 'button') return { cx: cx(button), cy: cy(button), width, height, scale: 1, radius: side / 2 };
    if (form === 'gone') return { cx: cx(button), cy: cy(button), width, height, scale: 0, radius: side / 2 };
    const inset = (side * SWALLOWED) / 2;
    const within = (value: number, from: number, until: number) => (until - from <= 2 * inset ? (from + until) / 2 : clamp(value, from + inset, until - inset));
    return {
      cx: within(cx(button) + (cx(panel) - cx(button)) * SWALLOWED, panel.x, panel.x + panel.width),
      cy: within(cy(button) + (cy(panel) - cy(button)) * SWALLOWED, panel.y, panel.y + panel.height),
      width: side,
      height: side,
      scale: SWALLOWED,
      radius: side / 2,
    };
  }

  private aim(panel: PanelForm, button: ButtonForm, how: Pull) {
    this.panelForm = panel;
    this.buttonForm = button;
    this.panelDrop.aim(this.panelAt(panel), how);
    this.buttonDrop.aim(this.buttonAt(button), how);
  }

  /** The nudge along the way: more for a taller panel, and away from the end the button is at. */
  private kick(base: number) {
    const { kind, panel, anchor } = this.place_!;
    return kind === 'card' ? 0 : (2 * anchor - 1) * base * clamp((panel.height - 60) / 140, 0.5, 1);
  }

  open(): void {
    if (!this.visible) {
      this.panelForm = 'button';
      this.buttonForm = 'button';
      this.panelDrop.snap(this.panelAt('button'));
      this.buttonDrop.snap(this.buttonAt('button'));
    }
    this.visible = true;
    this.opening = true;
    this.faded.aim(1, FADE);
    this.begin();
    this.aim('pill', 'swallowed', EJECT);
    this.shown.aim(1, EJECT);
    this.panelDrop.kick.aim(this.kick(PANEL_KICK), KICK);
    this.buttonDrop.kick.aim(0, EJECT);
    this.after(0.1 * SPEED, () => {
      this.aim('panel', 'swallowed', EJECT);
      this.panelDrop.kick.aim(0, EJECT);
    });
    this.after(0.3 * SPEED, () => this.fusion.aim(0, PART));
  }

  /** Back into the button, which is to be seen again from [onLanded]. Where it no longer [isThere] it only goes. */
  close(isThere: () => boolean = () => true, onLanded: () => void = () => {}): void {
    this.isThere = isThere;
    this.onLanded = onLanded;
    this.visible = true;
    this.opening = false;
    this.begin();
    this.aim('button', this.place_!.kind === 'bubble' ? 'button' : 'gone', ABSORB);
    this.shown.aim(0, ABSORB);
    this.panelDrop.kick.aim(this.kick(PANEL_KICK), KICK);
    this.buttonDrop.kick.aim(this.kick(BUTTON_KICK), ABSORB);
    this.after(0.1 * SPEED, () => {
      this.panelDrop.kick.aim(0, ABSORB);
      this.fusion.aim(0, REJOIN);
    });
    this.after(0.15 * SPEED, () => this.buttonDrop.kick.aim(0, ABSORB));
  }

  /** For a panel nothing was pressed for: it fades, and grows the last of the way where it is. */
  rise(open: boolean): void {
    const fresh = !this.visible;
    if (fresh) this.faded.snap(open ? 0 : 1);
    this.visible = true;
    this.opening = open;
    this.moving = true;
    this.steps = [];
    this.time = 0;
    this.panelForm = open ? 'panel' : 'small';
    this.buttonForm = 'swallowed';
    if (fresh) this.panelDrop.snap(this.panelAt(open ? 'small' : 'panel'));
    this.panelDrop.aim(this.panelAt(this.panelForm), RISE);
    this.buttonDrop.snap(this.buttonAt('swallowed'));
    this.panelDrop.kick.snap(0);
    this.buttonDrop.kick.snap(0);
    this.fusion.snap(0);
    if (fresh) this.shown.snap(open ? 0 : 1);
    this.shown.aim(open ? 1 : 0, FADE);
    this.faded.aim(open ? 1 : 0, FADE);
  }

  /** Already open and at rest, as a panel that never moved. */
  settle(): void {
    this.visible = true;
    this.opening = true;
    this.moving = false;
    this.steps = [];
    this.panelForm = 'panel';
    this.buttonForm = 'swallowed';
    this.panelDrop.snap(this.panelAt('panel'));
    this.buttonDrop.snap(this.buttonAt('swallowed'));
    this.panelDrop.kick.snap(0);
    this.buttonDrop.kick.snap(0);
    this.fusion.snap(0);
    this.shown.snap(1);
    this.faded.snap(1);
  }

  private begin() {
    this.time = 0;
    this.isHanding = false;
    this.handing.snap(0);
    this.steps = [];
    this.fusion.aim(this.place_!.kind === 'card' ? 0 : FUSION, FUSE);
    this.moving = true;
  }

  private after(seconds: number, step: () => void) {
    this.steps.push([seconds, step]);
  }

  /** [elapsed] seconds on; false once it is at rest. */
  advance(elapsed: number): boolean {
    // A frame that came late is a frame drawn late, not a stretch of the way missed.
    const seconds = clamp(elapsed, 0, LONGEST_FRAME);
    this.panelDrop.advance(seconds);
    this.buttonDrop.advance(seconds);
    this.shown.advance(seconds);
    this.fusion.advance(seconds);
    if (!this.opening && this.faded.target !== 0 && !this.isThere()) this.faded.aim(0, GONE);
    this.faded.advance(seconds);
    this.handing.advance(seconds);
    this.time += seconds;
    while (this.steps.length && this.steps[0]![0] <= this.time) this.steps.shift()![1]();
    const { kind } = this.place_!;
    const idle = this.steps.length === 0;
    const back =
      !this.opening && idle && this.faded.target !== 0 && this.shown.value < 0.004 && this.panelDrop.landed && this.buttonDrop.landed &&
      (kind !== 'card' || (this.panelDrop.width.near && this.panelDrop.height.near)) && this.fusion.value < 1;
    const home = idle && this.panelDrop.rests && this.buttonDrop.rests && this.fusion.rests(0.1) && this.shown.rests(0.001) && this.faded.rests(0.002);
    const gone = !this.opening && this.faded.target === 0 && this.faded.value < 0.004;
    if (this.isHanding && !gone) {
      if (this.handing.value < 0.99) return true;
    } else if (!back && !home && !gone) {
      return true;
    } else if (!this.opening && !gone && kind === 'bubble' && this.buttonForm === 'button') {
      this.isHanding = true;
      this.handing.aim(1, HAND);
      this.onLanded();
      return true;
    }
    if (!this.opening) this.onLanded();
    this.isHanding = false;
    this.moving = false;
    this.visible = this.opening;
    return false;
  }

  get isOpening() {
    return this.opening;
  }

  /** The two drops as they are now, and how far they reach for each other. */
  drops() {
    return {
      panel: this.panelDrop.rect,
      panelRadius: this.panelDrop.corner,
      button: this.place_!.kind === 'card' ? null : this.buttonDrop.rect,
      buttonRadius: this.buttonDrop.corner,
      blend: Math.max(0, this.fusion.value),
    };
  }

  /** How much of the open panel there is: what the page behind dims by and the rows fade in with. */
  share() {
    return clamp(this.shown.value) * (this.faded.target === 0 || this.faded.value < 1 ? clamp(this.faded.value) : 1);
  }

  /** How solid the glass is: a bubble's always, a glyph's as far as the drop has outgrown the glyph. */
  presence() {
    if (!this.visible) return 0;
    const faded = clamp(this.faded.value) * (1 - clamp(this.handing.value));
    const { kind, button, glassy } = this.place_!;
    if (kind === 'bubble' || glassy) return faded;
    if (kind === 'card') return clamp(this.shown.value / CARD_GLASS) * faded;
    const { width, height } = this.panelDrop.rect;
    return clamp((Math.min(width, height) / Math.max(1, button.height) - 0.5) / OUTGROWN) * faded;
  }

  /** The button's own glyphs: how far from their place, how large, and how much of them there is. */
  glyphs() {
    const { kind, button } = this.place_!;
    const faded = clamp(this.faded.value) * (1 - clamp(this.handing.value));
    const panel = this.panelDrop.rect;
    if (kind === 'card') return { x: panel.x - button.x, y: panel.y - button.y, scale: 1, alpha: (1 - clamp(this.shown.value / CARD_GONE)) * faded };
    if (kind === 'bubble') {
      const drop = this.buttonDrop.rect;
      const scale = Math.max(0, drop.height / Math.max(1, button.height));
      return { x: cx(drop) - cx(button), y: cy(drop) - cy(button), scale, alpha: clamp((scale - 0.35) / 0.6) * faded };
    }
    const grown = Math.min(panel.width, panel.height) / Math.max(1, button.height * 0.5);
    return { x: cx(panel) - cx(button), y: cy(panel) - cy(button), scale: clamp(grown, 1, 1.8), alpha: (1 - clamp(this.shown.value / 0.4)) * faded };
  }

  /** How the panel's contents are drawn: from the open panel's middle (a card's: its corner), and how large. */
  contents() {
    const { kind, panel } = this.place_!;
    const drop = this.panelDrop.rect;
    if (kind === 'card') return { x: drop.x - panel.x, y: drop.y - panel.y, scale: 1, fromCorner: true };
    return { x: cx(drop) - cx(panel), y: cy(drop) - cy(panel), scale: Math.max(0.001, this.panelDrop.scale.value), fromCorner: false };
  }
}
