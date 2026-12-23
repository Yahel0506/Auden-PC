// @vitest-environment happy-dom
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { rowMenuButton, TRACK_MENU_OPEN, useRowContextMenu } from './useRowContextMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Rows() {
  useRowContextMenu();
  const [opened, setOpened] = useState('');
  const listen = (name: string) => (el: HTMLButtonElement | null) => {
    el?.addEventListener(TRACK_MENU_OPEN, (e) => setOpened(`${name}:${(e as CustomEvent<{ anchor: HTMLElement }>).detail.anchor.tagName}`));
  };
  return createElement(
    'div',
    null,
    createElement('output', { id: 'opened' }, opened),
    createElement('ul', { id: 'list' },
      createElement('li', { id: 'row-a', tabIndex: 0 }, createElement('span', { id: 'title-a' }, 'Song A'), createElement('a', { id: 'link-a', href: '/x' }, 'Artist'), createElement('input', { id: 'field-a' }), createElement('button', { 'data-track-menu': '', ref: listen('a') }, '…')),
      createElement('li', { id: 'row-b', tabIndex: 0 }, createElement('span', { id: 'title-b' }, 'Song B'), createElement('button', { 'data-track-menu': '', ref: listen('b') }, '…')),
    ),
  );
}

let host: HTMLDivElement;
let root: Root;
beforeEach(async () => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(Rows)));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const fire = (el: Element, init: EventInit = {}) => {
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...init });
  act(() => {
    el.dispatchEvent(event);
  });
  return event;
};
const opened = () => document.getElementById('opened')!.textContent;

describe('right click on a song row', () => {
  it("opens that row's menu, anchored on the row, and not the page's own", () => {
    const event = fire(document.getElementById('title-b')!);
    expect(opened()).toBe('b:LI');
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves links and text fields their own menu', () => {
    expect(fire(document.getElementById('link-a')!).defaultPrevented).toBe(false);
    expect(fire(document.getElementById('field-a')!).defaultPrevented).toBe(false);
    expect(opened()).toBe('');
  });

  it('does nothing outside a song row, and a list holding many is not a row', () => {
    expect(fire(document.getElementById('list')!).defaultPrevented).toBe(false);
    expect(rowMenuButton(document.getElementById('list'))).toBeNull();
    expect(opened()).toBe('');
  });

  it('the Menu key and Shift+F10 on a focused row do the same', () => {
    const row = document.getElementById('row-a')!;
    row.focus();
    const key = new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true });
    act(() => {
      row.dispatchEvent(key);
    });
    expect(opened()).toBe('a:LI');
    expect(key.defaultPrevented).toBe(true);
    const b = document.getElementById('row-b')!;
    b.focus();
    act(() => {
      b.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }));
    });
    expect(opened()).toBe('b:LI');
  });

  it('keeps the key for a text field', () => {
    const field = document.getElementById('field-a') as HTMLInputElement;
    field.focus();
    const key = new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true });
    act(() => {
      field.dispatchEvent(key);
    });
    expect(key.defaultPrevented).toBe(false);
  });
});
