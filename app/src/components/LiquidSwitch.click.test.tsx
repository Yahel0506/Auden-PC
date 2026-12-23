// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiquidSwitch } from './LiquidSwitch';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
const changes = vi.fn();
function Host() {
  const [on, setOn] = useState(false);
  return <LiquidSwitch label="Offline" checked={on} onChange={(v) => (changes(v), setOn(v))} />;
}
beforeEach(() => {
  changes.mockClear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('one click on the drawing turns it, once', () => {
  act(() => root.render(<Host />));
  const drawing = host.querySelector<HTMLElement>('input')!.parentElement!;
  act(() => drawing.click());
  expect(changes.mock.calls).toEqual([[true]]);
  act(() => drawing.click());
  expect(changes.mock.calls).toEqual([[true], [false]]);
});
