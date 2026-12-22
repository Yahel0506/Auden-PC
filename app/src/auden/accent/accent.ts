import { create } from 'zustand';

/**
 * The accent the app wears (mobile: ui/components/AppAccent.kt, same keys, colours and default). Applied by overriding the
 * theme's key-colour variables. The phone's White is left out here: the desktop draws white text on the key colour.
 */
export const ACCENTS = {
  blue: '#0a84ff',
  red: '#fc3c53',
  green: '#03ba9e',
  lime: '#b5d609',
  yellow: '#feca36',
  orange: '#fd7f66',
  pink: '#f770aa',
  magenta: '#db69db',
  violet: '#9f5bfc',
} as const;

export type Accent = keyof typeof ACCENTS;
export const DEFAULT_ACCENT: Accent = 'blue';
const STORAGE_KEY = 'auden:accent';
const STYLE_ID = 'auden-accent';

export const accentFrom = (key: string | null | undefined): Accent =>
  key && Object.hasOwn(ACCENTS, key) ? (key as Accent) : DEFAULT_ACCENT;

const shade = (hex: string, factor: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * factor).toString(16).padStart(2, '0')).join('')}`;

/** The stylesheet that puts [accent] over the theme's own key colour, in both themes. */
export function accentCss(accent: Accent): string {
  const hex = ACCENTS[accent];
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');
  return `:root:root:root{--keyColor:${hex};--keyColor-rgb:${rgb};--keyColor-rollover:${shade(hex, 0.86)};--keyColor-pressed:${shade(hex, 0.92)};--keyColorBG:${hex};--selectionColor:${hex};}`;
}

export function applyAccent(accent: Accent): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = accentCss(accent);
}

const read = (): Accent => accentFrom(typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY));

export const useAccent = create<{ accent: Accent; setAccent: (accent: Accent) => void }>((set) => ({
  accent: read(),
  setAccent: (accent) => {
    localStorage.setItem(STORAGE_KEY, accent);
    applyAccent(accent);
    set({ accent });
  },
}));
