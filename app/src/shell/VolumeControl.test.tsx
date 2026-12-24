// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePlayer } from '@/state/player';
import { VolumeControl } from './VolumeControl';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
const barClick = vi.fn();
beforeEach(() => {
  barClick.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = (open: boolean) => act(() => root.render(<div onClick={barClick}><VolumeControl open={open} onOpen={() => {}} className="" /></div>));

it('the level is a vertical slider, out of reach of the keyboard until it is open', () => {
  render(false);
  const slider = host.querySelector('input')!;
  expect(slider.getAttribute('aria-orientation')).toBe('vertical');
  expect(slider.tabIndex).toBe(-1);
  render(true);
  expect(host.querySelector('input')!.tabIndex).toBe(0);
});

it('a click on the bubble does not reach the bar, which would open the full screen; the speaker still mutes', () => {
  render(true);
  act(() => host.querySelector<HTMLElement>('.glass-menu')!.click());
  expect(barClick).not.toHaveBeenCalled();
  const muted = usePlayer.getState().muted;
  act(() => host.querySelector('button')!.click());
  expect(usePlayer.getState().muted).toBe(!muted);
});

it('pressing the edge of the bubble keeps the focus where it was', () => {
  render(true);
  const press = (el: Element) => {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    act(() => void el.dispatchEvent(event));
    return event.defaultPrevented;
  };
  expect(press(host.querySelector('.glass-menu')!)).toBe(true);
  expect(press(host.querySelector('input')!)).toBe(false);
});
