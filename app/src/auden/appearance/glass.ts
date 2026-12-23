import { create } from 'zustand';
import { clampOpacity, glassCss, OPACITY_DEFAULT } from './glass/material';
import { applyRoundLenses } from './glass/roundLenses';

// The phone's "reduce blur" and "glass opacity" (AppSettings): solid surfaces, or how milky the glass is. The material
// itself (tint, film, blur, saturation, refraction, rim) is glass/material.ts; the lens is glass/lens.ts.

export { clampOpacity, glassCss, glassRefractionScale, OPACITY_DEFAULT, OPACITY_MAX, OPACITY_MIN, OPACITY_STEP, opacityPercent } from './glass/material';

const SOLID_KEY = 'auden:glass:solid';
const OPACITY_KEY = 'auden:glass:opacity';
const STYLE_ID = 'auden-glass';

export function applyGlass(solid: boolean, opacity: number): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = glassCss(solid, opacity);
  applyRoundLenses(solid, opacity);
}

const stored = (key: string) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(key));
// A value saved before the slider took the phone's range and default is kept as it is (it was 0.6 to 1.5, default 1).
const storedOpacity = stored(OPACITY_KEY);

interface GlassState {
  solid: boolean;
  opacity: number;
  setSolid: (solid: boolean) => void;
  setOpacity: (opacity: number) => void;
}

export const useGlass = create<GlassState>((set, get) => ({
  solid: stored(SOLID_KEY) === '1',
  opacity: storedOpacity === null ? OPACITY_DEFAULT : clampOpacity(Number(storedOpacity)),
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

// Installed as soon as the store exists, so every page that draws glass (the review shots included) has its variables.
applyGlass(useGlass.getState().solid, useGlass.getState().opacity);
