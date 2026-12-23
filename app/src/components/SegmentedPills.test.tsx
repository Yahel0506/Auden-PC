// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { SegmentedPills } from './SegmentedPills';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Sample() {
  const [value, setValue] = useState('a');
  return <SegmentedPills label="Sample" value={value} options={['a', 'b', 'c'].map((v) => ({ value: v, label: v }))} onChange={setValue} />;
}

it('arrows choose within the group, wrap round, and take the focus along', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => root.render(<Sample />));
  const chosen = () => host.querySelector<HTMLElement>('[aria-checked="true"]')!;
  const press = (key: string) =>
    act(async () => {
      chosen().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await new Promise((done) => requestAnimationFrame(() => done(null)));
    });
  await press('ArrowRight');
  expect(chosen().textContent).toBe('b');
  expect(document.activeElement).toBe(chosen());
  await press('End');
  await press('ArrowRight');
  expect(chosen().textContent).toBe('a');
  expect(document.activeElement).toBe(chosen());
  await act(async () => root.unmount());
  host.remove();
});

it('takes the focus along even when the choice is marked later, as one kept in the address is', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => root.render(<SegmentedPills label="Late" value="a" options={['a', 'b'].map((v) => ({ value: v, label: v }))} onChange={() => {}} />));
  const [a, b] = Array.from(host.querySelectorAll<HTMLElement>('[role="radio"]'));
  act(() => void a!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })));
  expect(document.activeElement).toBe(b);
  await act(async () => root.unmount());
  host.remove();
});
