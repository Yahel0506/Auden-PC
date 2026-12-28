/*
 * A list's cover going from its card to its page, and back into the card (the phone's CoverTravelSlot.kt). One picture
 * makes the trip over the page; the ends of it, the card's cover and the page's sleeve, are out of sight meanwhile. It
 * sets off a little to the side of the straight way and has joined it well before it lands.
 */
import { cubicBezier } from '@/lib/easing';
import { prefersReducedMotion } from '@/lib/reduceMotion';

const FLIGHT_MS = 380;
/** How far through the flight the page counts as open: its content comes in from here. */
const ARRIVED_AT = 0.78;
/** The page's own sleeve coming up under the picture. */
const HANDOVER_MS = 160;
/** How long the page may take to show where its sleeve is, and the sleeve's picture to load once it is there. */
const PAGE_MS = 1500;
const PICTURE_MS = 2500;
const BOW_SHARE = 0.095;
const BOW_LIMIT = 56;
const ease = cubicBezier(0.32, 0.05, 0.12, 1);

interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

interface Trip {
  path: string;
  from: Place;
  picture: HTMLElement;
  at: number;
  /** Into a page's sleeve, or back into the card the page was opened from. */
  opening: boolean;
}

let waiting: Trip | null = null;
let flight: { layer: HTMLElement; stop: () => void } | null = null;
let arrives = 0;
/** The page that is drawn. */
let here = '';
export const pageIs = (path: string): void => void (here = path);

/** When what the page holds may start to come in (performance.now()): a little before a cover on its way lands. */
export const pageArrivesAt = (): number => arrives;

const placeOf = (el: HTMLElement): Place => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 };
};

const inView = ({ x, y, width, height }: Place) => width > 8 && height > 8 && y + height > 0 && y < window.innerHeight && x + width > 0 && x < window.innerWidth;

/** The cover as it looks now, free to be any size. */
function pictureOf(cover: HTMLElement): HTMLElement {
  const copy = cover.cloneNode(true) as HTMLElement;
  const from = [...cover.querySelectorAll('canvas'), ...(cover instanceof HTMLCanvasElement ? [cover] : [])];
  const to = [...copy.querySelectorAll('canvas'), ...(copy instanceof HTMLCanvasElement ? [copy] : [])];
  to.forEach((canvas, i) => {
    const source = from[i]!;
    if (!source.width || !source.height) return;
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext('2d')?.drawImage(source, 0, 0);
  });
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
    el.removeAttribute('data-cover');
    el.removeAttribute('data-page-cover');
    el.removeAttribute('data-sleeve');
    el.removeAttribute('id');
  }
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('canvas, img, video')]) el.style.objectFit = 'cover';
  Object.assign(copy.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', aspectRatio: 'auto', borderRadius: 'inherit', visibility: 'visible' });
  return copy;
}

/** The cover of the card or row a link belongs to, or none where it is not clear which. */
export function coverBy(link: Element): HTMLElement | null {
  let around: Element | null = link;
  for (let i = 0; i < 4 && around; i++, around = around.parentElement) {
    const covers = [...around.querySelectorAll<HTMLElement>('[data-cover]')].filter((el) => !el.parentElement?.closest('[data-cover]'));
    if (covers.length === 1) return covers[0]!;
    if (covers.length > 1) return null;
  }
  return null;
}

const HAS_SLEEVE = /^\/(album|playlist|toppick|local\/playlist|spotify\/playlist)\//;
const samePath = (href: string) => decodeURIComponent(new URL(href, window.location.href).pathname);

/** Watches for a list being opened from its card, and for going back from one. */
export function installCoverFlight(): () => void {
  const click = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
    waiting = null;
    if (!link || prefersReducedMotion()) return;
    const path = samePath(link.href);
    if (!HAS_SLEEVE.test(path) || path === samePath(window.location.href)) return;
    const cover = coverBy(link);
    if (!cover) return;
    const from = placeOf(cover);
    if (inView(from)) waiting = { path, from, picture: pictureOf(cover), at: performance.now(), opening: true };
  };
  // The page is still the one being left: React draws the other after this.
  const pop = () => {
    const left = here;
    waiting = null;
    if (!HAS_SLEEVE.test(left) || prefersReducedMotion()) return;
    const sleeve = document.querySelector<HTMLElement>('[data-page-cover]');
    if (!sleeve || flight) return;
    const from = placeOf(sleeve);
    if (inView(from) && from.y > 0) waiting = { path: left, from, picture: pictureOf(sleeve), at: performance.now(), opening: false };
  };
  document.addEventListener('click', click, true);
  // Before the page is changed; `popstate` can come after it is.
  const traverse = (event: Event) => (event as Event & { navigationType?: string }).navigationType === 'traverse' && pop();
  const { navigation } = window as Window & { navigation?: EventTarget };
  if (navigation) navigation.addEventListener('navigate', traverse);
  else window.addEventListener('popstate', pop, true);
  return () => {
    document.removeEventListener('click', click, true);
    navigation?.removeEventListener('navigate', traverse);
    window.removeEventListener('popstate', pop, true);
  };
}

