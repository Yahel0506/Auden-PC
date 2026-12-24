// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { newTrack, tracks } from '../../db/dao';
import { closeAudenDb } from '../../db/schema';
import { useScan } from '../scan/indexer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const searchSongs = vi.hoisted(() => vi.fn(async () => []));
vi.mock('@/data/music/api', () => ({ searchSongs }));
vi.mock('./ReviewSheet', () => ({ ReviewSheet: () => null }));
import { DeviceStatus } from './DeviceStatus';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  searchSongs.mockClear();
});
afterEach(() => closeAudenDb());

it('looks files up on YouTube Music only when its button is pressed', async () => {
  await tracks.add(newTrack({ title: 'A', artist: 'B', localUri: 'auden-file://r/a.mp3', path: 'a.mp3' }));
  const host = document.createElement('div');
  const root = createRoot(host);
  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 60)));
  act(() => root.render(<QueryClientProvider client={new QueryClient()}><DeviceStatus /></QueryClientProvider>));
  // A scan ending is what used to start it.
  act(() => useScan.setState({ scanning: true }));
  act(() => useScan.setState({ scanning: false }));
  await settle();
  expect(searchSongs).not.toHaveBeenCalled();
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent === translateUi('local_library_page.identify'));
  expect(button).toBeTruthy();
  act(() => button!.click());
  await settle();
  expect(searchSongs).toHaveBeenCalled();
  act(() => root.unmount());
});
