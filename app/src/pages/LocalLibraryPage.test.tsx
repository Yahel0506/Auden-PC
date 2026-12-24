// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const useLibrary = vi.hoisted(() => vi.fn());
const deviceRow = { addedAt: 5, modifiedAt: 5 };
const song = (id: number, artist: string) => ({
  id, title: `Song ${id}`, artist, album: 'Album', albumArtist: null, genre: null, folder: 'Music', trackNumber: null, discNumber: null, year: null, durationMs: 1000,
  row: deviceRow, track: { videoId: `auden:local:${id}`, title: `Song ${id}`, artists: [{ name: artist, id: null }], album: null, durationSec: 1, explicit: false, thumbnail: null, index: null, plays: null },
});

vi.mock('@/data/music/queries', () => ({ useSignedIn: () => true, useLibrary }));
vi.mock('@/auden/playlists/store', async (original) => ({
  ...(await original<typeof import('@/auden/playlists/store')>()),
  useLocalAlbums: () => ({ data: [{ playlist: { id: 'local:playlist:roy', title: 'ROY', createdAt: 1, coverUrl: 'https://x/roy.jpg', sourceId: 'MPREb_x' }, count: 9, thumbnails: [], artist: 'Mora' }] }),
}));
vi.mock('@/auden/library/ui/data', () => ({ useLocalArt: () => new Map(), useLocalItems: () => ({ items: [song(1, 'Device Artist')], loading: false }) }));
vi.mock('@/auden/library/roots', () => {
  const state = { roots: [{ id: 'r', name: 'Music' }], access: {}, loaded: true };
  return { useRoots: (select: (s: typeof state) => unknown) => select(state), adoptPickedFiles: vi.fn(), addFolder: vi.fn(), fsaSupported: () => false, reconnect: vi.fn(), removeFolder: vi.fn() };
});
vi.mock('@/auden/library/scan/indexer', () => ({ scanRoot: vi.fn(), useScan: () => ({}) }));
vi.mock('@/auden/library/ui/DeviceStatus', () => ({ DeviceStatus: () => null, deviceButton: 'btn', deviceCard: 'card' }));

import LocalLibraryPage from './LocalLibraryPage';

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (section = 'artists') =>
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[`/library/${section}`]}>
        <Routes>
          <Route path="/library/:section" element={<LocalLibraryPage />} />
        </Routes>
      </MemoryRouter>,
    );
  });

it('shows the artists of this device and never asks a connected account for its own', () => {
  render();
  expect(host.textContent).toContain('Device Artist');
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(useLibrary).not.toHaveBeenCalled();
});

describe('Albums', () => {
  it('holds the albums saved to the library, each opening its own page', () => {
    render('albums');
    const saved = host.querySelector('a[href="/local/playlist/local%3Aplaylist%3Aroy"]');
    expect(saved?.textContent).toBe('ROYMora');
  });
});
