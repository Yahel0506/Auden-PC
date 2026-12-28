// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { glassColours, glassShadow, resolveGlass, tintOf, washed, washOf } from './regular';
import { buildRegularFilter } from './regularFilter';

describe('the material as GlassMaterial.kt', () => {
  it('has the slider’s default as the standard glass', () => {
    expect([0, 0.9, 1.5].map(tintOf)).toEqual([0, 0.5, 1]);
  });

  it('is clear with a sharp edge when small, and a deep pane when large', () => {
    const bar = resolveGlass(56, true, 0.5);
    expect(bar).toMatchObject({ innerAmount: -28, innerHeight: 14, blur: 0, bleedOpacity: 0, ovalization: 0, maxLuminance: 0.6, shadowRadius: 4 });
    const menu = resolveGlass(240, true, 0.5);
    expect(menu).toMatchObject({ innerAmount: -60, innerHeight: 20, blur: 6, bleedOpacity: 0.8, ovalization: 0.5, maxLuminance: 0.35, shadowRadius: 24, shadowOpacity: 0.6 });
    expect(resolveGlass(240, false, 0.5)).toMatchObject({ maxLuminance: 0.94, filmOpacity: 0.2, bleedOpacity: 0.5 });
  });

  it('takes black and white where the face says, and keeps a grey grey', () => {
    const rows = glassColours(1.125, 0.125, 1.3);
    const through = (v: number) => rows.map(([r, g, b, bias]) => r * v + g * v + b * v + bias);
    through(0).forEach((v) => expect(v).toBeCloseTo(0.125));
    through(1).forEach((v) => expect(v).toBeCloseTo(1.125));
  });

  it('wears the accent deep on dark and pale on light', () => {
    const [dark, light] = [washOf('#0a84ff', true, 0.5), washOf('#0a84ff', false, 0.5)];
    expect(dark.amount).toBeCloseTo(0.45);
    expect(dark.colour[2]).toBeCloseTo(0.4);
    expect(light.colour[0]).toBeGreaterThan(0.6);
    expect(washed(glassColours(1, 0, 1), dark)[2]![3]).toBeCloseTo(0.18);
  });

  it('stands on a shadow by its size', () => {
    expect(glassShadow(56, true)).toContain('/ 0.040)');
    expect(glassShadow(240, false)).toContain('0 8px 33.9px rgb(0 0 0 / 0.400)');
  });
});

it('one filter for pieces of any size has no lens, and only a large piece has its surroundings spill in', () => {
  const menu = buildRegularFilter('a', { m: 240, dark: true, tint: 0.5 });
  expect(menu.querySelector('feDisplacementMap')).toBeNull();
  expect(menu.querySelector('feFuncA')).not.toBeNull();
  expect(buildRegularFilter('b', { m: 56, dark: false, tint: 0.5 }).querySelector('feFuncA')).toBeNull();
});
