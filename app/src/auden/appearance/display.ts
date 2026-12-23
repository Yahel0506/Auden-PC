import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** Settings › Appearance: the typeface and how detail pages draw their cover (AppSettings.appFont, fullBleedDetailArtwork). */
export type AppFont = 'default' | 'system';

interface DisplayState {
  font: AppFont;
  /** The cover runs edge to edge off the top of an album or playlist page and dissolves into the page. */
  fullBleedDetail: boolean;
  /** Descargas: the Songs / Artists / Albums selector and the grid (AppSettings.filterLocalMusic). */
  filterLocalMusic: boolean;
  /** Descargas holds only what was downloaded; the device's own songs stay in their folders (separateLocalFolders). */
  separateLocalFolders: boolean;
  setFilterLocalMusic: (on: boolean) => void;
  setSeparateLocalFolders: (on: boolean) => void;
  setFont: (font: AppFont) => void;
  setFullBleedDetail: (on: boolean) => void;
}

/** `<html data-font>` drives `--font-family` in CSS. */
function applyFont(font: AppFont) {
  if (typeof document === 'undefined') return;
  if (font === 'system') document.documentElement.dataset.font = 'system';
  else delete document.documentElement.dataset.font;
}

export const useDisplay = create<DisplayState>()(
  persist(
    (set) => ({
      font: 'default',
      fullBleedDetail: false,
      filterLocalMusic: false,
      separateLocalFolders: false,
      setFilterLocalMusic: (filterLocalMusic) => set({ filterLocalMusic }),
      setSeparateLocalFolders: (separateLocalFolders) => set({ separateLocalFolders }),
      setFont: (font) => {
        applyFont(font);
        set({ font });
      },
      setFullBleedDetail: (fullBleedDetail) => set({ fullBleedDetail }),
    }),
    {
      name: 'auden:display',
      version: 1,
      partialize: (s) => ({ font: s.font, fullBleedDetail: s.fullBleedDetail, filterLocalMusic: s.filterLocalMusic, separateLocalFolders: s.separateLocalFolders }),
      merge: (stored, current) => {
        const s = (stored ?? {}) as Partial<DisplayState>;
        const font: AppFont = s.font === 'system' ? 'system' : 'default';
        applyFont(font);
        return { ...current, font, fullBleedDetail: s.fullBleedDetail === true, filterLocalMusic: s.filterLocalMusic === true, separateLocalFolders: s.separateLocalFolders === true };
      },
    },
  ),
);
