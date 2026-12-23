// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { t as translateUi } from '@/auden/backup/ui/i18n';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { auth, open } = vi.hoisted(() => ({ auth: { browserSignedIn: false, connected: false, active: null }, open: vi.fn() }));
vi.mock('@/extension/useYtAuth', () => ({ useYtAuth: () => ({ state: 'ready', auth: { ...auth } }), openYouTubeSignIn: open }));
vi.mock('@/extension/useExtension', () => ({ useExtension: () => ({ state: 'missing' }) }));
vi.mock('@/extension/useDiscord', () => ({ useDiscord: () => ({ state: 'unavailable' }) }));
vi.mock('./IntegrationSettings', () => ({ CanvasToggle: () => null, SpotifyIntegration: () => null }));
const { AccountRows } = await import('./AccountSettingsPage');

const signIn = async (press = false) => {
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><AccountRows /></MemoryRouter>));
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent === translateUi('pc.sign_in'));
  if (press) await act(async () => button?.click());
  await act(async () => root.unmount());
  return button !== undefined;
};

it('the YouTube Music row signs in while there is no session, and only then', async () => {
  expect(await signIn(true)).toBe(true);
  expect(open).toHaveBeenCalledOnce();
  auth.browserSignedIn = true;
  expect(await signIn()).toBe(false);
});
