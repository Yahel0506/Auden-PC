import { create } from 'zustand';
import { clampOpacity, glassCss, OPACITY_DEFAULT } from './glass/material';
import { ACCENTS, useAccent } from '@/auden/accent/accent';
import { applySharedGlass, prismRounds } from './glass/sharedGlass';

// The phone's "reduce blur" and "glass opacity" (AppSettings): solid surfaces, or how milky the glass is. The material
// itself is one of two, the listener's choice: Liquid (glass/regular.ts) and Prism (glass/material.ts: tint, film, blur, saturation, refraction, rim) is glass/material.ts; the lens is glass/lens.ts.

export { clampOpacity, glassCss, glassRefractionScale, OPACITY_DEFAULT, OPACITY_MAX, OPACITY_MIN, OPACITY_STEP, opacityPercent } from './glass/material';

const SOLID_KEY = 'auden:glass:solid';
const OPACITY_KEY = 'auden:glass:opacity';
const ACCENT_TINT_KEY = 'auden:glass:accent-tint';
const STYLE_KEY = 'auden:glass:style';
const STYLE_ID = 'auden-glass';

/**
 * The two glasses, by the phone’s keys for them (`glass_style`); what the listener reads is `glass.dynamic` and
 * `glass.uniform` of the messages (Dynamic and Uniform).
 */
export const GLASS_STYLES = ['LIQUID', 'PRISM'] as const;
export type GlassStyle = (typeof GLASS_STYLES)[number];

type GlassLook = Pick<GlassState, 'solid' | 'opacity' | 'accentTint' | 'style'>;

export function applyGlass({ solid, opacity, accentTint, style: kind }: GlassLook = useGlass.getState()): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  const accent = accentTint ? ACCENTS[useAccent.getState().accent] : null;
  const prism = kind === 'PRISM';
  const drawn = applySharedGlass(solid, opacity, accent, prism);
  style.textContent = glassCss(solid, opacity, drawn, accent) + (prism && !solid ? `:root,.glass-dark{--sidebar-line:transparent;${prismRounds()}}` : '');
}

const stored = (key: string) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(key));
// A value saved before the slider took the phone's range and default is kept as it is (it was 0.6 to 1.5, default 1).
const storedOpacity = stored(OPACITY_KEY);

interface GlassState {
  solid: boolean;
  opacity: number;
  /** "Tint with the accent colour" (GlassTint). */
  accentTint: boolean;
  style: GlassStyle;
  setSolid: (solid: boolean) => void;
  setOpacity: (opacity: number) => void;
  setAccentTint: (on: boolean) => void;
  setStyle: (style: GlassStyle) => void;
}

export const useGlass = create<GlassState>((set, get) => ({
  solid: stored(SOLID_KEY) === '1',
  opacity: storedOpacity === null ? OPACITY_DEFAULT : clampOpacity(Number(storedOpacity)),
  setSolid: (solid) => {
    localStorage.setItem(SOLID_KEY, solid ? '1' : '0');
    set({ solid });
    applyGlass(get());
  },
  setOpacity: (value) => {
    const opacity = clampOpacity(value);
    localStorage.setItem(OPACITY_KEY, String(opacity));
    set({ opacity });
    applyGlass(get());
  },
  accentTint: stored(ACCENT_TINT_KEY) === '1',
  setAccentTint: (accentTint) => {
    localStorage.setItem(ACCENT_TINT_KEY, accentTint ? '1' : '0');
    set({ accentTint });
    applyGlass(get());
  },
  // The one an update finds is the one it had.
  style: stored(STYLE_KEY) === 'PRISM' ? 'PRISM' : 'LIQUID',
  setStyle: (style) => {
    localStorage.setItem(STYLE_KEY, style);
    set({ style });
    applyGlass(get());
  },
}));

// Installed as soon as the store exists, so every page that draws glass (the review shots included) has its variables.
applyGlass();
useAccent.subscribe(() => {
  if (useGlass.getState().accentTint) applyGlass();
});
