// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const controls = vi.hoisted(() => ({ minimize: vi.fn(), maximize: vi.fn(), close: vi.fn(), quit: vi.fn(), edit: vi.fn(), zoom: vi.fn() }));
const replay = vi.hoisted(() => ({ has: false }));
vi.mock('@/desktop', () => ({ desktop: { platform: 'linux', windowControls: controls } }));
vi.mock('@/auden/replay/ui/useReplaySummary', () => ({ useHasReplay: () => replay.has }));
window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;

const { TitleBar } = await import('./TitleBar');
const { t } = await import('@/auden/backup/ui/i18n');

let host: HTMLElement;
let root: Root;
const Path = () => <output>{useLocation().pathname}</output>;
beforeEach(() => {
  replay.has = false;
  Object.values(controls).forEach((f) => f.mockClear());
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root.render(<MemoryRouter initialEntries={['/home']}><input /><TitleBar /><Path /></MemoryRouter>));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text) || b.getAttribute('aria-label') === text)!;
const click = (text: string) => act(() => button(text).click());

it('has the six menus, and goes where an item says', () => {
  expect([...host.querySelectorAll('[role="menubar"] button')].map((b) => b.textContent)).toEqual(['file', 'edit', 'view', 'go', 'window', 'help'].map((k) => t(`menu.${k}`)));
  click(t('menu.file'));
  click(t('menu.settings'));
  expect(host.querySelector('output')!.textContent).toBe('/settings');
  expect(document.querySelector('[role="menu"]')).toBeNull();
});

it('has the window buttons', () => {
  click(t('menu.minimize'));
  click(t('menu.maximize'));
  click(t('ui.close'));
  expect([controls.minimize, controls.maximize, controls.close].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
});

it('Edit works on the field that was being typed in, and is off without one', () => {
  click(t('menu.edit'));
  expect(button(t('menu.paste')).disabled).toBe(true);
  act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  const field = host.querySelector('input')!;
  field.focus();
  click(t('menu.edit'));
  click(t('menu.paste'));
  expect(document.activeElement).toBe(field);
  expect(controls.edit).toHaveBeenCalledWith('paste');
});

it('does not offer Replay with nothing played', () => {
  click(t('menu.go'));
  expect(button(t('pc.replay'))).toBeUndefined();
});
