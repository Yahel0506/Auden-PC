// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MAX_PINNED, usePins } from '../pins';
import { PinMenuItem } from './PinMenuItem';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  usePins.setState({ pinned: [] });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('pins, unpins, and keeps the pins as they are when full', () => {
  const done = vi.fn();
  act(() => root.render(<PinMenuItem id="a" onDone={done} />));
  const click = () => act(() => host.querySelector<HTMLElement>('[role="menuitem"]')!.click());
  click();
  expect(usePins.getState().pinned).toEqual(['a']);
  click();
  expect(usePins.getState().pinned).toEqual([]);
  const full = Array.from({ length: MAX_PINNED }, (_, i) => `p${i}`);
  act(() => usePins.setState({ pinned: full }));
  click();
  expect(usePins.getState().pinned).toEqual(full);
  expect(done).toHaveBeenCalledTimes(3);
});
