// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockOpenExternal, mockDesktop } = vi.hoisted(() => {
  const openExternal = vi.fn();
  const desktop = {
    platform: 'win32',
    openExternal: (...args: unknown[]) => openExternal(...args),
  };
  return { mockOpenExternal: openExternal, mockDesktop: desktop };
});

vi.mock('@/desktop', async (original) => ({
  ...(await original<typeof import('@/desktop')>()),
  desktop: mockDesktop,
}));

import SettingsPage from './SettingsPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  mockOpenExternal.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const type = (text: string) => {
  const input = host.querySelector('input[aria-label="Search settings"]') as HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const show = () =>
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <SettingsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );

describe('SettingsPage', () => {
  it("lists the phone's pages in its order", () => {
    show();
    const card = [...host.querySelectorAll('section')].at(-1)!;
    expect([...card.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(
      ['playback', 'audio', 'dj', 'appearance', 'home', 'downloads', 'offline', 'backup', 'desktop'].map((id) => `/settings/${id}`),
    );
  });

  it("ends in the phone's credits, opened outside the app", () => {
    show();
    const footer = host.querySelector('footer')!;
    expect(footer.textContent).toMatch(/^Audenv\d+\.\d+/);
    expect([...footer.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['GitHub', 'Developer']);
    act(() => footer.querySelector('a')!.click());
    expect(mockOpenExternal).toHaveBeenCalledWith('https://github.com/Yahel0506/Auden-PC');
  });

  it('finds the rows themselves, whatever the accents, and says when nothing answers', async () => {
    show();
    type('Crossfáde');
    await vi.waitFor(async () => {
      await settle();
      expect(host.querySelector('input[type=range][aria-label="Crossfade"]')).not.toBeNull();
    });
    expect(host.querySelector('footer')).toBeNull();
    expect(host.textContent).not.toContain('Download Quality');
    type('zzzz');
    expect(host.querySelector('.settings-row')).toBeNull();
    expect(host.textContent).toContain('zzzz');
  });
});
