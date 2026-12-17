// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SpotifyTrack } from '@bitchord/shared/bridge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  playlist: { id: 'local:playlist:1', title: 'Copy', sourceId: 'spotify:playlist:P', createdAt: 0, updatedAt: 0, pinned: false, coverUrl: null },
  rows: [] as unknown[],
}));
vi.mock('../store', () => ({ getPlaylist: async () => mocks.playlist }));
vi.mock('../cloudDeps', () => ({ cloudDeps: {} }));
vi.mock('../cloudSaver', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cloudSaver')>()),
  resaveCopy: vi.fn(async () => ({ playlistId: 'x', created: false, added: 0, removed: 0, name: 'x' })),
}));
vi.mock('../matchReview', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../matchReview')>()),
  readSpotifyList: async () => [{ id: 's1', title: 'Hello', artist: 'Adele', album: null, durationMs: 0, imageUrl: null }] satisfies Partial<SpotifyTrack>[],
  readReviewRows: async () => mocks.rows,
}));

import { useMatchDialog } from '@/data/spotify/matchDialog';
import { MatchReviewHost } from './MatchReviewDialog';
import { useMatchReview } from '../matchReview';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  mocks.rows = [
    { spotifyId: 's1', title: 'Hello', artist: 'Adele', listed: true, ytTitle: 'Hello (YT)', ytArtist: 'Adele', status: 'fixed', spotify: { id: 's1' } },
    { spotifyId: 's2', title: 'Gone', artist: 'Nobody', listed: true, ytTitle: null, ytArtist: null, status: 'missing', spotify: { id: 's2' } },
  ];
  useMatchDialog.setState({ open: null });
  useMatchReview.setState({ playlistId: null });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const text = () => document.body.textContent ?? '';
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe('MatchReviewHost', () => {
  it('shows each song with its status, and Undo only for a pick', async () => {
    act(() => root.render(<MatchReviewHost />));
    expect(text()).toBe('');
    act(() => useMatchReview.getState().open('local:playlist:1'));
    await flush();
    await flush();
    expect(text()).toContain('Review matches');
    expect(text()).toContain('Fixed by you');
    expect(text()).toContain('Not found');
    expect(text()).toContain('→ Hello (YT) · Adele');
    const undoButtons = [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Undo');
    expect(undoButtons).toHaveLength(1);
    expect(text()).toContain('Retry not found');
  });

  it('Fix match opens the match dialog for that song', async () => {
    act(() => root.render(<MatchReviewHost />));
    act(() => useMatchReview.getState().open('local:playlist:1'));
    await flush();
    await flush();
    const fix = [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Fix match')[1]!;
    act(() => fix.click());
    expect(useMatchDialog.getState().open).toMatchObject({ spotifyId: 's2', title: 'Gone', videoId: 'spotify:s2' });
  });
});
