import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Track } from '@/data/music/types';
import type { DjSetCard } from './shelves';

// The sets kept from the DJ's page (DjSavedSets.kt): what was started lately and what was saved, to start again.

export const RECENT_MAX = 12;
export const SAVED_MAX = 60;
export const SESSION_SONGS_MAX = 100;

/** The same set, however its figures changed since. */
export const sameSet = (a: DjSetCard, b: DjSetCard): boolean =>
  a.id === b.id && a.request?.artist === b.request?.artist && a.request?.album === b.request?.album && a.request?.text === b.request?.text;

/** A session of the list: a set of the page, or something the listener typed (DjSavedSets.Entry), with the songs it played once known. */
export interface SessionEntry extends DjSetCard {
  /** The words it was shown in, kept because a typed one has no card to read them from. */
  title?: string;
  reason?: string;
  typed?: boolean;
  /** The songs it played (DjSavedSets.Entry.songs); the card's own `songs` is a count. */
  tracks?: Track[];
}

/** What was typed to the DJ, as a session of its own (DjScreen.kt startTyped). */
export const typedEntry = (ask: string): SessionEntry => ({
  id: `typed:${ask.toLowerCase()}`, section: 'START', kind: 'FOR_YOU', preview: [], covers: [], songs: 0, request: { text: ask.toLowerCase() }, regenerable: false, title: ask, typed: true,
});

/** The key sets drawn from one list share when drawn again (DjScreen.kt variantKey): shelves.ts reads the same keys. */
export function variantKey(card: DjSetCard): string {
  switch (card.kind) {
    case 'TOP_ARTIST': return 'top-artist';
    case 'LOST_ARTIST': return 'lost-artist';
    case 'LOST_ALBUM': return 'lost-album';
    case 'DISCOVER_ARTIST': return 'discover-artist';
    case 'THEME_ARTIST': return 'theme-artist';
    case 'THEME_ALBUM': return 'theme-album';
    case 'THEME_DECADE': return 'theme-decade';
    case 'THEME_GENRE': return 'theme-genre';
    case 'TOP_ALBUM': return 'top-album';
    default: return card.id;
  }
}

interface SetsState {
  recent: SessionEntry[];
  saved: SessionEntry[];
  /** How many times each set was drawn again. */
  variants: Record<string, number>;
  started: (card: SessionEntry) => void;
  toggleSaved: (card: SessionEntry) => void;
  /** Draws a set again: [key] is the card's variantKey. */
  again: (key: string) => void;
  /** The session that is running now: the songs the DJ plays are written to it. Not kept. */
  current: SessionEntry | null;
  /** A song of the running session started: kept with it (DjSavedSets.recordPlayed). */
  playedSong: (track: Track) => void;
  /** The songs a session played, kept so it can be saved as a playlist. */
  played: (card: DjSetCard, songs: Track[]) => void;
}

export const useDjSets = create<SetsState>()(
  persist(
    (set) => ({
      recent: [],
      saved: [],
      variants: {},
      current: null,
      // A new session of a set starts its list of songs afresh: what it played is what it played this time.
      started: (card) =>
        set((s) => {
          const fresh = { ...card, tracks: [] as Track[] };
          return {
            current: fresh,
            recent: [fresh, ...s.recent.filter((c) => !sameSet(c, card))].slice(0, RECENT_MAX),
            saved: s.saved.map((c) => (sameSet(c, card) ? { ...c, tracks: [] as Track[] } : c)),
          };
        }),
      playedSong: (track) =>
        set((s) => {
          const now = s.current;
          if (!now || (now.tracks ?? []).some((t) => t.videoId === track.videoId)) return {};
          const tracks = [...(now.tracks ?? []), track].slice(-SESSION_SONGS_MAX);
          const keep = (list: SessionEntry[]) => list.map((c) => (sameSet(c, now) ? { ...c, tracks } : c));
          return { current: { ...now, tracks }, recent: keep(s.recent), saved: keep(s.saved) };
        }),
      toggleSaved: (card) =>
        set((s) => ({ saved: s.saved.some((c) => sameSet(c, card)) ? s.saved.filter((c) => !sameSet(c, card)) : [card, ...s.saved].slice(0, SAVED_MAX) })),
      again: (key) => set((s) => ({ variants: { ...s.variants, [key]: (s.variants[key] ?? 0) + 1 } })),
      played: (card, songs) =>
        set((s) => {
          const keep = (list: SessionEntry[]) => list.map((c) => (sameSet(c, card) ? { ...c, tracks: songs } : c));
          return { recent: keep(s.recent), saved: keep(s.saved) };
        }),
    }),
    { name: 'auden:dj:sets', partialize: ({ current: _current, ...kept }) => kept },
  ),
);
