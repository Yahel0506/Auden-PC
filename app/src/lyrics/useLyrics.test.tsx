// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { QueryClientProvider } from '@tanstack/react-query';
import { IDBFactory } from 'fake-indexeddb';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import { startAudenQuerySync } from '@/auden/db/queries';
import { closeAudenDb } from '@/auden/db/schema';
import { removeVariant, saveVariant, setActiveProvider } from '@/auden/lyrics/store';
import { queryClient } from '@/lib/queryClient';
import { line } from './model';
import type { LyricsResult } from './repository';
import { writeTtml } from './ttml';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const player = create<{ nowPlaying: { videoId: string; title: string; artist: string; durationSec: number } | null; queue: unknown[]; index: number }>()(() => ({
  nowPlaying: { videoId: 'abcdefghijk', title: 'Song', artist: 'Artist', durationSec: 200 },
  queue: [],
  index: 0,
}));
vi.mock('@/state/player', () => ({ usePlayer: Object.assign((sel: (s: unknown) => unknown) => player(sel as never), { getState: () => player.getState() }) }));

const lookup = vi.fn();
vi.mock('./repository', async (original) => ({ ...(await original<typeof import('./repository')>()), lookupLyrics: (...args: unknown[]) => lookup(...args), forgetLyrics: () => {} }));
vi.mock('./http', () => ({ onGranted: () => {}, lyricsGet: async () => null, ungrantedOrigins: new Set(), onUngrantedChange: () => () => {} }));
vi.mock('@/playback/downloadedStore', () => ({ useDownloads: Object.assign((sel: (s: unknown) => unknown) => sel({ downloaded: {} }), { getState: () => ({ downloaded: {} }) }) }));

const beside = vi.fn();
vi.mock('@/auden/lyrics/own', async (original) => ({
  ...(await original<typeof import('@/auden/lyrics/own')>()),
  lyricsBeside: () => (beside.getMockImplementation() ? { rootId: 'root', path: 'Artist/Album/01 Song.lrc' } : null),
  readLyricsBeside: () => beside(),
}));

const { useLyrics, useLyricsUi } = await import('./useLyrics');

const lyrics = (source: LyricsResult['source'], text: string): LyricsResult => {
  const lines = [line(1000, text)];
  return { source, label: source, lines, ttml: writeTtml(lines), wordSynced: false, synced: true };
};

let root: Root;
let latest: ReturnType<typeof useLyrics>;
let stopSync: () => void;
let opened = false;
function Probe() {
  latest = useLyrics();
  return null;
}
/** The panel opens on the first call, over what the test saved before it: opened earlier, it could read the song before it was there. */
const settle = async () => {
  if (!opened) {
    opened = true;
    await act(async () => root.render(createElement(QueryClientProvider, { client: queryClient }, createElement(Probe))));
  }
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
};

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  lookup.mockReset();
  beside.mockReset();
  player.setState({ queue: [] });
  queryClient.clear();
  useLyricsUi.setState({ picked: {}, states: {} });
  stopSync = startAudenQuerySync();
  root = createRoot(document.createElement('div'));
  opened = false;
});
afterEach(async () => {
  await act(async () => root.unmount());
  stopSync();
  await closeAudenDb();
});

