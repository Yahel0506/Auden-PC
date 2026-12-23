import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { MenuItemConstructorOptions } from 'electron';

/** What the desktop draws for its programs, for the page's title bar (app/src/shell/TitleBar.tsx) to go along with. */
export interface SystemChrome {
  /** The menus go to the desktop's own menu bar (Plasma's global menu), not in the window. */
  menuBar: boolean;
  /** The window's buttons at each end, in the desktop's order. */
  left: WindowButton[];
  right: WindowButton[];
}
export type WindowButton = 'close' | 'minimize' | 'maximize';

const USUAL: SystemChrome = { menuBar: false, left: [], right: ['minimize', 'maximize', 'close'] };
const KWIN_BUTTONS: Record<string, WindowButton> = { X: 'close', I: 'minimize', A: 'maximize' };

/** KWin's button order: a letter a button, others (menu, help, on all desktops) left out. Its own default is "HIAX" at the right. */
export function buttonsFrom(kwinrc: string): Pick<SystemChrome, 'left' | 'right'> {
  const section = kwinrc.split(/^\[/m).find((s) => s.startsWith('org.kde.kdecoration2]')) ?? '';
  const side = (key: string, usual: string) =>
    [...(new RegExp(`^${key}=(.*)$`, 'm').exec(section)?.[1] ?? usual)].flatMap((c) => KWIN_BUTTONS[c] ?? []);
  return { left: side('ButtonsOnLeft', 'MS'), right: side('ButtonsOnRight', 'HIAX') };
}

/**
 * Electron hands its menu to the desktop only as an X11 window, so a Wayland session needs --ozone-platform=x11 (the
 * launcher's, electron-builder.yml): the platform is chosen before this code runs.
 */
export function systemChrome(x11: boolean): SystemChrome {
  if (process.platform !== 'linux' || !/\bKDE\b/.test(process.env.XDG_CURRENT_DESKTOP ?? '')) return USUAL;
  let buttons: Pick<SystemChrome, 'left' | 'right'> = USUAL;
  try {
    buttons = buttonsFrom(readFileSync(join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'kwinrc'), 'utf8'));
  } catch {
    // Never changed: KWin has written no file.
  }
  // No close button at either end (all taken out, or an unknown layout): the usual ones, or the window could not be closed.
  if (![...buttons.left, ...buttons.right].includes('close')) buttons = USUAL;
  let menuBar = false;
  if (x11) {
    try {
      // Owned while a global menu is on a panel (or in the title bars).
      const answer = execFileSync('dbus-send', ['--session', '--print-reply=literal', '--dest=org.freedesktop.DBus', '/', 'org.freedesktop.DBus.NameHasOwner', 'string:com.canonical.AppMenu.Registrar'], { encoding: 'utf8', timeout: 1000, stdio: ['ignore', 'pipe', 'ignore'] });
      menuBar = answer.includes('true');
    } catch {
      // No bus: the menus stay in the window.
    }
  }
  return { menuBar, left: buttons.left, right: buttons.right };
}

/** "Ctrl+←" as Electron spells it. */
export const accelerator = (keys: string): string =>
  keys.replace('←', 'Left').replace('→', 'Right').replace(/\+\+$/, '+Plus');

/** The page's menus as Electron's. The page answers the keys itself, so they are only shown here. */
export function menuTemplate(menus: unknown, pick: (id: string) => void): MenuItemConstructorOptions[] {
  if (!Array.isArray(menus)) return [];
  return menus.map((menu) => ({
    label: String(menu?.label ?? ''),
    submenu: (Array.isArray(menu?.items) ? menu.items : []).map((item: Record<string, unknown> | null): MenuItemConstructorOptions => {
      if (!item) return { type: 'separator' };
      return {
        label: String(item.label),
        enabled: item.disabled !== true,
        ...(typeof item.checked === 'boolean' ? { type: 'checkbox' as const, checked: item.checked } : {}),
        ...(typeof item.keys === 'string' ? { accelerator: accelerator(item.keys), registerAccelerator: false } : {}),
        click: () => pick(String(item.id)),
      };
    }),
  }));
}
