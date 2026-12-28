// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useProfile } from '@/auden/profile/store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { auth, open, connect } = vi.hoisted(() => ({
  auth: { browserSignedIn: false, connected: false, active: null as { name: string } | null },
  open: vi.fn(),
  connect: vi.fn(),
}));
vi.mock('@/extension/useYtAuth', () => ({ useYtAuth: () => ({ state: 'ready', auth: { ...auth } }), useSetConnected: () => ({ mutate: connect }), openYouTubeSignIn: open }));
vi.mock('@/extension/useSpotifyAuth', () => ({ useSpotifyAuth: () => ({ state: 'unavailable' }), useSetSpotifyConnected: () => ({ mutate: vi.fn() }), openSpotifySignIn: vi.fn() }));
vi.mock('@/extension/useExtension', () => ({ useExtension: () => ({ state: 'missing' }) }));
vi.mock('@/extension/useDiscord', () => ({ useDiscord: () => ({ state: 'unavailable' }) }));
const { AccountRows } = await import('./AccountSettingsPage');

let host: HTMLElement;
let root: Root;
const draw = () => act(async () => root.render(<MemoryRouter><AccountRows /></MemoryRouter>));
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === translateUi(label) || b.getAttribute('aria-label') === translateUi(label));
const press = (label: string) => act(async () => button(label)!.click());

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it('YouTube Music is connected from its row, and once it is the row opens its options', async () => {
  await draw();
  await press('acct.connect');
  expect(open).toHaveBeenCalledOnce();
  auth.browserSignedIn = true;
  await draw();
  await press('acct.connect');
  expect(connect).toHaveBeenCalledWith(true);
  Object.assign(auth, { connected: true, active: { name: 'Ana' } });
  await draw();
  expect(button('acct.connect')).toBeUndefined();
  expect(host.querySelector('a[href="/settings/youtube-music"]')?.textContent).toContain(translateUi('acct.connected'));
  expect(host.textContent).toContain('Ana');
});

const type = (value: string) =>
  act(async () => {
    const input = host.querySelector<HTMLInputElement>('input[maxlength]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

it('the profile is changed in its own card, and only what is saved is kept', async () => {
  await draw();
  await press('acct.edit');
  await type('Nobody');
  await press('ui.cancel');
  expect(useProfile.getState().name).toBe('');
  await press('acct.edit');
  await type(' Ana ');
  await press('acct.save');
  expect(useProfile.getState().name).toBe('Ana');
  expect(host.textContent).toContain('Ana');
  expect(host.querySelector('input[maxlength]')).toBeNull();
});