describe('useLyrics with saved lyrics', () => {
  it('asks the providers when nothing is saved', async () => {
    lookup.mockResolvedValue(lyrics('lrclib', 'from the network'));
    await settle();
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(latest.data?.lines[0]!.text).toBe('from the network');
    expect(latest.saved).toBe(false);
  });

  it('serves the song\'s chosen saved variant without asking anyone', async () => {
    await saveVariant('abcdefghijk', lyrics('kugou', 'saved offline'), { makeActive: true });
    lookup.mockResolvedValue(lyrics('lrclib', 'from the network'));
    await settle();
    expect(lookup).not.toHaveBeenCalled();
    expect(latest.data?.lines[0]!.text).toBe('saved offline');
    expect(latest).toMatchObject({ saved: true, chosen: 'kugou', songKey: 'abcdefghijk' });
  });

  it('shows a saved variant the moment it is saved, and goes back to the providers when it is deleted', async () => {
    lookup.mockResolvedValue(lyrics('lrclib', 'from the network'));
    await settle();
    expect(latest.saved).toBe(false);
    await act(async () => { await saveVariant('abcdefghijk', lyrics('kugou', 'kept'), { makeActive: true }); });
    await settle();
    expect(latest.data?.lines[0]!.text).toBe('kept');
    await act(async () => { await removeVariant('abcdefghijk', 'kugou'); });
    await settle();
    expect(latest.saved).toBe(false);
    expect(latest.data?.lines[0]!.text).toBe('from the network');
  });

  it('asks the remembered provider first, and the whole chain when it has nothing', async () => {
    await setActiveProvider('abcdefghijk', 'kugou');
    lookup.mockImplementation(async (_t: unknown, options: { only?: string }) => (options.only ? null : lyrics('lrclib', 'chain')));
    await settle();
    expect(lookup.mock.calls.map((c) => (c[1] as { only?: string }).only)).toEqual(['kugou', undefined]);
    expect(latest.data?.lines[0]!.text).toBe('chain');
    expect(latest.chosen).toBe('kugou');
  });

  it('keeps "Not on this provider" for one picked this session: no fallback', async () => {
    useLyricsUi.getState().pick('abcdefghijk', 'kugou');
    lookup.mockResolvedValue(null);
    await settle();
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(latest.data).toBeNull();
  });

  it('shows the best saved variant when nobody answers, and asks again once back online', async () => {
    await saveVariant('abcdefghijk', lyrics('lrclib', 'lower'), { makeActive: false });
    await saveVariant('abcdefghijk', lyrics('kugou', 'higher'), { makeActive: false });
    lookup.mockResolvedValue(null);
    await settle();
    expect(latest.data?.lines[0]!.text).toBe('higher');
    expect(latest.saved).toBe(true);
    lookup.mockResolvedValue(lyrics('lrclib', 'from the network'));
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await settle();
    expect(latest.data?.lines[0]!.text).toBe('from the network');
  });

  it('reports a failed lookup as an error, and a retry that works clears it', async () => {
    lookup.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(lyrics('lrclib', 'Back again'));
    useLyricsUi.setState({ picked: {}, states: {} });
    await settle();
    expect(latest.isError).toBe(true);
    expect(latest.data).toBeUndefined();
    await act(async () => { await queryClient.invalidateQueries({ queryKey: ['lyrics', 'abcdefghijk'] }); });
    await settle();
    expect(latest.isError).toBe(false);
    expect(latest.data?.lines[0]?.text).toBe('Back again');
  });
});

describe('useLyrics with a file beside the song', () => {
  const songWithFile = async () => {
    beside.mockImplementation(async () => lyrics('folder', 'from the folder'));
    lookup.mockResolvedValue(lyrics('lrclib', 'from the network'));
    await act(async () => player.setState({ queue: [{ track: { videoId: 'abcdefghijk' } }], index: 0 }));
    await settle();
  };

  it('shows it, also over what the phone set by itself when it downloaded the song', async () => {
    await setActiveProvider('abcdefghijk', null);
    await saveVariant('abcdefghijk', lyrics('kugou', 'the phone’s'), { makeActive: true });
    await songWithFile();
    expect(latest.data?.lines[0]!.text).toBe('from the folder');
    expect(latest).toMatchObject({ saved: true, chosen: 'folder' });
  });

  it('gives way to what the listener chose, now or before', async () => {
    await saveVariant('abcdefghijk', lyrics('own', 'mine'), { makeActive: true, chosen: true });
    await songWithFile();
    expect(latest.data?.lines[0]!.text).toBe('mine');
    expect(latest.chosen).toBe('own');
    await act(async () => useLyricsUi.getState().pick('abcdefghijk', 'folder'));
    await settle();
    expect(latest.data?.lines[0]!.text).toBe('from the folder');
    await act(async () => useLyricsUi.getState().pick('abcdefghijk', 'lrclib'));
    await settle();
    expect(latest.data?.lines[0]!.text).toBe('from the network');
  });

  it('goes on to the providers when the file has nothing in it', async () => {
    await songWithFile();
    beside.mockImplementation(async () => null);
    await act(async () => { await queryClient.invalidateQueries({ queryKey: ['lyrics-file'] }); });
    await settle();
    expect(latest.data?.lines[0]!.text).toBe('from the network');
  });
});
