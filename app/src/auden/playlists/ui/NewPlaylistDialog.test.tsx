// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewPlaylistDialog } from './NewPlaylistDialog';
import { spotifyPlaylistIdOf, useNewPlaylistFlow, youTubeMusicLinkBrowseId } from './newPlaylistFlow';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => navigate,
}));

vi.mock('../actions', () => ({
  newPlaylist: vi.fn(async () => 'local:playlist:p1'),
  importFiles: vi.fn(async () => 'local:playlist:f1'),
  saveSpotifyToDevice: vi.fn(async () => ({
    playlistId: 'local:playlist:s1',
    created: true,
    added: 2,
    removed: 0,
    name: 'Mix',
    unmatched: 1,
    matched: 2,
    missing: ['Lost Song · Someone'],
  })),
  saveYouTubeToDevice: vi.fn(async () => ({ playlistId: 'local:playlist:y1', created: true, added: 3, removed: 0, name: 'Album', unmatched: 0 })),
}));
vi.mock('../store', () => ({ setPlaylistDetails: vi.fn(async () => true) }));
vi.mock('@/data/spotify/api', () => ({ fetchSpotifyPlaylistInfo: vi.fn(async () => ({ name: 'Mix', imageUrl: null })) }));
vi.mock('@/data/music/queries', () => ({ useSignedIn: () => false, useLibraryPlaylists: () => ({ data: [] }) }));
vi.mock('@/state/toast', () => ({ toast: vi.fn() }));

import { importFiles, newPlaylist, saveSpotifyToDevice, saveYouTubeToDevice } from '../actions';
import { setPlaylistDetails } from '../store';
import { toast } from '@/state/toast';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.clearAllMocks();
  navigate.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useNewPlaylistFlow.setState({ isOpen: false });
});

/** Opens the flow and renders the mounted dialog, as the app shell does. */
const openFlow = () => {
  useNewPlaylistFlow.getState().open();
  act(() => root.render(<NewPlaylistDialog />));
};
const buttons = () => [...document.querySelectorAll('button')];
/** A card (or any button) whose text contains [label]. */
const card = (label: string) => buttons().find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;
/** A button whose whole text is [label]. */
const button = (label: string) => buttons().find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const heading = () => document.querySelector('h2')?.textContent;
const field = (placeholder: string) => document.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)!;
const click = (el: Element | null | undefined) => act(() => (el as HTMLElement).click());
const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
/** Lets the awaited saves and reads settle, then redraws. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe('NewPlaylistDialog', () => {
  it('walks through the steps and back again', () => {
    openFlow();
    expect(heading()).toBe('New playlist');
    click(card('Import a playlist'));
    expect(heading()).toBe('Import from');
    click(card('Spotify'));
    expect(heading()).toBe('Save the import to');
    click(button('Continue'));
    expect(heading()).toBe('Import a playlist from a link');
    click(document.querySelector<HTMLButtonElement>('button[aria-label="Back"]'));
    expect(heading()).toBe('Save the import to');
    click(document.querySelector<HTMLButtonElement>('button[aria-label="Back"]'));
    expect(heading()).toBe('Import from');
    click(document.querySelector<HTMLButtonElement>('button[aria-label="Back"]'));
    expect(heading()).toBe('New playlist');
  });

  it('creates a playlist with its name and description, then opens it', async () => {
    openFlow();
    click(card('Create a new playlist'));
    type(field('Playlist name'), 'Road');
    type(field('Description (optional)'), 'For the drive');
    click(button('Create playlist'));
    await settle();
    expect(newPlaylist).toHaveBeenCalledWith([], 'Road');
    expect(setPlaylistDetails).toHaveBeenCalledWith('local:playlist:p1', { title: 'Road', note: 'For the drive' });
    expect(navigate).toHaveBeenCalledWith('/local/playlist/local%3Aplaylist%3Ap1');
    expect(useNewPlaylistFlow.getState().isOpen).toBe(false);
  });

  it('imports a dropped-in file through importFiles and opens the result', async () => {
    openFlow();
    click(card('Import a playlist'));
    click(card('Playlist file'));
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(input.multiple).toBe(true);
    const picker = vi.spyOn(input, 'click');
    click(button('Choose files…'));
    expect(picker).toHaveBeenCalledTimes(1);
    const file = new File(['#EXTM3U'], 'road.m3u8', { type: 'audio/x-mpegurl' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
    await settle();
    expect(importFiles).toHaveBeenCalledWith([file], { online: false });
    expect(navigate).toHaveBeenCalledWith('/local/playlist/local%3Aplaylist%3Af1');
  });

  it('shows the invalid-link error for text that is no Spotify playlist link', async () => {
    openFlow();
    click(card('Import a playlist'));
    click(card('Spotify'));
    click(button('Continue'));
    type(field('Spotify link…'), 'not a playlist');
    click(button('Import'));
    const alert = document.querySelector('[role=alert]');
    expect(alert?.textContent).toBe("That isn't a Spotify playlist link.");
    expect(saveSpotifyToDevice).not.toHaveBeenCalled();
  });

  it('saves a pasted Spotify link by its playlist id, then lists the songs that did not match', async () => {
    openFlow();
    click(card('Import a playlist'));
    click(card('Spotify'));
    click(button('Continue'));
    type(field('Spotify link…'), 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc');
    click(button('Import'));
    await settle();
    expect(saveSpotifyToDevice).toHaveBeenCalledWith('37i9dQZF1DXcBWIGoYBM5M', 'Mix', null);
    expect(heading()).toBe('2 songs matched, 1 not found');
    expect(document.body.textContent).toContain('Lost Song · Someone');
    click(button('Open playlist'));
    expect(navigate).toHaveBeenCalledWith('/local/playlist/local%3Aplaylist%3As1');
  });

  it('saves a pasted YouTube Music playlist link on this device', async () => {
    openFlow();
    click(card('Import a playlist'));
    click(card('YouTube Music'));
    click(button('Continue'));
    type(field('Paste a YouTube Music link'), 'https://music.youtube.com/playlist?list=OLAK5uy_abcdefghij');
    click(button('Import'));
    await settle();
    expect(saveYouTubeToDevice).toHaveBeenCalledWith('VLOLAK5uy_abcdefghij', '', null);
    expect(navigate).toHaveBeenCalledWith('/local/playlist/local%3Aplaylist%3Ay1');
    expect(toast).not.toHaveBeenCalled();
  });
});

describe('link parsers', () => {
  it('reads the playlist id from a Spotify link or URI', () => {
    expect(spotifyPlaylistIdOf('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')).toBe('37i9dQZF1DXcBWIGoYBM5M');
    expect(spotifyPlaylistIdOf('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M')).toBe('37i9dQZF1DXcBWIGoYBM5M');
    expect(spotifyPlaylistIdOf('https://open.spotify.com/track/37i9dQZF1DXcBWIGoYBM5M')).toBeNull();
    expect(spotifyPlaylistIdOf('hello')).toBeNull();
  });

  it('reads the browse id from a YouTube Music link, a bare playlist id, or an album link', () => {
    expect(youTubeMusicLinkBrowseId('https://music.youtube.com/playlist?list=PLabcdefghij')).toBe('VLPLabcdefghij');
    expect(youTubeMusicLinkBrowseId('https://music.youtube.com/browse/MPREb_abcdefgh')).toBe('MPREb_abcdefgh');
    expect(youTubeMusicLinkBrowseId('PLabcdefghij')).toBe('VLPLabcdefghij');
    expect(youTubeMusicLinkBrowseId('not a link')).toBeNull();
  });
});
