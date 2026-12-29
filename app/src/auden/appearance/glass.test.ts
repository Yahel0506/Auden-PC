import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clampOpacity, glassCss, glassRefractionScale, OPACITY_DEFAULT } from './glass';
import { rimRule, barBlur, barLens, coreAlpha, glassBlurScale, glassSaturate, glassSaturationScale, glassVars, navFilm, navGlassTint, opacityPercent, ringAlpha, rimStops, alertBlur, MENU_BLUR, MENU_FILM_SHARE } from './glass/material';

describe('glass or solid', () => {
  it('clamps to the phone range 0..1.5 with default 0.9, shown as a percentage of 1.5', () => {
    expect(OPACITY_DEFAULT).toBe(0.9);
    expect(clampOpacity(9)).toBe(1.5);
    expect(clampOpacity(-2)).toBe(0);
    expect(clampOpacity(Number.NaN)).toBe(0.9);
    expect([0, 0.9, 1.5].map(opacityPercent)).toEqual([0, 60, 100]);
  });
  it('keeps a value saved under the old range (0.6..1.5, default 1)', () => {
    expect(clampOpacity(1)).toBe(1);
    expect(clampOpacity(0.6)).toBe(0.6);
  });
  it('emits both themes for any slider position', () => {
    const css = glassCss(false, 0.9);
    expect(css).toContain(':root{');
    expect(css).toContain(":root[data-theme='dark'],.glass-dark{");
    expect(glassCss(false, 0)).toContain('--glass-film-edge:rgb(255 255 255 / 0.0000)');
  });
  it('drops every blur when solid', () => {
    expect(glassCss(true, 0.6)).toContain('backdrop-filter:none');
  });
  it('makes menus, notices, headers and the bar opaque when solid', () => {
    const css = glassCss(true, 1);
    for (const name of ['--menuMaterialBackground', '--systemStandardThinMaterialSover', '--systemStandardThickMaterialSover', '--systemHeaderMaterialSover', '--glass-film-edge', '--glass-film-mid', '--glass-film-flat', '--glass-film-menu']) expect(css).toContain(`${name}:`);
    expect(css).not.toMatch(/#[0-9a-f]{8}/i);
    expect(css).not.toMatch(/--glass-[a-z-]+:rgb/);
  });
});

describe('the material as LiquidGlass.kt', () => {
  it('scales blur, saturation and refraction with the slider', () => {
    expect([0, 0.9, 1.5].map(glassBlurScale)).toEqual([2.6, 1, 0.5].map((v) => expect.closeTo(v, 6)));
    expect([0, 0.9, 1.5].map(glassSaturationScale)).toEqual([0.4, 1, 1.1].map((v) => expect.closeTo(v, 6)));
    expect([0, 0.9, 1.5].map(glassRefractionScale)).toEqual([1.2, 1, 0.4].map((v) => expect.closeTo(v, 6)));
  });
  it('tints, thickens the film towards its edges, and clears at 0 %', () => {
    expect(navGlassTint('light', 0.9).a).toBeCloseTo(0.594, 3);
    expect(navGlassTint('dark', 1.5).a).toBeCloseTo(0.97, 3);
    const f = navFilm('light', 0.9);
    expect(f.edge).toBeCloseTo(0.594 + 0.406 * 0.3 * 0.9, 4);
    expect(f.middle).toBeCloseTo(f.edge * (0.8 + 0.11 * 0.6), 4);
    expect(f.middle).toBeLessThan(f.edge);
    expect(navFilm('dark', 0).edge).toBe(0);
  });
  it('has the edge tint equal a film of 0.9 a plus a core that completes it', () => {
    for (const a of [0.2, 0.7, 0.97]) expect(coreAlpha(a) + (1 - coreAlpha(a)) * ringAlpha(a)).toBeCloseTo(a, 10);
  });
  it('blurs the bar 1 dp at the design point and bends it 38.4 dp over 9.6 dp', () => {
    // Its radii as the sigmas the phone draws (3 px per dp): 1 dp for the bar, 3.5 for an alert, 18 for a menu.
    expect(barBlur(0.9)).toBeCloseTo(1.082, 3);
    expect(barBlur(0)).toBeCloseTo(2.006, 3);
    expect(MENU_BLUR).toBeCloseTo(11.059, 3);
    expect(glassSaturate(0.9)).toBeCloseTo(1 + 0.5 * 1.95, 6);
    expect(barLens(0.9)).toMatchObject({ chromaticStrength: 1 });
    expect(barLens(0.9).refractionHeight).toBeCloseTo(9.6, 6);
    expect(barLens(0.9).refractionAmount).toBeCloseTo(38.4, 6);
    expect(alertBlur(0.9)).toBeCloseTo(2.526, 3);
    expect(MENU_FILM_SHARE).toBe(0.86);
  });
  it('draws the rim lit top and bottom, dark at the ends', () => {
    const { white, black } = rimStops();
    expect(white).toContain('rgb(255 255 255 / 0.1800) calc(var(--glass-r) * 1.0000)');
    expect(white.startsWith('linear-gradient(90deg, rgb(255 255 255 / 0.0000) calc(var(--glass-r) * 0.0000)')).toBe(true);
    expect(black).toContain('rgb(0 0 0 / 0.2700) calc(var(--glass-r) * 0.0000)');
    expect(black).toContain('rgb(0 0 0 / 0.0000) calc(var(--glass-r) * 1.0000)');
  });
  it('writes the rim as a rule, not a variable', () => {
    expect(glassCss(false, 0.9)).toContain(rimRule(false));
    expect(glassCss(true, 0.9)).toContain('.glass-rim-side');
    expect(glassVars('light', 0.9)).not.toHaveProperty('--glass-rim-white');
  });
  it('is the same in the variables as in the functions', () => {
    const v = glassVars('light', 0.9);
    expect(v['--glass-saturate']).toBe(glassSaturate(0.9).toFixed(4));
    expect(v['--glass-blur-bar']).toBe('1.082px');
  });
});

describe('Prism', () => {
  it('has the film the phone’s 2.4 had at the slider’s default, and the accent’s in its place where the glass wears it', () => {
    const film = navFilm('dark', 0.9);
    expect(film.edge).toBeCloseTo(0.717, 3);
    expect(film.middle).toBeCloseTo(0.621, 3);
    expect(navFilm('dark', 0.9, '#0088ff')).toMatchObject({ color: { r: 0, g: 54, b: 102 }, edge: film.edge });
    expect(navFilm('light', 0.9, '#0088ff').color).toMatchObject({ r: 166, g: 213, b: 255 });
  });
  it('is the stylesheet with no filter of the other glass in it', () => {
    const css = glassCss(false, 0.9);
    expect(css).not.toContain('--mat-');
    expect(css).toContain('--glass-blur-menu:11.059px');
    expect(css).toContain('--glass-film-alert-deep');
    expect(glassCss(false, 0.9, true)).toContain('--mat-menu');
  });
});

describe('stylesheet', () => {
  const css = readFileSync(new URL('../../styles/global.css', import.meta.url), 'utf8');
  it('has the utilities the components use', () => {
    for (const name of ['glass-bar', 'glass-layer', 'glass-menu', 'glass-rim', 'glass-pill']) expect(css).toContain(name);
  });
});
