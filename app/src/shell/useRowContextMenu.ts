import { useEffect } from 'react';

/** The event a song row's "…" button listens for: open its menu at a point of the row. */
export const TRACK_MENU_OPEN = 'track-menu-open';

/** Taller than a song tile: not a row. */
const MAX_ROW_HEIGHT = 280;

const NATIVE = 'a[href], input, textarea, select, [contenteditable=""], [contenteditable="true"], video, [role="menu"], [role="dialog"]';

/**
 * The "…" button of the song row that [from] is in: the nearest ancestor holding exactly one, so a list (which holds
 * many) is never taken for a row. Null where there is no song row.
 */
export function rowMenuButton(from: Element | null): { button: HTMLElement; row: HTMLElement } | null {
  for (let el = from; el && el !== document.body; el = el.parentElement) {
    const buttons = el.querySelectorAll<HTMLElement>('[data-track-menu]');
    if (buttons.length > 1) return null;
    if (buttons.length === 1) {
      // A row or a tile is short; a page, or the player, that happens to hold one song is not a row.
      if (el.closest('[data-full-screen], [data-player-pill]') || el.getBoundingClientRect().height > MAX_ROW_HEIGHT) return null;
      return { button: buttons[0]!, row: el as HTMLElement };
    }
  }
  return null;
}

/** The keyboard has no pointer: the menu opens from the middle of the row's start. */
function middleOf(row: HTMLElement): { x: number; y: number } {
  const r = row.getBoundingClientRect();
  return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2 };
}

function open(from: Element | null, at?: { x: number; y: number }): boolean {
  const hit = rowMenuButton(from);
  if (!hit) return false;
  hit.button.dispatchEvent(new CustomEvent(TRACK_MENU_OPEN, { detail: { anchor: hit.row, at: at ?? middleOf(hit.row) } }));
  return true;
}

/**
 * Right click (and the Menu key / Shift+F10, which browsers turn into the same event) on a song row opens that song's
 * menu, as it already does in the queue. Text fields, links, video and open menus keep the browser's own menu.
 * Mount once.
 */
export function useRowContextMenu(): void {
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(NATIVE)) return;
      // The Menu key also arrives here, with no pointer behind it (button -1 or no coordinates).
      const pointer = event.button === 2 || event.clientX > 0 || event.clientY > 0;
      if (open(target, pointer ? { x: event.clientX, y: event.clientY } : undefined)) event.preventDefault();
    };
    // Where the browser does not turn the key into a context menu event itself.
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
      const target = document.activeElement;
      if (!target || target === document.body || target.closest(NATIVE)) return;
      if (open(target)) event.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
}
