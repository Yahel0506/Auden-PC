/*
 * Auden's glass material, as the Android app draws it (ui/components/LiquidGlass.kt: navGlass, navGlassTint,
 * alertTint, NAV_GLASS_RIM and the glass*Scale functions; backdrop/DrawBackdropModifier.kt for the edge tint).
 * Every number here is read from that code and named after it. Pure functions of the slider and the theme: the CSS
 * (styles/global.css: glass-bar, glass-menu, glass-pill) only reads the variables they produce.
 *
 * 1 dp = 1 CSS px. The slider (AppSettings.glassOpacity) is 0..1.5, default 0.9, shown as a percentage of 1.5.
 */

import { sharedGlassVars } from './sharedGlass';

export type GlassTheme = 'light' | 'dark';

export const OPACITY_MIN = 0;
export const OPACITY_MAX = 1.5;
export const OPACITY_DEFAULT = 0.9;
/** The slider moves in 5 % steps of its range, as the phone's (steps = 19). */
export const OPACITY_STEP = OPACITY_MAX / 20;

export const clampOpacity = (value: number): number =>
  Number.isFinite(value) ? Math.min(OPACITY_MAX, Math.max(OPACITY_MIN, value)) : OPACITY_DEFAULT;

/** The slider's label: a percentage of 1.5. */
export const opacityPercent = (opacity: number): number => Math.round((clampOpacity(opacity) / OPACITY_MAX) * 100);

const slider = (o: number) => Math.min(1, Math.max(0, o / OPACITY_MAX));
const GLASS_DESIGN_POINT = 0.6;

/** glassBlurScale: 2.6x the designed blur at the slider's bottom, 0.5x at its top. */
export function glassBlurScale(o: number): number {
  const p = slider(o);
  return p <= GLASS_DESIGN_POINT ? 1 + (1.6 * (GLASS_DESIGN_POINT - p)) / GLASS_DESIGN_POINT : 1 - (0.5 * (p - GLASS_DESIGN_POINT)) / (1 - GLASS_DESIGN_POINT);
}

/** glassSaturationScale: 0.4 at the bottom, 1 at the design point, 1.1 at the top. */
export function glassSaturationScale(o: number): number {
  const p = slider(o);
  return p <= GLASS_DESIGN_POINT ? 0.4 + (0.6 * p) / GLASS_DESIGN_POINT : 1 + (0.1 * (p - GLASS_DESIGN_POINT)) / (1 - GLASS_DESIGN_POINT);
}

/** glassRefractionScale: 1.2 at the bottom, 1 at the design point, 0.4 at the top. */
export function glassRefractionScale(o: number): number {
  const p = slider(o);
  return p <= GLASS_DESIGN_POINT ? 1 + (0.2 * (GLASS_DESIGN_POINT - p)) / GLASS_DESIGN_POINT : 1 - (0.6 * (p - GLASS_DESIGN_POINT)) / (1 - GLASS_DESIGN_POINT);
}

