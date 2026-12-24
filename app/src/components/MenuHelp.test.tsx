// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Menu, MenuHeader, MenuItem } from './Menu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('explains the menu only while the pointer is on its "?", and leaves the menu open', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const close = vi.fn();
  act(() =>
    root.render(
      <Menu anchor={host} onClose={close} label="Output">
        <MenuHeader help={{ label: 'Help', text: 'How devices meet' }}>Connect to a device</MenuHeader>
        <MenuItem onSelect={() => {}}>This computer</MenuItem>
      </Menu>,
    ),
  );
  const help = document.querySelector<HTMLElement>('[aria-label="Help"]')!;
  const card = () => document.querySelector('[role="tooltip"]');
  expect(help.previousSibling?.textContent).toBe('Connect to a device');
  expect(document.body.textContent).not.toContain('How devices meet');
  act(() => void help.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })));
  expect(card()?.textContent).toBe('How devices meet');
  act(() => void help.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body })));
  expect(card()).toBeNull();
  expect(close).not.toHaveBeenCalled();
  act(() => root.unmount());
});
