// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LyricsTrack } from '@/lyrics/repository';

const { setActiveProvider, listVariants } = vi.hoisted(() => ({
  setActiveProvider: vi.fn(async () => undefined),
  listVariants: vi.fn(),
}));

vi.mock('@/state/player', () => {
  const state = { nowPlaying: null, queue: [], index: 0 };
  return { usePlayer: Object.assign((sel: (s: unknown) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock('@/playback/downloadedStore', () => ({
  useDownloads: Object.assign((sel: (s: unknown) => unknown) => sel({ downloaded: {} }), { getState: () => ({ downloaded: {} }) }),
}));
vi.mock('@/lyrics/http', () => ({
  onGranted: () => () => {},
  onUngrantedChange: () => () => {},
  ungrantedOrigins: new Set(),
  lyricsGet: async () => null,
}));
vi.mock('@/lyrics/repository', async (original) => ({ ...(await original<typeof import('@/lyrics/repository')>()), lookupLyrics: vi.fn(async () => null), forgetLyrics: () => {} }));
vi.mock('@/auden/lyrics/key', () => ({ lyricsKeyFor: async (videoId: string) => `key-${videoId}` }));
vi.mock('@/auden/lyrics/batch', () => ({ keepExtras: vi.fn() }));
vi.mock('@/auden/lyrics/store', () => ({
  listVariants,
  readPref: vi.fn(async () => ({ activeProvider: null, offsetMs: null })),
  setActiveProvider,
  removeVariant: vi.fn(async () => undefined),
  saveVariant: vi.fn(async () => undefined),
  setSongOffset: vi.fn(async () => undefined),
}));

const { LyricsProviderDialog } = await import('./LyricsProviderDialog');
const { useLyricsSettings } = await import('@/lyrics/settings');
const { useReturnFocus } = await import('./useReturnFocus');
const { createElement } = await import('react');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const track: LyricsTrack = { videoId: 'abc', title: 'Song', artist: 'Artist', durationMs: 200_000, album: null };
const variant = (provider: string) => ({ songKey: 'key-abc', provider, format: 'LRC', content: '[00:01.00]hi', fetchedAt: 1 });

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  useLyricsSettings.getState().reset();
  listVariants.mockResolvedValue([variant('LRCLIB'), variant('BETTER_LYRICS')]);
  setActiveProvider.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = '';
});

async function renderDialog(onClose = () => {}, chosen: 'lrclib' | null = 'lrclib') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <LyricsProviderDialog videoId="abc" songKey="key-abc" track={track} chosen={chosen} result={null} saved={false} onClose={onClose} />
      </QueryClientProvider>,
    );
  });
  // The saved variants arrive from the store.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** The buttons whose text includes [text], in the dialog (which is rendered into the body). */
const buttonsWith = (text: string) =>
  Array.from(document.body.querySelectorAll('button')).filter((b) => b.textContent?.includes(text));

describe('LyricsProviderDialog', () => {
  it('marks the one in use, and the ones whose lyrics are kept for the song', async () => {
    await renderDialog();
    const radio = (text: string) => [...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent?.includes(text));
    expect(radio('LRCLIB')?.getAttribute('aria-checked')).toBe('true');
    expect(radio('LRCLIB')?.textContent).toContain('Current provider');
    expect(radio('BetterLyrics')?.getAttribute('aria-checked')).toBe('false');
    expect(radio('BetterLyrics')?.textContent).toContain('Downloaded');
    expect(document.body.querySelector('button[aria-label="Remove download: BetterLyrics"]')).not.toBeNull();
  });

  it('choosing a provider from the list sets it in the preference store for the song', async () => {
    const onClose = vi.fn();
    await renderDialog(onClose);

    await act(async () => {
      buttonsWith('BetterLyrics')[0]!.click();
    });

    expect(setActiveProvider).toHaveBeenCalledWith('key-abc', 'better-lyrics');
    expect(onClose).toHaveBeenCalled();
  });

  it('takes a file of the listener’s own words and keeps it with the song, over a favourite', async () => {
    const { saveVariant } = await import('@/auden/lyrics/store');
    useLyricsSettings.getState().setFavorite('key-abc', 'lrclib');
    const onClose = vi.fn();
    await renderDialog(onClose);
    const input = document.body.querySelector<HTMLInputElement>('input[type="file"]')!;
    const choose = async (name: string, text: string) => {
      Object.defineProperty(input, 'files', { configurable: true, value: [new File([text], name)] });
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 20));
      });
    };
    await choose('empty.lrc', '[ti:Song]');
    expect(document.body.textContent).toContain('There are no lyrics to read in “empty.lrc”.');
    expect(onClose).not.toHaveBeenCalled();
    await choose('mine.lrc', '[00:01.00]My line');
    expect(saveVariant).toHaveBeenCalledWith('key-abc', expect.objectContaining({ source: 'own', synced: true }), { makeActive: true, chosen: true });
    expect(setActiveProvider).toHaveBeenCalledWith('key-abc', 'own');
    expect(useLyricsSettings.getState().favorites).toEqual({});
    expect(onClose).toHaveBeenCalled();
  });

  it('the star keeps the provider in use as the song\u2019s favourite, and takes it off', async () => {
    await renderDialog();
    await act(async () => buttonsWith('Set as favorite')[0]!.click());
    expect(useLyricsSettings.getState().favorites).toEqual({ 'key-abc': 'lrclib' });
    expect(document.body.querySelector('[role="img"][aria-label]')).not.toBeNull();
    await act(async () => buttonsWith('Remove favorite')[0]!.click());
    expect(useLyricsSettings.getState().favorites).toEqual({});
  });

  it('"Reset to automatic" clears the song’s provider', async () => {
    await renderDialog();

    await act(async () => {
      buttonsWith('Reset to automatic')[0]!.click();
    });

    expect(setActiveProvider).toHaveBeenCalledWith('key-abc', null);
  });
});

describe('focus after the dialog closes', () => {
  function Opener() {
    const [open, setOpen] = useReturnFocus();
    return createElement(
      QueryClientProvider,
      { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
      createElement('button', { id: 'opener', onClick: () => setOpen(true) }, 'Choose'),
      open && createElement(LyricsProviderDialog, { videoId: 'abc', songKey: 'key-abc', track, chosen: 'lrclib', result: null, saved: false, onClose: () => setOpen(false) }),
    );
  }
  const frame = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
  async function openIt() {
    await act(async () => root.render(createElement(Opener)));
    const button = document.getElementById('opener') as HTMLButtonElement;
    button.focus();
    await act(async () => button.click());
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(buttonsWith('BetterLyrics').length).toBeGreaterThan(0);
    // The dialog takes focus off the button, as a real one does.
    (document.body.querySelector('[role="dialog"] button') as HTMLElement | null)?.focus();
    return button;
  }

  it('gives focus back to the button after Escape', async () => {
    const button = await openIt();
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    await frame();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('gives focus back to the button after a provider is picked', async () => {
    const button = await openIt();
    await act(async () => { buttonsWith('BetterLyrics')[0]!.click(); });
    await frame();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
