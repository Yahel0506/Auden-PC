// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

vi.mock('@/desktop', () => ({ desktop: { platform: 'linux', downloads: { reveal: vi.fn() } } }));

import { addToDownloadedList, useDownloads, loadDownloadedLists, recordDownloadedList, setDownloadedEntry } from './downloadedStore';
import { checkDownloadedLists, type SyncDeps } from './downloadSync';

const track = (id: string, extra: Partial<Track> = {}): Track => ({
  videoId: id,
  title: id,
  artists: [],
  album: null,
  durationSec: 100,
  explicit: false,
  thumbnail: null,
  index: null,
  plays: null,
  ...extra,
});

const PL = 'local:playlist:1';
let library: Track[];
let downloads: string[];
let deps: SyncDeps;

beforeEach(() => {
  localStorage.clear();
  useDownloads.setState({ downloaded: {}, meta: {} });
  downloads = [];
  library = [track('a'), track('b'), track('c')];
  recordDownloadedList({ id: PL, title: 'Mix', source: 'playlist', trackIds: ['a', 'b'], completedAt: 1 });
  deps = {
    tracksOf: async () => library,
    download: async (t) => {
      downloads.push(t.videoId);
      setDownloadedEntry(t.videoId, `/songs/${t.videoId}.flac`);
      return true;
    },
    isOnline: () => true,
    folderAvailable: async () => true,
    enabled: () => true,
    concurrency: () => 2,
  };
});

describe('checkDownloadedLists', () => {
  it('downloads only what the list gained and records it', async () => {
    expect(await checkDownloadedLists(deps)).toBe(1);
    expect(downloads).toEqual(['c']);
    expect(loadDownloadedLists()[PL]!.trackIds.sort()).toEqual(['a', 'b', 'c']);
    expect(await checkDownloadedLists(deps)).toBe(0);
    expect(downloads).toEqual(['c']);
  });

  it('never deletes or re-fetches when a song leaves the list', async () => {
    library = [track('a')];
    const remove = vi.fn();
    expect(await checkDownloadedLists({ ...deps, ...{ remove } } as SyncDeps)).toBe(0);
    expect(remove).not.toHaveBeenCalled();
    expect(loadDownloadedLists()[PL]!.trackIds).toEqual(['a', 'b']);
    library = [track('a'), track('b')];
    expect(await checkDownloadedLists(deps)).toBe(0);
  });

  it('does nothing when off, offline, or while the folder is unavailable', async () => {
    expect(await checkDownloadedLists({ ...deps, enabled: () => false })).toBe(0);
    expect(await checkDownloadedLists({ ...deps, isOnline: () => false })).toBe(0);
    expect(await checkDownloadedLists({ ...deps, folderAvailable: async () => false })).toBe(0);
    expect(downloads).toEqual([]);
  });

  it('leaves a failed song new for the next check, and ignores an empty or unreadable list', async () => {
    expect(await checkDownloadedLists({ ...deps, download: async () => false })).toBe(0);
    expect(loadDownloadedLists()[PL]!.trackIds).toEqual(['a', 'b']);
    expect(await checkDownloadedLists({ ...deps, tracksOf: async () => [] })).toBe(0);
    expect(await checkDownloadedLists({ ...deps, tracksOf: async () => Promise.reject(new Error('x')) })).toBe(0);
    expect(await checkDownloadedLists(deps)).toBe(1);
  });

  it('skips albums, unavailable rows and local files, and a song already downloaded is only recorded', async () => {
    recordDownloadedList({ id: 'MPRE1', title: 'Album', source: 'album', trackIds: [], completedAt: 1 });
    recordDownloadedList({ id: 'spotify:xyz', title: 'Sp', source: 'spotify', trackIds: [], completedAt: 1 });
    library = [track('a'), track('b'), track('u', { unavailable: 'missing' }), track('l', { source: 'local' }), track('d')];
    setDownloadedEntry('d', '/songs/d.flac');
    expect(await checkDownloadedLists(deps)).toBe(0);
    expect(downloads).toEqual([]);
    expect(loadDownloadedLists()[PL]!.trackIds.sort()).toEqual(['a', 'b', 'd']);
    addToDownloadedList(PL, ['a']);
    expect(loadDownloadedLists()[PL]!.trackIds.filter((t) => t === 'a')).toHaveLength(1);
  });

  it('follows a YouTube Music list through its library copy, and leaves it alone while it has none', async () => {
    recordDownloadedList({ id: 'VLPL1', title: 'YT', source: 'youtube', trackIds: ['y1'], completedAt: 1 });
    const seen: string[] = [];
    const tracksOf = async (list: { id: string }) => {
      seen.push(list.id);
      return list.id === 'VLPL1' ? [track('y1'), track('y2')] : null;
    };
    expect(await checkDownloadedLists({ ...deps, tracksOf })).toBe(1);
    expect(downloads).toEqual(['y2']);
    expect(await checkDownloadedLists({ ...deps, tracksOf: async (l) => (l.id === 'VLPL1' ? null : []) })).toBe(0);
  });
});
