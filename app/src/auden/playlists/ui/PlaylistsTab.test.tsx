// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistRow } from '@/auden/db/schema';
import { PlaylistsTab } from './PlaylistsTab';
import { useNewPlaylistFlow } from './newPlaylistFlow';

const { lists } = vi.hoisted(() => ({ lists: { data: [] as unknown[] } }));

vi.mock('../store', () => ({ useLocalPlaylists: () => lists }));
vi.mock('./cover', () => ({ useCoverOf: () => null }));
vi.mock('../actions', () => ({ importFiles: vi.fn(async () => 'local:playlist:x') }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const playlist = (id: string, title: string, extra: Partial<PlaylistRow> = {}) =>
  ({ id, title, sourceId: null, coverUrl: null, ...extra }) as PlaylistRow;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  lists.data = [];
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useNewPlaylistFlow.setState({ isOpen: false, start: 'root' });
});

const render = () =>
  act(() => {
    root.render(
      <MemoryRouter>
        <PlaylistsTab />
      </MemoryRouter>,
    );
  });
const buttons = () => [...document.querySelectorAll('button')];
const button = (label: string) => buttons().find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;
const click = (el: Element | null | undefined) => act(() => (el as HTMLElement).click());

describe('PlaylistsTab', () => {
  it('shows each playlist as a cover card with its song count, linking to the playlist', () => {
    lists.data = [
      { playlist: playlist('local:playlist:a', 'Road'), count: 1, thumbnails: [] },
      { playlist: playlist('local:playlist:b', 'Night', { sourceId: 'yt-1' }), count: 3, thumbnails: [] },
    ];
    render();
    const list = document.querySelector('ul[aria-label="Playlists"]');
    expect(list).not.toBeNull();
    expect(list?.className).toContain('grid-cols-[repeat(auto-fill,minmax(170px,1fr))]');
    const items = [...list!.querySelectorAll('li')];
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain('Road');
    expect(items[0]!.textContent).toContain('1 song');
    expect(items[1]!.textContent).toContain('3 songs');
    expect(items[1]!.textContent).toContain('saved copy');
    const links = [...list!.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('/local/playlist/local%3Aplaylist%3Aa');
    expect(links).toContain('/local/playlist/local%3Aplaylist%3Ab');
  });

  it('starts the new-playlist flow from the New Playlist button', () => {
    render();
    click(button('New Playlist'));
    expect(useNewPlaylistFlow.getState()).toMatchObject({ isOpen: true, start: 'root' });
  });

  it('opens the flow straight at the import step from the Import button', () => {
    render();
    click(button('Import…'));
    expect(useNewPlaylistFlow.getState()).toMatchObject({ isOpen: true, start: 'import' });
  });

  it('no longer has the search checkbox in its toolbar', () => {
    render();
    expect(document.querySelector('input[type=checkbox]')).toBeNull();
    expect(document.querySelector('input[type=file]')).toBeNull();
  });

  it('shows an empty state with its own New Playlist button when there are no playlists', () => {
    render();
    expect(document.querySelector('ul')).toBeNull();
    expect(document.body.textContent).toContain('No playlists yet.');
    const buttonsWithLabel = buttons().filter((b) => b.textContent?.trim() === 'New Playlist');
    expect(buttonsWithLabel).toHaveLength(2);
    click(buttonsWithLabel[1]);
    expect(useNewPlaylistFlow.getState()).toMatchObject({ isOpen: true, start: 'root' });
  });
});
