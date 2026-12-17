// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ search: vi.fn(), setManual: vi.fn() }));
vi.mock('@/data/music/api', () => ({ searchSongs: mocks.search }));
vi.mock('@/data/spotify/matches', () => ({ setManualMatch: mocks.setManual }));

import { useMatchDialog } from '@/data/spotify/matchDialog';
import { SpotifyMatchHost } from './SpotifyMatchDialog';

const yt = (videoId: string, title: string): Track => ({
  videoId, title, artists: [{ name: 'Adele', id: null }], album: { name: '25', id: null }, durationSec: 295, explicit: false, thumbnail: null, index: null, plays: null,
});
const row: Track = { ...yt('spotify:sp1', 'Hello'), spotifyId: 'sp1' };

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  mocks.search.mockReset();
  mocks.setManual.mockReset();
  useMatchDialog.setState({ open: null });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('SpotifyMatchHost', () => {
  it('searches for the row, and a pick is remembered for that Spotify song and closes the dialog', async () => {
    mocks.search.mockResolvedValue([yt('vidA', 'Hello'), yt('vidB', 'Hello (Live)')]);
    act(() => root.render(<SpotifyMatchHost />));
    expect(document.body.textContent).not.toContain('Fix Spotify match');

    act(() => useMatchDialog.getState().show(row));
    expect(document.body.textContent).toContain('Fix Spotify match');
    await vi.waitFor(() => expect(mocks.search).toHaveBeenCalledWith('Hello Adele'), { timeout: 2000 });

    const pick = await vi.waitFor(() => {
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Hello (Live)'));
      if (!button) throw new Error('results not shown yet');
      return button;
    });
    await act(async () => pick.click());
    expect(mocks.setManual).toHaveBeenCalledWith('sp1', expect.objectContaining({ videoId: 'vidB' }));
    expect(useMatchDialog.getState().open).toBeNull();
  });

  it('says so when nothing is found', async () => {
    mocks.search.mockResolvedValue([]);
    act(() => root.render(<SpotifyMatchHost />));
    act(() => useMatchDialog.getState().show(row));
    await vi.waitFor(() => expect(document.body.textContent).toContain('Nothing found.'), { timeout: 2000 });
  });
});
