// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Menu, MenuItem, MenuSub } from './Menu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const close = vi.fn();
const pick = vi.fn();

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <Menu anchor={host} onClose={close} label="Song">
        <MenuItem onSelect={() => {}}>Play</MenuItem>
        <MenuSub label="Add to playlist">
          <MenuItem onSelect={pick}>Favourites</MenuItem>
        </MenuSub>
      </Menu>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

const row = () => document.querySelector<HTMLElement>('[aria-haspopup="menu"]')!;
const sub = () => document.querySelector<HTMLElement>('[role="menu"][aria-label="Add to playlist"]');
const key = (el: Element, name: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })));

it('opens beside its row and leaves the menu as it is, and what is in it can be picked', () => {
  act(() => row().click());
  expect(sub()).not.toBeNull();
  expect(document.body.textContent).toContain('Play');
  // A press inside the submenu is not a press outside the menu.
  act(() => void sub()!.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  expect(close).not.toHaveBeenCalled();
  act(() => sub()!.querySelector('button')!.click());
  expect(pick).toHaveBeenCalledOnce();
});

it('goes in with the right arrow and back with the left one', () => {
  key(row(), 'ArrowRight');
  expect(document.activeElement?.textContent).toBe('Favourites');
  key(document.activeElement!, 'ArrowLeft');
  expect(sub()).toBeNull();
  expect(document.activeElement).toBe(row());
  expect(close).not.toHaveBeenCalled();
});
