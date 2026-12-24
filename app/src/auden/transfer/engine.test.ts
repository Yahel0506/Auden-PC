import { describe, expect, it, vi } from 'vitest';
import { Cancelled, runTransfer } from './engine';
import { fakeDeps, unit } from './fakes';

const base = { note: 'note' } as const;

describe('to this computer', () => {
  it('saves a YouTube playlist and an album as copies, and the likes into the likes kept here', async () => {
    const deps = fakeDeps();
    const results = await runTransfer(deps, { ...base, source: 'ytmusic', target: 'device', units: [unit('likes', 'liked', 'Liked'), unit('playlist', 'VLPL1'), unit('album', 'MPREb_x')] });
    expect(results.map((r) => r.status)).toEqual(['done', 'done', 'done']);
    expect(vi.mocked(deps.saveYouTubeCopy).mock.calls.map((c) => c[0])).toEqual(['VLPL1', 'MPREb_x']);
    expect(vi.mocked(deps.likeOnDevice).mock.calls[0]![0].map((t) => t.videoId)).toEqual(['l1', 'l2']);
    expect(deps.createAccountPlaylist).not.toHaveBeenCalled();
    expect(deps.likeInAccount).not.toHaveBeenCalled();
  });

  it('looks up Spotify likes and adds what was found to the likes, naming the rest', async () => {
    const deps = fakeDeps();
    const [r] = await runTransfer(deps, { ...base, source: 'spotify', target: 'device', units: [unit('likes', 'liked', 'Liked')] });
    expect(r).toMatchObject({ status: 'done', matched: 2, playlistId: 'liked' });
    expect(r!.missing).toHaveLength(1);
    expect(vi.mocked(deps.likeOnDevice).mock.calls[0]![0].map((t) => t.videoId)).toEqual(['yt-s1', 'yt-s2']);
    expect(deps.saveSpotifyCopy).not.toHaveBeenCalled();
  });

  it('reports the Spotify songs that found no match, by name', async () => {
    const deps = fakeDeps();
    const [r] = await runTransfer(deps, { ...base, source: 'spotify', target: 'device', units: [unit('playlist', 'sp1', 'Mix')] });
    expect(r).toMatchObject({ status: 'done', matched: 2, missing: ['Lost · Band'], playlistId: 'copy-Mix' });
  });

  it('keeps going after a unit fails, and says which failed', async () => {
    const deps = fakeDeps({ saveYouTubeCopy: vi.fn(async (_i: string, title: string) => (title === 'Bad' ? { failed: 'nope' } : { playlistId: 'x', created: true, added: 1, removed: 0, name: title, unmatched: 0 })) });
    const results = await runTransfer(deps, { ...base, source: 'ytmusic', target: 'device', units: [unit('playlist', 'a', 'Bad'), unit('playlist', 'b', 'Good')] });
    expect(results.map((r) => [r.unit.title, r.status])).toEqual([['Bad', 'failed'], ['Good', 'done']]);
    expect(results[0]!.error).toBe('nope');
  });

  it('imports playlist files', async () => {
    const deps = fakeDeps();
    const u = unit('file', '0:mix.m3u8', 'mix');
    const results = await runTransfer(deps, { ...base, source: 'files', target: 'device', units: [u], files: new Map([[u.id, new File(['x'], 'mix.m3u8')]]) });
    expect(results[0]).toMatchObject({ status: 'done', playlistId: 'imported' });
  });
});

describe('to the account', () => {
  it('makes one private playlist from the matched songs, with the note, and lists the unmatched', async () => {
    const deps = fakeDeps();
    const [r] = await runTransfer(deps, { ...base, source: 'spotify', target: 'ytmusic', units: [unit('playlist', 'sp1', 'Road trip')] });
    expect(deps.createAccountPlaylist).toHaveBeenCalledExactlyOnceWith('Road trip', ['yt-s1', 'yt-s2'], 'note');
    expect(r).toMatchObject({ status: 'done', matched: 2, missing: ['S3 · Nobody'] });
  });

  it('likes the matched songs one by one', async () => {
    const deps = fakeDeps();
    const [r] = await runTransfer(deps, { ...base, source: 'spotify', target: 'ytmusic', units: [unit('likes', 'liked', 'Likes')] });
    expect(vi.mocked(deps.likeInAccount).mock.calls.map((c) => c[0])).toEqual(['yt-s1', 'yt-s2']);
    expect(r).toMatchObject({ status: 'done', matched: 2 });
  });

  it('writes nothing from a short read', async () => {
    const deps = fakeDeps({ readSpotify: vi.fn(async () => ({ items: [{ id: 's1' }], complete: false })) });
    const [r] = await runTransfer(deps, { ...base, source: 'spotify', target: 'ytmusic', units: [unit('playlist', 'sp1')] });
    expect(r!.status).toBe('failed');
    expect(deps.createAccountPlaylist).not.toHaveBeenCalled();
  });

  it('writes nothing when no song matched', async () => {
    const deps = fakeDeps({ match: vi.fn(async () => null) });
    const [r] = await runTransfer(deps, { ...base, source: 'spotify', target: 'ytmusic', units: [unit('playlist', 'sp1')] });
    expect(r).toMatchObject({ status: 'failed', missing: ['S1', 'S2', 'S3 · Nobody'] });
    expect(deps.createAccountPlaylist).not.toHaveBeenCalled();
  });

  it('a stop before the write writes nothing for that unit', async () => {
    const controller = new AbortController();
    const deps = fakeDeps({ match: vi.fn(async (item: { id: string }) => (controller.abort(), item.id === 's3' ? null : { ...(await import('./fakes')).track('x') })) });
    await expect(runTransfer(deps, { ...base, source: 'spotify', target: 'ytmusic', units: [unit('playlist', 'sp1')], signal: controller.signal })).rejects.toBeInstanceOf(Cancelled);
    expect(deps.createAccountPlaylist).not.toHaveBeenCalled();
  });
});

describe('progress and resuming', () => {
  it('skips what an earlier run finished, and never reports full before the end', async () => {
    const deps = fakeDeps();
    const seen: number[] = [];
    const units = [unit('playlist', 'a'), unit('playlist', 'b'), unit('playlist', 'c')];
    const results = await runTransfer(deps, { ...base, source: 'ytmusic', target: 'device', units, skip: new Set([units[0]!.id]), onProgress: (p) => seen.push(p.fraction) });
    expect(vi.mocked(deps.saveYouTubeCopy).mock.calls.map((c) => c[0])).toEqual(['b', 'c']);
    expect(results).toHaveLength(2);
    expect(seen.every((f) => f < 1)).toBe(true);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });
});

describe('stopping', () => {
  it('returns at once when stopped in the middle of a slow unit', async () => {
    const controller = new AbortController();
    const deps = fakeDeps({ saveYouTubeCopy: vi.fn(() => new Promise<never>(() => undefined)) });
    const run = runTransfer(deps, { ...base, source: 'ytmusic', target: 'device', units: [unit('playlist', 'a')], signal: controller.signal });
    controller.abort();
    await expect(run).rejects.toBeInstanceOf(Cancelled);
  });
});
