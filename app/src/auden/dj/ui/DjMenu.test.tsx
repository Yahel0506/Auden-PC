// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DjButton } from './DjMenu';
import { useDjMenu } from './menuState';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const open = async (holdScreen: boolean) => {
  await act(async () => root.render(createElement(DjButton, { holdScreen })));
  await act(async () => host.querySelector('button')!.click());
};

describe('the DJ button', () => {
  it('opens its menu over a song without bringing up the DJ screen', async () => {
    await open(false);
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    expect(useDjMenu.getState().open).toBe(false);
  });

  it('leaves the focus in its field, not on the first item', async () => {
    await open(false);
    expect(document.activeElement?.tagName).toBe('INPUT');
  });

  it('keeps the DJ screen up while its menu is open', async () => {
    await open(true);
    expect(useDjMenu.getState().open).toBe(true);
  });

  it('steers only by a song of the DJ’s: with none playing there is only the field and the stop', async () => {
    await open(false);
    expect(document.querySelectorAll('[role="menuitem"]')).toHaveLength(1);
  });
});
