// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';
import type { SessionEntry } from '../../savedSets';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const created: Array<{ tracks: Track[]; name?: string }> = [];
vi.mock('@/auden/playlists/actions', () => ({ newPlaylist: async (tracks: Track[], name?: string) => (created.push({ tracks, name }), 'pl1') }));

const { SessionList } = await import('./SessionList');
const { sessionToPlaylist } = await import('./toPlaylist');
const { useToast } = await import('@/state/toast');

const song = (id: string): Track => ({ videoId: id, title: id, artists: [{ name: 'A', id: null }], album: null, durationSec: 100, explicit: false, thumbnail: null, index: null, plays: null }) as Track;
const entry = (id: string, tracks?: Track[]): SessionEntry => ({ id, section: 'EXPLORE', kind: 'THEME_ARTIST', preview: [], covers: [], songs: 5, request: { text: id, artist: id }, regenerable: true, title: id, reason: 'why', tracks });

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  created.length = 0;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('your sessions', () => {
  it('shows the playlist button only for a session that played songs', async () => {
    const onPlaylist = vi.fn();
    await act(async () =>
      root.render(createElement(SessionList, { saved: [entry('kept', [song('a')])], recent: [entry('bare')], onStart: vi.fn(), onSave: vi.fn(), onPlaylist, disabled: false })),
    );
    const buttons = host.querySelectorAll('button[aria-label]');
    const toPlaylist = [...buttons].filter((b) => b.getAttribute('aria-label') === 'Save as playlist' || b.getAttribute('aria-label') === 'Guardar como playlist');
    expect(toPlaylist).toHaveLength(1);
    await act(async () => (toPlaylist[0] as HTMLButtonElement).click());
    expect(onPlaylist).toHaveBeenCalledWith(expect.objectContaining({ id: 'kept' }));
  });
  it('makes the playlist with the songs the session played, and says so', async () => {
    expect(await sessionToPlaylist(entry('empty'))).toBe(false);
    expect(created).toHaveLength(0);
    expect(await sessionToPlaylist(entry('kept', [song('a'), song('b')]))).toBe(true);
    expect(created[0]!.tracks.map((t) => t.videoId)).toEqual(['a', 'b']);
    expect(created[0]!.name).toBe('kept');
    expect(useToast.getState().current?.message).toMatch(/kept/);
  });
});