export interface Rgba { r: number; g: number; b: number; a: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** GlassTint.colour(): the accent as a film, deep under the dark theme's white ink, pale under the light one's black. */
export function accentFilm(accent: string, theme: GlassTheme): Omit<Rgba, 'a'> {
  const lean = (at: number) => {
    const v = parseInt(accent.slice(at, at + 2), 16);
    return Math.round(theme === 'dark' ? v * 0.4 : v + (255 - v) * 0.65);
  };
  return { r: lean(1), g: lean(3), b: lean(5) };
}

/** navGlassTint(): the milky film's colour (the accent's, where the glass wears it), its alpha scaled by the slider (at most 0.97). */
export function navGlassTint(theme: GlassTheme, o: number, accent: string | null = null): Rgba {
  const base = theme === 'light' ? { r: 255, g: 255, b: 255, a: 0.66 } : { r: 0x45, g: 0x45, b: 0x49, a: 0.68 };
  return { ...base, ...(accent && accentFilm(accent, theme)), a: clamp(base.a * o, 0, 0.97) };
}

const ALERT_FILM_GAIN = 1.28;
/** alertTint(): the film of an alert, the nav bar's denser. */
export function alertTint(theme: GlassTheme, o: number, accent: string | null = null): Rgba {
  const t = navGlassTint(theme, o, accent);
  return { ...t, a: Math.min(t.a * ALERT_FILM_GAIN, 0.96) };
}

export const NAV_GLASS_EDGE = 0.3;
const GLASS_MIDDLE_SHARE = 0.8;
const GLASS_MIDDLE_SHARE_GAIN = 0.11;

/**
 * The nav glass's film (liquidGlass' onDrawSurface): thickest along the top and bottom edges, thinner through the
 * middle line, which is always the clearest. Vertical gradient 0 -> edge, 0.36 -> middle, 0.64 -> middle, 1 -> edge.
 */
export function navFilm(theme: GlassTheme, o: number, accent: string | null = null): { color: Rgba; edge: number; middle: number } {
  const color = navGlassTint(theme, o, accent);
  const edge = clamp(color.a + (1 - color.a) * NAV_GLASS_EDGE * o, 0, 0.97);
  const share = GLASS_MIDDLE_SHARE + GLASS_MIDDLE_SHARE_GAIN * clamp(o / OPACITY_MAX, 0, 1);
  return { color, edge, middle: edge * share };
}
export const FILM_STOPS = [0, 0.36, 0.64, 1] as const;

/** edgeTint = EDGE_TINT: the share of the page's own colour lent to a 1.2 dp line along the rim (top and bottom only). */
export const EDGE_TINT = 0.1;
export const EDGE_TINT_INSET = 1.2;
/** The line is only along the top and the bottom: it fades out over the first and last 22 % of the width. */
export const EDGE_TINT_FADE = 0.22;

/**
 * The edge tint draws the backdrop a second time at EDGE_TINT over what is already drawn: over a film of alpha a
 * that is exactly a film of alpha (1 - EDGE_TINT) * a. So the line is a film of 0.9 a and the core (inside the line)
 * adds the rest, x = EDGE_TINT * a / (1 - (1 - EDGE_TINT) * a), on top of it.
 */
export const ringAlpha = (a: number) => (1 - EDGE_TINT) * a;
export const coreAlpha = (a: number) => (EDGE_TINT * a) / (1 - (1 - EDGE_TINT) * a);

// navGlass(): depth 0.8, blur 0.2, vibrancy 1.95; liquidGlass(): blur radius 5 dp, lens 0.25 x 0.8 x 48 dp.
const NAV_GLASS_DEPTH = 0.8;
const NAV_GLASS_BLUR = 0.2;
const NAV_GLASS_VIBRANCY = 1.95;
const BLUR_RADIUS_DP = 5;
const LENS_HEIGHT = 0.25;
const LENS_AMOUNT = 0.8;
const LENS_MAX_DP = 48;

/** The phone's own density, which its blurs depend on: a RenderEffect's radius is drawn on the page made smaller. */
const PHONE_DENSITY = 3;
const BAR_SCALE = 0.33;
const DEEP_SCALE = 0.25;
/** A RenderEffect's blur of [dp] on a page drawn at [scale], as the sigma it comes to at full size (Skia: 0.57735 r + 0.5, in its own pixels). */
export const blurSigma = (dp: number, scale: number) => 0.57735 * dp + 0.5 / (PHONE_DENSITY * scale);

/** The bar's blur, in CSS px of sigma. */
export const barBlur = (o: number) => blurSigma(BLUR_RADIUS_DP * NAV_GLASS_BLUR * glassBlurScale(o), BAR_SCALE);
/** colorControls(saturation = 1 + 0.5 * vibrancy * scale): the matrix 0.213/0.715/0.072 is CSS saturate(). */
export const glassSaturate = (o: number) => 1 + 0.5 * NAV_GLASS_VIBRANCY * glassSaturationScale(o);

/** navGlassHazeStyle's blurRadius, for the side panels. */
export const SURFACE_BLUR_DP = 14;
export const surfaceBlur = (o: number) => SURFACE_BLUR_DP * Math.max(1, Math.min(glassBlurScale(o), 24 / SURFACE_BLUR_DP));

/** menuBackdropFrost(): MENU_BLUR 18 dp, MENU_GLASS_SATURATION, and the nav tint at MENU_FILM_SHARE of its strength. */
export const MENU_BLUR_DP = 18;
export const MENU_SATURATION = 2.3;
export const MENU_FILM_SHARE = 0.86;
/** alertGlass(blur = 0.7): the bar's saturation over a softer blur. */
export const alertBlur = (o: number) => blurSigma(BLUR_RADIUS_DP * 0.7 * glassBlurScale(o), BAR_SCALE);
/** A menu's, and an alert's over the player: the same at any slider position. */
export const MENU_BLUR = blurSigma(MENU_BLUR_DP, DEEP_SCALE);

/** The bar's lens, in dp: refractionHeight, refractionAmount, chromatic aberration on at its default strength. */
export function barLens(o: number) {
  return {
    refractionHeight: LENS_HEIGHT * NAV_GLASS_DEPTH * LENS_MAX_DP,
    refractionAmount: LENS_AMOUNT * LENS_MAX_DP * glassRefractionScale(o),
    chromaticStrength: 1,
  };
}

/** The default Shadow: radius 24 dp (BlurMaskFilter, sigma 0.577 r + 0.5 px, CSS blur is twice it), offset r/6, black 10 %. */
export const GLASS_SHADOW = '0 4px 28px rgb(0 0 0 / 0.1)';

/** GLASS_EDGE_WIDTH 0.4 dp, GLASS_EDGE_COLOR white at 5.5 %: the hairline of surfaces that are not glass. */
export const GLASS_EDGE = '0.4px solid rgb(255 255 255 / 0.055)';
/** The same hairline on the bars, as much light spread over the rim's own line. */
const BAR_EDGE = 'linear-gradient(rgb(255 255 255 / 0.033) 0 0)';

// NAV_GLASS_RIM: Highlight(width 0.45 dp, white 18 %, angle 90, falloff 2.8) and `sides` (black 27 %, angle 0, falloff 1.7).
export const RIM_WHITE = { alpha: 0.18, falloff: 2.8 };
export const RIM_BLACK = { alpha: 0.27, falloff: 1.7 };
/** The stroke is ceil(0.45 dp in px) * 2 wide and clipped to the inside: 2 device px at 3x, 0.67 dp visible. */
export const RIM_WIDTH_PX = 0.67;

/**
 * The rim as two horizontal gradients along the ring, stops at fractions of the corner radius R (`--glass-r`).
 * On a rounded rectangle the normal's x is (R - x)/R inside the corner arcs and 1 on the straight sides, and its y
 * the rest, so the shader's |n . (cos a, sin a)|^falloff is a function of x alone: exact, not an approximation.
 */
export function rimStops(): { white: string; black: string } {
  const N = 12;
  const white: string[] = [];
  const black: string[] = [];
  const at = (i: number) => {
    const u = i / N; // 0 at the outer end, 1 where the corner arc meets the straight edge
    const gx = 1 - u;
    const gy = Math.sqrt(Math.max(0, 1 - gx * gx));
    return {
      w: `rgb(255 255 255 / ${(RIM_WHITE.alpha * gy ** RIM_WHITE.falloff).toFixed(4)})`,
      k: `rgb(0 0 0 / ${(RIM_BLACK.alpha * gx ** RIM_BLACK.falloff).toFixed(4)})`,
      u,
    };
  };
  for (let i = 0; i <= N; i++) {
    const s = at(i);
    white.push(`${s.w} calc(var(--glass-r) * ${s.u.toFixed(4)})`);
    black.push(`${s.k} calc(var(--glass-r) * ${s.u.toFixed(4)})`);
  }
  for (let i = N; i >= 0; i--) {
    const s = at(i);
    white.push(`${s.w} calc(100% - var(--glass-r) * ${s.u.toFixed(4)})`);
    black.push(`${s.k} calc(100% - var(--glass-r) * ${s.u.toFixed(4)})`);
  }
  return { white: `linear-gradient(90deg, ${white.join(', ')})`, black: `linear-gradient(90deg, ${black.join(', ')})` };
}

/** The edge tint's horizontal fade as a mask: 0 at the ends, 1 between 22 % and 78 % of the width. */
export const EDGE_TINT_MASK = `linear-gradient(90deg, transparent, #000 ${EDGE_TINT_FADE * 100}%, #000 ${(1 - EDGE_TINT_FADE) * 100}%, transparent)`;

const rgb = (c: Rgba, a = c.a) => `rgb(${c.r} ${c.g} ${c.b} / ${a.toFixed(4)})`;

/** The variables the stylesheet reads, for one theme at one slider position. */
export function glassVars(theme: GlassTheme, o: number, accent: string | null = null): Record<string, string> {
  const film = navFilm(theme, o, accent);
  const flat = navGlassTint(theme, o, accent);
  const alert = alertTint(theme, o, accent);
  return {
    '--glass-film-edge': rgb(film.color, film.edge),
    '--glass-film-mid': rgb(film.color, film.middle),
    '--glass-ring-edge': rgb(film.color, ringAlpha(film.edge)),
    '--glass-ring-mid': rgb(film.color, ringAlpha(film.middle)),
    '--glass-core-edge': rgb(film.color, coreAlpha(film.edge)),
    '--glass-core-mid': rgb(film.color, coreAlpha(film.middle)),
    '--glass-film-flat': rgb(flat),
    '--glass-film-menu': rgb(flat, flat.a * MENU_FILM_SHARE),
    '--glass-film-alert': rgb(alert),
    '--glass-film-alert-deep': rgb(alert, alert.a * MENU_FILM_SHARE),
    '--glass-saturate': glassSaturate(o).toFixed(4),
    '--glass-blur-bar': `${barBlur(o).toFixed(3)}px`,
    '--glass-blur-panel': `${surfaceBlur(o).toFixed(2)}px`,
    '--glass-blur-alert': `${alertBlur(o).toFixed(3)}px`,
    '--glass-blur-menu': `${MENU_BLUR.toFixed(3)}px`,
  };
}

/** liquid-glass (the lyrics controls) still mixes the page in by keep/add; mapped so 0.9 is as designed. */
export function legacyKeepAdd(o: number): { keep: number; add: number } {
  const ratio = o / OPACITY_DEFAULT;
  return { keep: Math.round(Math.min(ratio, 1) * 100), add: Math.round(Math.max(0, (o - OPACITY_DEFAULT) / (OPACITY_MAX - OPACITY_DEFAULT)) * 50) };
}

/**
 * The rim. Its stops use --glass-r, so these are rules, not variables (a variable would resolve on :root).
 * The black line is `glass-rim-side`; the white one, `glass-rim-plus`, is Plus-blended (Highlight.Default's blend mode).
 * Both are layers of GlassRim.tsx; `glass-rim` alone wears the two lines SrcOver.
 */
export function rimRule(solid: boolean, drawn = false): string {
  if (solid) {
    // GLASS_EDGE: the hairline of what is not glass.
    return '.glass-rim-side,.glass-rim::after,.glass-round::after{background:rgb(255 255 255 / 0.055);}.glass-rim-plus,.glass-rim-tint{display:none;}';
  }
  if (drawn) {
    // MATERIAL_BODY's two edge lights: a line a pixel deep along the top and the foot, gone 80 degrees round; they
    // brighten what they fall on by about a seventh. The dark line is outside the edge, in the shadow (regular.ts).
    const lobe = (k: number) => Math.max(0, (Math.sqrt(Math.max(0, 1 - (1 - k) ** 2)) - 0.1736) / 0.8264);
    const stops = Array.from({ length: 13 }, (_, i) => [i / 12, `rgb(255 255 255 / ${(0.24 * lobe(i / 12)).toFixed(4)})`] as const);
    const light = `linear-gradient(90deg,${[...stops.map(([u, c]) => `${c} calc(var(--glass-r) * ${u.toFixed(4)})`), ...stops.reverse().map(([u, c]) => `${c} calc(100% - var(--glass-r) * ${u.toFixed(4)})`)].join(',')})`;
    return `.glass-rim-side,.glass-rim-tint{display:none;}.glass-rim::after,.glass-round::after,.glass-rim-plus{background:${light};}`;
  }
  const { white, black } = rimStops();
  return `.glass-rim-side{background:${black};}:is(.glass-bar,.glass-layer)>.glass-back>.glass-rim-side{background:${BAR_EDGE},${black};}.glass-rim::after,.glass-round::after{background:${white},${black};}.glass-rim-plus{background:${white};}`;
}

const block = (selector: string, vars: Record<string, string>) =>
  `${selector}{${Object.entries(vars).map(([k, v]) => `${k}:${v};`).join('')}}`;

const SOLID = {
  film: 'color-mix(in srgb,var(--systemPrimary) 6%,var(--pageBG))',
};

/** The filters of regularFilter.ts carry the film with them: the layers' own is for where they cannot be drawn. */
const NO_FILM =
  '@media not ((prefers-contrast: more) or (prefers-reduced-transparency: reduce)){' +
  '.glass-back:not(.glass-panel>*){background:none!important;}.glass-back:not(.glass-panel>*)>.glass-core{display:none;}' +
  '.glass-round::before{background:linear-gradient(var(--glass-wash,transparent) 0 0)!important;}}';

/**
 * The stylesheet applyGlass() installs. Solid: fully opaque, no filter anywhere (so no lens either). [drawn]: the Liquid
 * material's filters are there; without them this is Prism, the film and blurs above. [accent]: what the glass wears.
 */
export function glassCss(solid: boolean, opacity: number, drawn = false, accent: string | null = null): string {
  const o = clampOpacity(opacity);
  if (solid) {
    const film = Object.fromEntries(
      ['edge', 'mid', 'ring-edge', 'ring-mid', 'core-edge', 'core-mid', 'flat'].map((k) => [`--glass-film-${k}`.replace('film-ring', 'ring').replace('film-core', 'core'), SOLID.film]),
    );
    return (
      ':root:root{--glassMaterialBackground:var(--pageBG);--glassMaterialBackdropFilter:none;--liquidGlassTint:var(--pageBG);--menuMaterialBackground:color-mix(in srgb,var(--systemPrimary) 9%,var(--pageBG));--systemStandardThinMaterialSover:color-mix(in srgb,var(--systemPrimary) 4%,var(--pageBG));--systemStandardThickMaterialSover:color-mix(in srgb,var(--systemPrimary) 6%,var(--pageBG));--systemHeaderMaterialSover:var(--pageBG);' +
      `${Object.entries({ ...film, '--glass-film-menu': 'var(--menu-fill)', '--glass-film-alert': 'var(--menu-fill)', '--glass-film-alert-deep': 'var(--menu-fill)' }).map(([k, v]) => `${k}:${v};`).join('')}}` +
      '.glass-dark{--glass-film-alert:#1c1c1e;--glass-film-alert-deep:#1c1c1e;}' +
      rimRule(true) +
      '*,*::before,*::after{backdrop-filter:none!important;}'
    );
  }
  const { keep, add } = legacyKeepAdd(o);
  const vars = (theme: GlassTheme) => ({ ...glassVars(theme, o, accent), ...(drawn ? sharedGlassVars(theme === 'dark') : {}) });
  return (
    block(':root', { ...vars('light'), '--glass-keep': `${keep}%`, '--glass-add': `${add}%` }) +
    block(":root[data-theme='dark'],.glass-dark", vars('dark')) +
    rimRule(false, drawn) +
    (drawn ? NO_FILM : '')
  );
}
