import { expect, it, vi } from 'vitest';
import { accelerator, buttonsFrom, menuTemplate } from './systemChrome';

it('follows the button order KWin is set to', () => {
  expect(buttonsFrom('[Xwayland]\nScale=1\n\n[org.kde.kdecoration2]\nButtonsOnLeft=XIA\nButtonsOnRight=\nlibrary=x\n\n[Other]\nButtonsOnRight=X\n')).toEqual({ left: ['close', 'minimize', 'maximize'], right: [] });
  expect(buttonsFrom('')).toEqual({ left: [], right: ['minimize', 'maximize', 'close'] });
});

it('spells the keys as Electron does', () => {
  expect(['Ctrl++', 'Ctrl+-', 'Alt+←', 'Ctrl+Shift+Z', 'F11'].map(accelerator)).toEqual(['Ctrl+Plus', 'Ctrl+-', 'Alt+Left', 'Ctrl+Shift+Z', 'F11']);
});

it('builds the menus, and tells which item was picked', () => {
  const pick = vi.fn();
  const [menu] = menuTemplate([{ label: 'View', items: [{ id: 'lyrics', label: 'Lyrics', keys: 'L', checked: true }, null, { id: 'player', label: 'Player', disabled: true }] }], pick);
  const items = menu!.submenu as Array<{ click?: () => void }>;
  expect(items).toMatchObject([{ type: 'checkbox', checked: true, accelerator: 'L', registerAccelerator: false }, { type: 'separator' }, { enabled: false }]);
  items[0]!.click!();
  expect(pick).toHaveBeenCalledWith('lyrics');
  expect(menuTemplate('nonsense', pick)).toEqual([]);
});
