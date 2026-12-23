import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const LIMIT = 10;

/** The words last searched, newest first (the phone's Recent searches). */
export function withQuery(list: readonly string[], query: string): string[] {
  const text = query.trim();
  if (!text) return [...list];
  return [text, ...list.filter((q) => q.toLowerCase() !== text.toLowerCase())].slice(0, LIMIT);
}

export const useRecentSearches = create<{ queries: string[]; add: (q: string) => void; remove: (q: string) => void; clear: () => void }>()(
  persist(
    (set) => ({
      queries: [],
      add: (q) => set((s) => ({ queries: withQuery(s.queries, q) })),
      remove: (q) => set((s) => ({ queries: s.queries.filter((x) => x !== q) })),
      clear: () => set({ queries: [] }),
    }),
    { name: 'auden-recent-searches', partialize: (s) => ({ queries: s.queries }) },
  ),
);
