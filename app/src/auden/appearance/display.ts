import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { applyFont, DEFAULT_FONT, fontId, isCustomFont, useFonts } from './fonts';

/** A face's id (fonts.ts). Settings › Appearance: the typeface and how detail pages draw their cover (AppSettings.appFont, fullBleedDetailArtwork). */
export type AppFont = string;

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

export const useDisplay = create<DisplayState>()(
  persist(
    (set) => ({
      font: DEFAULT_FONT,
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
        const font = fontId(s.font);
        applyFont(font);
        // The listener's own is written in once it has been read.
        if (isCustomFont(font)) void useFonts.getState().load();
        return { ...current, font, fullBleedDetail: s.fullBleedDetail === true, filterLocalMusic: s.filterLocalMusic === true, separateLocalFolders: s.separateLocalFolders === true };
      },
    },
  ),
);
