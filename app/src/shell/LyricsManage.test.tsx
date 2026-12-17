// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  tracksAll: vi.fn(),
  listAllVariants: vi.fn(),
  listAllPrefs: vi.fn(),
  removeAllVariants: vi.fn(async () => undefined),
  removeVariant: vi.fn(async () => undefined),
  setActiveProvider: vi.fn(async () => undefined),
  startLyricsBatch: vi.fn(() => true),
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
vi.mock('@/auden/lyrics/key', () => ({ lyricsKeyFor: async (videoId: string) => videoId }));
vi.mock('@/auden/db/dao', () => ({ tracks: { all: mocks.tracksAll } }));
vi.mock('@/auden/lyrics/store', () => ({
  listAllVariants: mocks.listAllVariants,
  listAllPrefs: mocks.listAllPrefs,
  removeAllVariants: mocks.removeAllVariants,
  removeVariant: mocks.removeVariant,
  setActiveProvider: mocks.setActiveProvider,
  readPref: vi.fn(async () => ({ activeProvider: null, offsetMs: null })),
  saveVariant: vi.fn(async () => undefined),
  setSongOffset: vi.fn(async () => undefined),
}));
vi.mock('@/auden/lyrics/batch', () => ({
  LYRICS_BATCH_JOB_ID: 'lyrics-batch',
  startLyricsBatch: mocks.startLyricsBatch,
  keepExtras: vi.fn(),
}));

const { LyricsManage } = await import('./LyricsManage');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = {
  id: 1,
  videoId: 'vid1',
  localUri: null,
  title: 'Song One',
  artist: 'Artist',
  album: null,
  durationMs: 200_000,
  durationText: null,
};
const variant = (provider: string, content: string) => ({ songKey: 'vid1', provider, format: 'LRC', content, fetchedAt: 1_700_000_000_000 });
const LRC = '[00:01.00]hello\n[00:02.00]world';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  mocks.tracksAll.mockResolvedValue([row]);
  mocks.listAllVariants.mockResolvedValue([variant('LRCLIB', LRC), variant('BETTER_LYRICS', LRC)]);
  mocks.listAllPrefs.mockResolvedValue([{ songKey: 'vid1', activeProvider: 'LRCLIB', offsetMs: null }]);
  mocks.removeVariant.mockClear();
  mocks.removeAllVariants.mockClear();
  mocks.startLyricsBatch.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function renderScreen(onClose = () => {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <LyricsManage onClose={onClose} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Buttons whose text or accessible name includes [text], in the screen (rendered into the body). */
const buttonsWith = (text: string) =>
  Array.from(document.body.querySelectorAll('button')).filter((b) => (b.textContent ?? '').includes(text) || b.getAttribute('aria-label') === text);

/** The row of the saved list that shows [label]. */
const rowOf = (label: string) => Array.from(document.body.querySelectorAll('li')).find((li) => li.textContent?.includes(label))!;

describe('LyricsManage', () => {
  it('shows the saved lyrics of the library, the one in use marked and the others one click away', async () => {
    await renderScreen();

    const text = document.body.textContent ?? '';
    expect(text).toContain('Manage lyrics');
    // Two variants saved, with their size in KB.
    expect(text).toContain('2 saved lyrics');
    expect(text).toContain('KB');
    // The song's chosen provider is marked; the other one offers Use.
    expect(rowOf('LRCLIB').textContent).toContain('In use');
    expect(rowOf('BetterLyrics').textContent).toContain('Song One · Artist');
    expect(buttonsWith('Use')).toHaveLength(1);
  });

  it('"Use" makes a saved variant the song’s provider', async () => {
    await renderScreen();

    await act(async () => {
      buttonsWith('Use')[0]!.click();
    });

    expect(mocks.setActiveProvider).toHaveBeenCalledWith('vid1', 'better-lyrics');
  });

  it('"Delete" on one saved variant removes just that provider for the song', async () => {
    await renderScreen();

    await act(async () => {
      buttonsWith('Delete').find((b) => b.getAttribute('aria-label') === 'Delete')!.click();
    });

    expect(mocks.removeVariant).toHaveBeenCalledWith('vid1', 'BETTER_LYRICS');
  });

  it('"Export as LRC" downloads the variant as the song’s LRC, with the song’s tags and the file named for it', async () => {
    const created: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
      created.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });

    await renderScreen();
    await act(async () => {
      rowOf('LRCLIB').querySelector<HTMLButtonElement>('button[aria-label="Export as LRC"]')!.click();
    });

    expect(downloads).toEqual(['Artist - Song One.lrc']);
    const text = await created[0]!.text();
    expect(text).toContain('[ti:Song One]');
    expect(text).toContain('[ar:Artist]');
    expect(text).toContain('[00:01.00]hello');
    expect(text).toContain('[00:02.00]world');
  });

  it('"Delete all saved lyrics" asks first, then clears every saved variant', async () => {
    await renderScreen();

    await act(async () => {
      buttonsWith('Delete all saved lyrics')[0]!.click();
    });
    expect(document.body.textContent).toContain('This can’t be undone.');
    expect(mocks.removeAllVariants).not.toHaveBeenCalled();

    await act(async () => {
      buttonsWith('Delete all saved lyrics').at(-1)!.click();
    });
    expect(mocks.removeAllVariants).toHaveBeenCalledTimes(1);
  });

  it('"Get lyrics for the library" starts the batch over the library songs', async () => {
    await renderScreen();

    await act(async () => {
      buttonsWith('Get lyrics for the library')[0]!.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(mocks.startLyricsBatch).toHaveBeenCalledTimes(1);
    const [songs, title] = mocks.startLyricsBatch.mock.calls[0] as unknown as [Array<{ videoId: string; durationSec: number | null }>, string];
    expect(songs).toEqual([expect.objectContaining({ videoId: 'vid1', durationSec: 200 })]);
    expect(title).toBe('Library');
  });
});

describe('LyricsManage: a saved song that is not in the library', () => {
  it('says the song is not in the library, rather than showing its key', async () => {
    mocks.listAllVariants.mockResolvedValue([{ songKey: 'vid9', provider: 'LRCLIB', format: 'LRC', content: LRC, fetchedAt: 1_700_000_000_000 }]);
    mocks.listAllPrefs.mockResolvedValue([]);
    await renderScreen();
    expect(rowOf('LRCLIB').textContent).toContain('Song not in the library');
    expect(document.body.textContent).not.toContain('vid9');
  });
});
