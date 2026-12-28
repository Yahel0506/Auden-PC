/*
 * The lens as an SVG filter for `backdrop-filter: url(#id)`: the displacement maps of lens.ts (generated once per
 * size, cached, shared by everything that asks for the same lens) read by feDisplacementMap; with chromatic strength
 * the seven taps of the dispersion shader are seven displacements whose colour channels are weighted and summed.
 * Port of Kyant0/backdrop v2.0.0 (Apache License 2.0), see lens.ts.
 */
import { buildLensMaps, neutralBias, type LensMap, type LensSpec } from './lens';

const NS = 'http://www.w3.org/2000/svg';
const CACHE_LIMIT = 48;

/** True where `backdrop-filter: url(#filter)` is drawn: Chromium (the desktop app, Chrome, Edge). */
export function supportsLensFilter(): boolean {
  if (typeof document === 'undefined' || typeof CSS === 'undefined') return false;
  if (!CSS.supports('backdrop-filter', 'url(#a) blur(1px)')) return false;
  return /Chrom(e|ium)\//.test(navigator.userAgent);
}

let failed = false;
export const lensFilterFailed = () => failed;

const urls = new Map<string, string[]>();

function mapToUrl(map: LensMap, w: number, h: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.putImageData(new ImageData(map.data as unknown as ImageDataArray, w, h), 0, 0);
  return canvas.toDataURL('image/png');
}

const keyOf = (s: LensSpec) =>
  [Math.round(s.width), Math.round(s.height), s.radius, s.refractionHeight, s.refractionAmount, s.depthEffect ?? true, s.chromaticStrength ?? 0, s.inward ?? false, s.drop ?? '', s.oval ?? 0].join('|');

export function el(name: string, attrs: Record<string, string | number>): SVGElement {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** The <filter> of a lens. `compensate` cancels the half-step 128 is off from the exact neutral (0.5). */
export function buildLensFilter(id: string, spec: LensSpec, compensate = true): SVGFilterElement {
  const filter = el('filter', {
    id, x: 0, y: 0, width: Math.max(1, Math.round(spec.width)), height: Math.max(1, Math.round(spec.height)),
    filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB',
  }) as SVGFilterElement;
  appendLens(filter, spec, compensate);
  return filter;
}

/** What draws the lens, put at the end of [filter]. Answers the name of its result. */
export function appendLens(filter: SVGFilterElement, spec: LensSpec, compensate = true): string {
  const w = Math.max(1, Math.round(spec.width));
  const h = Math.max(1, Math.round(spec.height));
  const key = keyOf(spec);
  let maps: LensMap[] | null = null;
  let list = urls.get(key);
  if (!list) {
    maps = buildLensMaps(spec);
    list = maps.map((m) => mapToUrl(m, w, h));
    urls.set(key, list);
    if (urls.size > CACHE_LIMIT) urls.delete(urls.keys().next().value as string);
  }
  maps ??= buildLensMaps(spec); // scales are cheap to recompute next to a canvas; only the PNGs are cached
  const taps: string[] = [];
  maps.forEach((m, i) => {
    let source = 'SourceGraphic';
    if (compensate) {
      const b = -neutralBias(m.scale);
      filter.append(el('feOffset', { in: 'SourceGraphic', dx: b, dy: b, result: `o${i}` }));
      source = `o${i}`;
    }
    const image = el('feImage', { x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: `m${i}` });
    image.setAttribute('href', list![i]!);
    filter.append(image);
    filter.append(el('feDisplacementMap', { in: source, in2: `m${i}`, scale: m.scale, xChannelSelector: 'R', yChannelSelector: 'G', result: `d${i}` }));
    if (maps!.length === 1) { taps.push(`d${i}`); return; }
    // Every tap is opaque (the page behind is): the arithmetic sum works on premultiplied colour, so a 1/7 alpha would
    // darken it. The shader's alpha weights add up to 1, which the clamped sum of opaque layers reaches too.
    // Where there is no page behind (inside a layer that fades or moves on its own) the lens stays clear, not black.
    const [r, g, b] = m.weights;
    filter.append(el('feColorMatrix', { in: `d${i}`, type: 'matrix', values: `${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0`, result: `c${i}` }));
    taps.push(`c${i}`);
  });
  let sum = taps[0]!;
  for (let i = 1; i < taps.length; i++) {
    const out = `s${i}`;
    filter.append(el('feComposite', { in: sum, in2: taps[i]!, operator: 'arithmetic', k1: 0, k2: 1, k3: 1, k4: 0, result: out }));
    sum = out;
  }
  // A small drop bends so sharply at its rim that the picture breaks into steps there: the least blur joins them.
  if (spec.drop) {
    filter.append(el('feGaussianBlur', { in: sum, stdDeviation: 0.4, result: 'lens' }));
    return 'lens';
  }
  return sum;
}

interface Entry { id: string; filter: SVGFilterElement; refs: number }
const entries = new Map<string, Entry>();
let host: SVGSVGElement | null = null;
let counter = 0;

function hostSvg(): SVGSVGElement {
  if (host?.isConnected) return host;
  host = document.createElementNS(NS, 'svg');
  host.setAttribute('width', '0');
  host.setAttribute('height', '0');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
  host.append(document.createElementNS(NS, 'defs'));
  document.body.append(host);
  return host;
}

export interface LensFilterHandle {
  /** Use as `backdrop-filter: url(#id)` (after any blur/saturate, as the app's effects order does). */
  id: string;
  /** The reference, `url(#id)`. */
  ref: string;
  release(): void;
}

/** The filter of [spec], made once and shared. Null where it cannot be drawn: the caller falls back to no lens. */
export const acquireLensFilter = (spec: LensSpec): LensFilterHandle | null => acquireFilter(keyOf(spec), (id) => buildLensFilter(id, spec));

/** The filter [build] makes, made once for [key] and shared. */
export function acquireFilter(key: string, build: (id: string) => SVGFilterElement): LensFilterHandle | null {
  if (failed || !supportsLensFilter()) return null;
  let entry = entries.get(key);
  try {
    if (!entry) {
      const id = `auden-lens-${++counter}`;
      const filter = build(id);
      hostSvg().querySelector('defs')!.append(filter);
      entry = { id, filter, refs: 0 };
      entries.set(key, entry);
    }
  } catch {
    failed = true;
    return null;
  }
  entry.refs++;
  const held = entry;
  let released = false;
  return {
    id: held.id,
    ref: `url(#${held.id})`,
    release() {
      if (released) return;
      released = true;
      if (--held.refs > 0) return;
      held.filter.remove();
      entries.delete(key);
    },
  };
}
