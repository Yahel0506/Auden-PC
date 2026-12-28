// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { readPref, setSongOffset } = vi.hoisted(() => ({
  readPref: vi.fn(),
  setSongOffset: vi.fn(async () => undefined),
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
vi.mock('@/lyrics/repository', () => ({ lookupLyrics: vi.fn(async () => null), forgetLyrics: () => {} }));
vi.mock('@/auden/lyrics/batch', () => ({ keepExtras: vi.fn() }));
vi.mock('@/auden/lyrics/store', () => ({
  readPref,
  setSongOffset,
  listVariants: vi.fn(async () => []),
  setActiveProvider: vi.fn(async () => undefined),
  removeVariant: vi.fn(async () => undefined),
  saveVariant: vi.fn(async () => undefined),
}));

const { LyricsOffsetDialog } = await import('./LyricsOffsetDialog');
const { useLyricsSettings } = await import('@/lyrics/settings');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  useLyricsSettings.getState().setLyricsOffsetMs(0);
  readPref.mockResolvedValue({ activeProvider: null, offsetMs: null });
  setSongOffset.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = '';
});

async function renderDialog(songKey: string | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <LyricsOffsetDialog songKey={songKey} onClose={() => {}} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const step = (label: string) => document.body.querySelector<HTMLButtonElement>(`button[aria-label^="${label}"]`)!;
const readout = () => document.body.querySelector('[aria-live="polite"]')?.textContent;
const press = async (button: HTMLButtonElement) => {
  await act(async () => {
    button.click();
  });
};

describe('LyricsOffsetDialog', () => {
  it('steps the global offset in tenths and halves of a second, and the readout follows', async () => {
    await renderDialog(null);
    expect(readout()).toBe('0.0 s');

    await press(step('Increase lyrics offset 0.1'));
    expect(useLyricsSettings.getState().lyricsOffsetMs).toBe(100);
    expect(readout()).toBe('+0.1 s');

    await press(step('Decrease lyrics offset 0.5'));
    expect(useLyricsSettings.getState().lyricsOffsetMs).toBe(-400);
    expect(readout()).toBe('-0.4 s');

    await press(
      Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent === 'Reset')!,
    );
    expect(useLyricsSettings.getState().lyricsOffsetMs).toBe(0);
    expect(readout()).toBe('0.0 s');
  });

  it('moves a song’s own offset when "This song" is on, and leaves the global one alone', async () => {
    readPref.mockResolvedValue({ activeProvider: null, offsetMs: 300 });
    await renderDialog('key-abc');
    expect(readout()).toBe('+0.3 s');

    await press(step('Increase lyrics offset 0.5'));
    expect(setSongOffset).toHaveBeenCalledWith('key-abc', 800);
    expect(useLyricsSettings.getState().lyricsOffsetMs).toBe(0);
  });

  it('"All songs" clears the song’s own offset so it follows the global one', async () => {
    readPref.mockResolvedValue({ activeProvider: null, offsetMs: 300 });
    await renderDialog('key-abc');

    await press(
      Array.from(document.body.querySelectorAll('[role="radio"]')).find((b) => b.textContent === 'All songs') as HTMLButtonElement,
    );
    expect(setSongOffset).toHaveBeenCalledWith('key-abc', null);
  });
});
