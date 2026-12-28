import type { LensSpec } from './lens';
import { acquireFilter, appendLens, el, type LensFilterHandle } from './lensFilter';
import { glassColours, resolveGlass, washed, type ColourRows, type Wash } from './regular';

/*
 * The material of regular.ts as one SVG filter for `backdrop-filter`: MATERIAL_BODY of GlassMaterial.kt, step for step.
 * With [size] the page is bent at the edge of a piece of that size; without it the same filter serves every piece of a
 * kind, whatever its size, and only blurs and colours.
 */
export interface RegularSpec {
  /** The piece's shorter side: what the material is resolved by. */
  m: number;
  dark: boolean;
  tint: number;
  wash?: Wash | null;
  size?: { width: number; height: number; radius: number };
}

const n = (v: number) => Number(v.toFixed(4));
const matrix = (rows: ColourRows) => `${rows.map(([r, g, b, bias]) => `${n(r)} ${n(g)} ${n(b)} 0 ${n(bias)}`).join(' ')} 0 0 0 1 0`;
/** A blur reaches past the page it is given: what it brings from there is nothing, and this leaves it out of the mean. */
const OPAQUE = '1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1';
const LUMA = [0.2126, 0.7152, 0.0722] as const;

export function buildRegularFilter(id: string, spec: RegularSpec): SVGFilterElement {
  const g = resolveGlass(spec.m, spec.dark, spec.tint);
  const box: Record<string, string | number> = spec.size ? { x: 0, y: 0, width: Math.round(spec.size.width), height: Math.round(spec.size.height), filterUnits: 'userSpaceOnUse' } : { x: 0, y: 0, width: 1, height: 1 };
  const filter = el('filter', { id, ...box, primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }) as SVGFilterElement;
  const add = (name: string, attrs: Record<string, string | number>) => filter.append(el(name, attrs));
  const blurred = (source: string, sigma: number, result: string) => {
    add('feGaussianBlur', { in: source, stdDeviation: n(sigma), result: `${result}-` });
    add('feColorMatrix', { in: `${result}-`, type: 'matrix', values: OPAQUE, result });
    return result;
  };

  let page = 'SourceGraphic';
  if (spec.size) {
    const lens: LensSpec = { ...spec.size, refractionHeight: g.innerHeight, refractionAmount: g.innerAmount, drop: 'glass', oval: g.ovalization };
    page = appendLens(filter, lens);
  }
  if (g.blur > 0) page = blurred(page, g.blur, 'soft');
  const fill = blurred('SourceGraphic', g.fillBlur, 'fill');
  add('feBlend', { in: page, in2: fill, mode: spec.dark ? 'darken' : 'lighten', result: 'even' });
  // fillOpacity of the fill over (fillBlend of the evened page over the page itself).
  const under = 1 - g.fillOpacity;
  add('feComposite', { in: 'even', in2: page, operator: 'arithmetic', k1: 0, k2: n(g.fillBlend), k3: n(1 - g.fillBlend), k4: 0, result: 'held' });
  add('feComposite', { in: fill, in2: 'held', operator: 'arithmetic', k1: 0, k2: n(g.fillOpacity), k3: n(under), k4: 0, result: 'laid' });
  // The ceiling on its brightness, a curve of the luminance: channel by channel, which for greys is the same.
  const L = g.maxLuminance;
  const curve = Array.from({ length: 17 }, (_, i) => n((L * (i / 16)) / (L + (1 - L) * (i / 16)))).join(' ');
  const dim = el('feComponentTransfer', { in: 'laid', result: 'dimmed' });
  for (const channel of ['R', 'G', 'B']) dim.append(el(`feFunc${channel}`, { type: 'table', tableValues: curve }));
  filter.append(dim);
  add('feColorMatrix', { in: 'dimmed', type: 'matrix', values: matrix(washed(glassColours(g.white, g.black, g.saturation, g.filmWhite, g.filmOpacity), spec.wash ?? null)), result: 'face' });

  if (g.bleedOpacity > 0) {
    // The surroundings spill in, more the darker (in light, the lighter) the face is: by the cube of it.
    blurred(fill, Math.sqrt(Math.max(1, g.bleedBlur ** 2 - g.fillBlur ** 2)), 'around');
    add('feColorMatrix', { in: 'around', type: 'matrix', values: matrix(washed(glassColours(g.bleedWhite, g.bleedBlack, g.bleedSaturation), spec.wash ?? null)), result: 'spill' });
    const tone = LUMA.map((v) => (spec.dark ? -v : v)).join(' ');
    add('feColorMatrix', { in: 'face', type: 'matrix', values: `0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${tone} 0 ${spec.dark ? 1 : 0}`, result: 'tone' });
    const weight = el('feComponentTransfer', { in: 'tone', result: 'weight' });
    weight.append(el('feFuncA', { type: 'gamma', amplitude: n(g.bleedOpacity), exponent: 3, offset: 0 }));
    filter.append(weight);
    add('feComposite', { in: 'spill', in2: 'weight', operator: 'in', result: 'spilt' });
    add('feComposite', { in: 'spilt', in2: 'face', operator: 'over' });
  }
  return filter;
}

/** The filter of [spec], made once and shared. Null where a backdrop-filter cannot be one of these. */
export function acquireRegularFilter(spec: RegularSpec): LensFilterHandle | null {
  const { size, wash } = spec;
  const key = ['regular', n(spec.m), spec.dark, n(spec.tint), wash ? [...wash.colour, wash.amount].map(n) : '', size ? [Math.round(size.width), Math.round(size.height), n(size.radius)] : ''].join('|');
  return acquireFilter(key, (id) => buildRegularFilter(id, spec));
}
