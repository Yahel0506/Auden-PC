/** One cover of the Artists, Albums and Playlists grids, whichever side it comes from. */
export interface Tile {
  key: string;
  title: string;
  subtitle: string;
  thumbnail: string | null;
  /** When it was added or last changed (LibraryOrder's addedAt); absent when unknown. */
  addedAt?: number;
  round?: boolean;
  /** An address, or null when the tile opens something on this page. */
  to: string | null;
  onOpen?: () => void;
}

const norm = (title: string) => title.trim().toLowerCase();

/**
 * The account's items and the device's in one list, merged by title as mobile does (the account's entry stands for a
 * name both hold), then LibraryOrder: newest first by `addedAt`, what has no date after every dated one, the rest
 * keeping the order they came in.
 */
export function mergeByTitle(account: readonly Tile[], device: readonly Tile[]): Tile[] {
  const held = new Set(account.map((t) => norm(t.title)));
  const all = [...account, ...device.filter((t) => !held.has(norm(t.title)))];
  return all
    .map((tile, position) => ({ tile, position }))
    .sort((a, b) => (b.tile.addedAt ?? 0) - (a.tile.addedAt ?? 0) || a.position - b.position)
    .map((e) => e.tile);
}
