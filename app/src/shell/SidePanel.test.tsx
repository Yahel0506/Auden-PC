// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('./UpNext', () => ({ UpNext: () => null }));
vi.mock('./LyricsPanel', () => ({ LyricsPanel: () => null }));
window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { SidePanel } = await import('./SidePanel');
const { useUi } = await import('@/state/ui');

let root: Root;
let host: HTMLElement;
beforeEach(async () => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(<SidePanel />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useUi.setState({ sidePanel: null, fullScreen: false });
});
const marked = () => document.documentElement.hasAttribute('data-side-panel');

it('marks the root while the panel is open, so the page can narrow for it', async () => {
  expect(marked()).toBe(false);
  await act(async () => useUi.getState().toggleSidePanel('up-next'));
  expect(marked()).toBe(true);
  await act(async () => useUi.getState().closeSidePanel());
  expect(marked()).toBe(false);
});

it('keeps the page narrowed under the full-screen player, where the panel itself is hidden', async () => {
  await act(async () => useUi.setState({ sidePanel: 'up-next', fullScreen: true }));
  expect(host.querySelector('aside')).toBeNull();
  expect(marked()).toBe(true);
});

it('stays while it slides out, out of reach, with the page already opening up', async () => {
  await act(async () => useUi.getState().toggleSidePanel('up-next'));
  await act(async () => useUi.getState().closeSidePanel());
  expect(host.querySelector('aside')!.hasAttribute('inert')).toBe(true);
  await act(async () => new Promise((r) => setTimeout(r, 350)));
  expect(host.querySelector('aside')).toBeNull();
});
