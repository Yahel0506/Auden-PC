import { create } from 'zustand';

// The phone's "reduce blur" and "glass opacity" (AppSettings): solid surfaces, or how milky the glass is.

export const OPACITY_MIN = 0.6;
export const OPACITY_MAX = 1.5;
const SOLID_KEY = 'auden:glass:solid';
const OPACITY_KEY = 'auden:glass:opacity';
const STYLE_ID = 'auden-glass';

export const clampOpacity = (value: number): number => (Number.isFinite(value) ? Math.min(OPACITY_MAX, Math.max(OPACITY_MIN, value)) : 1);

/** Under 1 the designed film is thinned; over it the page's own colour is laid into it. */
export function glassCss(solid: boolean, opacity: number): string {
  if (solid) {
    return ':root:root{--glassMaterialBackground:var(--pageBG);--glassMaterialBackdropFilter:none;--liquidGlassTint:var(--pageBG);--menuMaterialBackground:color-mix(in srgb,var(--systemPrimary) 9%,var(--pageBG));--systemStandardThinMaterialSover:color-mix(in srgb,var(--systemPrimary) 4%,var(--pageBG));--systemStandardThickMaterialSover:color-mix(in srgb,var(--systemPrimary) 6%,var(--pageBG));--systemHeaderMaterialSover:var(--pageBG);}*,*::before,*::after{backdrop-filter:none!important;}';
  }
  const o = clampOpacity(opacity);
  if (o === 1) return '';
  const keep = Math.round(Math.min(o, 1) * 100);
  const add = Math.round(Math.max(o - 1, 0) * 100);
  return `:root{--glass-keep:${keep}%;--glass-add:${add}%;}`;
}

export function applyGlass(solid: boolean, opacity: number): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = glassCss(solid, opacity);
}

const stored = (key: string) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(key));

interface GlassState {
  solid: boolean;
  opacity: number;
  setSolid: (solid: boolean) => void;
  setOpacity: (opacity: number) => void;
}

export const useGlass = create<GlassState>((set, get) => ({
  solid: stored(SOLID_KEY) === '1',
  opacity: clampOpacity(Number(stored(OPACITY_KEY) ?? 1)),
  setSolid: (solid) => {
    localStorage.setItem(SOLID_KEY, solid ? '1' : '0');
    applyGlass(solid, get().opacity);
    set({ solid });
  },
  setOpacity: (value) => {
    const opacity = clampOpacity(value);
    localStorage.setItem(OPACITY_KEY, String(opacity));
    applyGlass(get().solid, opacity);
    set({ opacity });
  },
}));
