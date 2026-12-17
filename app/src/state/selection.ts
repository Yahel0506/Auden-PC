import { create } from 'zustand';
import type { Track } from '@/data/music/types';

/**
 * What the page a selection was made on can do to its songs beyond the shared actions (the bar's
 * Remove from playlist). Set by that page, cleared when it leaves.
 */
export interface SelectionContext {
  /** Takes the picked songs off the playlist the page shows. The page maps them to its own entries. */
  removeFromPlaylist?: (tracks: Track[]) => void;
}

interface SelectionState {
  /** Whether the list is in selection mode (checkboxes, the floating bar). */
  selecting: boolean;
  /** Picked songs by videoId, each kept whole, in pick order. */
  picked: Map<string, Track>;
  /** How many songs are picked. */
  count: number;
  /** The last song toggled: where a shift-click range starts. */
  anchor: string | null;
  /** The list on screen, in its order, as the list last offered it while selecting. */
  listTracks: Track[];
  selectionContext: SelectionContext | null;

  /** Opens the selection, on [track] when it was started from one. */
  enter: (track?: Track) => void;
  toggle: (track: Track) => void;
  selectAll: (tracks: Track[]) => void;
  /** Unpicks [tracks] and stays open. */
  deselect: (tracks: Track[]) => void;
  /** Unpicks everything and stays open, for another pick. */
  clear: () => void;
  /** Leaves selection mode and unpicks everything. */
  exit: () => void;
  /** The list on screen offers its tracks, so the picks can be put back in its order. */
  offer: (tracks: Track[]) => void;
  setContext: (context: SelectionContext | null) => void;
  /** The picked songs in the order of [listTracks]; any no longer on it follow, in pick order. */
  ordered: (listTracks: Track[]) => Track[];
}

function withPicked(picked: Map<string, Track>, anchor: string | null) {
  return { picked, count: picked.size, anchor };
}

export const useSelection = create<SelectionState>()((set, get) => ({
  selecting: false,
  picked: new Map(),
  count: 0,
  anchor: null,
  listTracks: [],
  selectionContext: null,

  enter(track) {
    const picked = new Map(get().picked);
    if (track) picked.set(track.videoId, track);
    set({ selecting: true, ...withPicked(picked, track ? track.videoId : get().anchor) });
  },

  toggle(track) {
    const picked = new Map(get().picked);
    if (picked.has(track.videoId)) picked.delete(track.videoId);
    else picked.set(track.videoId, track);
    set({ selecting: true, ...withPicked(picked, track.videoId) });
  },

  selectAll(tracks) {
    const picked = new Map(get().picked);
    for (const track of tracks) picked.set(track.videoId, track);
    set({ selecting: true, ...withPicked(picked, get().anchor) });
  },

  deselect(tracks) {
    const picked = new Map(get().picked);
    for (const track of tracks) picked.delete(track.videoId);
    set(withPicked(picked, get().anchor));
  },

  clear() {
    set(withPicked(new Map(), null));
  },

  exit() {
    set({ selecting: false, ...withPicked(new Map(), null), listTracks: [] });
  },

  offer(tracks) {
    set({ listTracks: tracks });
  },

  setContext(selectionContext) {
    set({ selectionContext });
  },

  ordered(listTracks) {
    const { picked } = get();
    const seen = new Set<string>();
    const inList: Track[] = [];
    for (const track of listTracks) {
      const kept = picked.get(track.videoId);
      if (kept && !seen.has(track.videoId)) {
        seen.add(track.videoId);
        inList.push(kept);
      }
    }
    const rest = [...picked.values()].filter((track) => !seen.has(track.videoId));
    return [...inList, ...rest];
  },
}));
