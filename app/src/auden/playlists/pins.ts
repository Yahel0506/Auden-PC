import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// The phone's pinned playlists (AppSettings.togglePinnedPlaylist): a few kept at the top, in the order pinned.

export const MAX_PINNED = 6;

interface PinState {
  pinned: string[];
  /** False when it was not pinned and the pins are full: nothing is pushed out to make room. */
  toggle: (id: string) => boolean;
  /** Takes [id] out of the pins, if there. */
  unpin: (id: string) => void;
}

export const usePins = create<PinState>()(
  persist(
    (set, get) => ({
      pinned: [],
      toggle: (id) => {
        const { pinned } = get();
        if (pinned.includes(id)) set({ pinned: pinned.filter((p) => p !== id) });
        else if (pinned.length >= MAX_PINNED) return false;
        else set({ pinned: [...pinned, id] });
        return true;
      },
      unpin: (id) => {
        if (get().pinned.includes(id)) get().toggle(id);
      },
    }),
    { name: 'auden:playlists:pinned' },
  ),
);

/** The pinned ones first, in pin order; the rest as they came. */
export function pinnedFirst<T>(items: T[], idOf: (item: T) => string, pinned: string[]): T[] {
  const rank = (item: T) => {
    const at = pinned.indexOf(idOf(item));
    return at < 0 ? pinned.length : at;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}
