// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { state, config } = vi.hoisted(() => ({
  state: { browserSignedIn: false, connected: false },
  config: { desktop: true },
}));
vi.mock('@/config', () => ({ config }));
vi.mock('@/extension/useYtAuth', () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  return {
    YT_SIGN_IN_URL: 'https://accounts.google.com/ServiceLogin',
    useYtAuth: () => ({ state: 'ready', auth: { ...state, active: null, accounts: [], problem: null } }),
    useSelectChannel: mutation,
    useSetConnected: mutation,
    useRefreshYtAuth: mutation,
  };
});
const { AccountButton } = await import('./AccountButton');

const render = async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () => root.render(<AccountButton />));
  const found = { signIn: host.querySelector('a[href*="accounts.google.com"]') !== null, buttons: host.querySelectorAll('button').length };
  await act(async () => root.unmount());
  return found;
};

it('has no Google sign-in button in the desktop sidebar, and keeps it on the web', async () => {
  config.desktop = true;
  expect(await render()).toEqual({ signIn: false, buttons: 0 });
  config.desktop = false;
  expect((await render()).signIn).toBe(true);
});

it('keeps the controls of someone already signed in to Google', async () => {
  config.desktop = true;
  Object.assign(state, { browserSignedIn: true, connected: false });
  expect((await render()).buttons).toBe(1);
  Object.assign(state, { connected: true });
  expect((await render()).buttons).toBe(1);
});