/** Where the trip ends, once the page shows it. */
function destination(trip: Trip, page: HTMLElement): (() => HTMLElement | null) | null {
  if (trip.opening) {
    const sleeve = () => page.querySelector<HTMLElement>('[data-page-cover]');
    return sleeve() ? sleeve : null;
  }
  for (const link of page.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (samePath(link.href) !== trip.path) continue;
    const cover = coverBy(link);
    if (cover && inView(placeOf(cover))) return () => (cover.isConnected ? cover : null);
  }
  return null;
}

/** Called whenever the page has drawn something: a trip that waits sets off as soon as its end is there. */
export function flyIfReady(page: HTMLElement, path: string): void {
  if (!waiting) return;
  const trip = waiting;
  if (performance.now() - trip.at > (trip.opening ? PAGE_MS : 500)) return void (waiting = null);
  if (trip.opening && path !== trip.path) return;
  const to = destination(trip, page);
  if (!to) return;
  waiting = null;
  fly(trip, to, page);
}

/** How far the trip is off the straight way, [e] of it done: most of it a third of the way in, and nothing at the end. */
export const bow = (e: number): number => 6.75 * e * (1 - e) * (1 - e);

function fly(trip: Trip, to: () => HTMLElement | null, page: HTMLElement): void {
  flight?.stop();
  const scroller = page.parentElement!;
  const layer = document.createElement('div');
  layer.className = 'cover-flight';
  layer.setAttribute('aria-hidden', 'true');
  const sleeve = document.createElement('div');
  sleeve.append(trip.picture);
  layer.append(sleeve);
  scroller.after(layer);
  const hide = (el: HTMLElement | null, on: boolean) => el && (el.style.visibility = on ? 'hidden' : '');
  const start = performance.now();
  arrives = trip.opening ? start + FLIGHT_MS * ARRIVED_AT : 0;
  let hidden: HTMLElement | null = null;
  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    hide(hidden, false);
    layer.remove();
    if (flight?.layer === layer) flight = null;
  };
  flight = { layer, stop };
  let landed = 0;
  const frame = (now: number) => {
    const end = to();
    if (!end) {
      // The skeleton gives way to the page: a frame with neither is not the end.
      if (now - start > PICTURE_MS || !trip.opening) return stop();
      raf = requestAnimationFrame(frame);
      return;
    }
    if (end !== hidden && !landed) {
      hide(hidden, false);
      hide(end, true);
      hidden = end;
    }
    const place = placeOf(end);
    const origin = layer.getBoundingClientRect();
    const t = Math.min(1, (now - start) / FLIGHT_MS);
    const e = ease(t);
    const { from } = trip;
    const mix = (a: number, b: number) => a + (b - a) * e;
    const dx = place.x + place.width / 2 - from.x - from.width / 2;
    const dy = place.y + place.height / 2 - from.y - from.height / 2;
    const far = Math.min(BOW_SHARE * Math.hypot(dx, dy), BOW_LIMIT) * bow(e);
    const long = Math.hypot(dx, dy) || 1;
    // To the side that lifts it: up and over, whichever way it goes.
    const side = dx >= 0 ? 1 : -1;
    Object.assign(sleeve.style, {
      left: `${(mix(from.x, place.x) + ((dy * side) / long) * far - origin.x).toFixed(2)}px`,
      top: `${(mix(from.y, place.y) - ((dx * side) / long) * far - origin.y).toFixed(2)}px`,
      width: `${mix(from.width, place.width).toFixed(2)}px`,
      height: `${mix(from.height, place.height).toFixed(2)}px`,
      borderRadius: `${mix(from.radius, place.radius).toFixed(2)}px`,
    });
    if (t >= 1) {
      const sleeve = end.querySelector('[data-sleeve]');
      const there = !trip.opening || (!!sleeve && (!sleeve.querySelector('img') || !!sleeve.querySelector('img[data-loaded]')));
      if ((there && !end.closest('[aria-busy]')) || now - start > PICTURE_MS) {
        if (!landed) {
          landed = now;
          hide(hidden, false);
          // Its shadow and its glow come up under the picture, which then goes at once.
          hidden?.animate?.([{ opacity: 0 }, {}], { duration: HANDOVER_MS, easing: 'ease-out' });
        }
        if (now - landed >= HANDOVER_MS) return stop();
      }
    }
    raf = requestAnimationFrame(frame);
  };
  frame(start);
}
