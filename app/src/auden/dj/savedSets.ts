import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DjSetCard } from './shelves';

// The sets kept from the DJ's page (DjSavedSets.kt): what was started lately and what was saved, to start again.

export const RECENT_MAX = 12;
export const SAVED_MAX = 60;

/** The same set, however its figures changed since. */
export const sameSet = (a: DjSetCard, b: DjSetCard): boolean =>
  a.id === b.id && a.request?.artist === b.request?.artist && a.request?.album === b.request?.album && a.request?.text === b.request?.text;

interface SetsState {
  recent: DjSetCard[];
  saved: DjSetCard[];
  /** How many times each set was drawn again. */
  variants: Record<string, number>;
  started: (card: DjSetCard) => void;
  toggleSaved: (card: DjSetCard) => void;
  again: (id: string) => void;
}

export const useDjSets = create<SetsState>()(
  persist(
    (set) => ({
      recent: [],
      saved: [],
      variants: {},
      started: (card) => set((s) => ({ recent: [card, ...s.recent.filter((c) => !sameSet(c, card))].slice(0, RECENT_MAX) })),
      toggleSaved: (card) =>
        set((s) => ({ saved: s.saved.some((c) => sameSet(c, card)) ? s.saved.filter((c) => !sameSet(c, card)) : [card, ...s.saved].slice(0, SAVED_MAX) })),
      again: (id) => set((s) => ({ variants: { ...s.variants, [id]: (s.variants[id] ?? 0) + 1 } })),
    }),
    { name: 'auden:dj:sets' },
  ),
);
