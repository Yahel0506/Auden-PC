/** One cover of the Artists, Albums and Playlists grids, whichever side it comes from. */
export interface Tile {
  key: string;
  title: string;
  subtitle: string;
  thumbnail: string | null;
  round?: boolean;
  /** An address, or null when the tile opens something on this page. */
  to: string | null;
  onOpen?: () => void;
}

const norm = (title: string) => title.trim().toLowerCase();

/**
 * The account's items and the device's in one list, merged by title as mobile does (the account's entry stands for a
 * name both hold), then in title order.
 */
export function mergeByTitle(account: readonly Tile[], device: readonly Tile[]): Tile[] {
  const held = new Set(account.map((t) => norm(t.title)));
  return [...account, ...device.filter((t) => !held.has(norm(t.title)))].sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
  );
}
