/*
 * The glass's material as the phone has it since 2.5.0 (ui/components/GlassMaterial.kt): UiUi's "regular" glass
 * (https://github.com/ktiays/UiUi) and the shader that draws it (https://github.com/ktiays/IPR), MIT License, Copyright
 * (c) 2026 ktiays. Its values and its colour maths are here; regularFilter.ts draws them. Lengths are in dp = CSS px,
 * blurs are sigmas. The phone's outer lens (what is outside a piece, carried into its last pixel) is left out: a
 * backdrop-filter is never given what is outside.
 */
import { OPACITY_MAX } from './material';

export interface RegularGlass {
  dark: boolean;
  /** The lens inside the edge: the piece's own middle, carried out to the rim. */
  innerAmount: number;
  innerHeight: number;
  /** The blur of what is seen through the lens: none up to 64 dp. */
  blur: number;
  /** The blurred page laid over that, twice: `fillBlend` of it only where it is darker (lighter, in light), then plain. */
  fillBlur: number;
  fillBlend: number;
  fillOpacity: number;
  /** The face: where white and black go, how saturated it is, and the film on it. */
  white: number;
  black: number;
  saturation: number;
  filmWhite: number;
  filmOpacity: number;
  /** The brightest the page may shine through. */
  maxLuminance: number;
  /** The surroundings' colour spilling in from the edge, for a piece larger than 64 dp. */
  bleed: number;
  bleedBlur: number;
  bleedOpacity: number;
  bleedWhite: number;
  bleedBlack: number;
  bleedSaturation: number;
  ovalization: number;
  shadowOpacity: number;
  shadowRadius: number;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const unit = (v: number) => Math.min(1, Math.max(0, v));
const DEFAULT_POSITION = 0.6;

/** The slider (0..1.5) as a tint: its default, 60 %, is the standard glass, 0.5. */
export function tintOf(opacity: number): number {
  const p = unit(opacity / OPACITY_MAX);
  return p <= DEFAULT_POSITION ? (0.5 * p) / DEFAULT_POSITION : 0.5 + (0.5 * (p - DEFAULT_POSITION)) / (1 - DEFAULT_POSITION);
}

const tinted = (tint: number, clear: number, standard: number, full: number) => (tint < 0.5 ? mix(clear, standard, tint * 2) : mix(standard, full, tint * 2 - 1));

/** One piece of glass: everything goes with `m`, its shorter side. [tint]: 0 clear, 0.5 the standard, 1 tinted. */
export function resolveGlass(m: number, dark: boolean, tint: number): RegularGlass {
  const t = unit((m - 64) / 96);
  const bleedOpacity = (dark ? 0.8 : 0.5) * t;
  return {
    dark,
    innerAmount: -Math.min(m / 2, 60),
    innerHeight: Math.min(m / 4, 20),
    blur: 2 * 5 * 0.6 * t,
    fillBlur: 2 * 8,
    fillBlend: tinted(tint, 0.675, 0.9, 0.9),
    fillOpacity: tint,
    white: dark ? 1.125 : 1.03,
    black: dark ? 0.125 : 0.4,
    saturation: dark ? 1.3 : 1.2,
    filmWhite: dark ? 0.125 : 1,
    filmOpacity: dark ? tinted(tint, 0, 0, 0.5) : tinted(tint, 0, 0.2, 0.5),
    maxLuminance: dark ? mix(0.6, tinted(tint, 0.45, 0.35, 0.35), unit((m - 64) / 40)) : 0.94,
    bleed: 0.35 * m,
    bleedBlur: Math.min(0.35 * m, 160),
    bleedOpacity,
    bleedWhite: dark ? 0.5 : 1,
    bleedBlack: dark ? 0.125 : 0.9,
    bleedSaturation: dark ? 1 : 1.2,
    ovalization: bleedOpacity > 0 ? 0.5 : 0,
    shadowOpacity: mix(0.04, dark ? 0.6 : 0.4, t),
    shadowRadius: mix(4, 24, t),
  };
}

/** Three rows of an RGB matrix, the bias last. */
export type ColourRows = [number, number, number, number][];

/** Luma from `black` to `white`, chroma times `saturation` (Rec. 709), then a film of `filmWhite` grey over it. */
export function glassColours(white: number, black: number, saturation: number, filmWhite = 0, filmOpacity = 0): ColourRows {
  const luma = [0.2126, 0.7152, 0.0722];
  const keep = 1 - filmOpacity;
  return [0, 1, 2].map((row) =>
    [0, 1, 2, 3].map((col) => (col === 3 ? black * keep + filmWhite * filmOpacity : ((white - black - saturation) * luma[col]! + (row === col ? saturation : 0)) * keep)),
  ) as ColourRows;
}

/** A colour laid over a face and its bleed: the accent, where the glass is tinted with it. */
export interface Wash {
  colour: readonly [number, number, number];
  amount: number;
}

/** The accent as glass wears it (GlassTint): deep under the dark theme's white ink, pale under the light one's black. */
export function washOf(accent: string, dark: boolean, tint: number): Wash {
  const channel = (at: number) => parseInt(accent.slice(at, at + 2), 16) / 255;
  const lean = (v: number) => (dark ? v * 0.4 : mix(v, 1, 0.65));
  return { colour: [lean(channel(1)), lean(channel(3)), lean(channel(5))], amount: 0.3 + 0.3 * tint };
}

export const washed = (rows: ColourRows, wash: Wash | null): ColourRows =>
  wash ? (rows.map((row, i) => row.map((v, col) => v * (1 - wash.amount) + (col === 3 ? wash.colour[i]! * wash.amount : 0))) as ColourRows) : rows;

/**
 * What a piece stands on: the fine dark line just outside its edge (glassSideLine, its two strengths as one) and its
 * shadow, 8 dp down. UiUi's falloff at a radius is a sigma of radius / sqrt 2, and a CSS blur is two sigmas.
 */
export function glassShadow(m: number, dark: boolean): string {
  const { shadowRadius, shadowOpacity } = resolveGlass(m, dark, 0.5);
  return `0 0 0 0.85px rgb(0 0 0 / 0.2),0 8px ${(shadowRadius * Math.SQRT2).toFixed(1)}px rgb(0 0 0 / ${shadowOpacity.toFixed(3)})`;
}
