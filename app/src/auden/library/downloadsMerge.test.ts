import { describe, expect, it } from 'vitest';
import type { Track } from '@/data/music/types';
import { deletableIds, mergeDownloads, type DeviceSong, type MergedEntry } from './downloadsMerge';

const track = (videoId: string, title = videoId): Track => ({ videoId, title, artists: [{ name: 'A', id: null }], album: null, durationSec: 100, explicit: false, thumbnail: null, index: null, plays: null });
const download = (id: string): MergedEntry => ({ videoId: id, path: `/d/${id}.m4a`, track: track(id), ext: 'm4a', sizeBytes: 10, downloadedAt: 1, lyricsExt: null, animatedArtExt: null, hasCanvas: false });
const file = (local: string, yt: string | null = null): DeviceSong => ({ videoId: yt, track: track(local), localUri: `x/${local}.flac`, sizeBytes: 5, addedAt: 2 });

const downloaded = { yt1: '/d/yt1.m4a', yt2: '/d/yt2.m4a' };
const downloads = [download('yt1'), download('yt2')];
const device = [file('local:1'), file('local:2', 'yt1')];

describe('mergeDownloads', () => {
  it('a song that is both appears once, as the download', () => {
    const all = mergeDownloads(downloads, device, downloaded, 'all');
    expect(all.map((e) => e.videoId)).toEqual(['yt1', 'yt2', 'local:1']);
    expect(all.find((e) => e.videoId === 'yt1')!.ext).toBe('m4a');
  });
  it('the filter decides what is in the list, and with it counts, Play and the tabs', () => {
    expect(mergeDownloads(downloads, device, downloaded, 'downloads').map((e) => e.videoId)).toEqual(['yt1', 'yt2']);
    const only = mergeDownloads(downloads, device, downloaded, 'device');
    // Alone, the device filter lists every file, the linked one too (nothing is repeated: no download is in the list).
    expect(only.map((e) => e.videoId)).toEqual(['local:1', 'local:2']);
    expect(only[0]!.ext).toBe('flac');
    expect(mergeDownloads([], [], {}, 'all')).toEqual([]);
  });
  it('device songs cannot be deleted from here', () => {
    expect(deletableIds(['yt1', 'local:1', 'yt2'], downloaded)).toEqual(['yt1', 'yt2']);
    expect(deletableIds(['local:1'], downloaded)).toEqual([]);
  });
});
