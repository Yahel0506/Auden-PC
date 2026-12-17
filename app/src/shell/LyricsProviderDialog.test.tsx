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
vi.mock('@/lyrics/repository', () => ({ lookupLyrics: vi.fn(async () => null), forgetLyrics: () => {} }));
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
  it('lists the saved variants, with the one in use marked and the others one click away', async () => {
    await renderDialog();

    const saved = document.body.textContent ?? '';
    expect(saved).toContain('Saved lyrics');
    // The provider in use is marked, the other saved one offers "Use for this song".
    expect(saved).toContain('Current provider');
    expect(buttonsWith('Use for this song')).toHaveLength(1);
    // Saved for the song, so its provider row says so (and offers to remove it).
    expect(buttonsWith('BetterLyrics')[0]?.textContent).toContain('Downloaded');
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

  it('"Use for this song" on a saved variant makes it the song’s provider', async () => {
    await renderDialog();

    await act(async () => {
      buttonsWith('Use for this song')[0]!.click();
    });

    expect(setActiveProvider).toHaveBeenCalledWith('key-abc', 'better-lyrics');
  });

  it('"Reset to automatic" clears the song’s provider', async () => {
    await renderDialog();

    await act(async () => {
      buttonsWith('Reset to automatic')[0]!.click();
    });

    expect(setActiveProvider).toHaveBeenCalledWith('key-abc', null);
  });
});
