import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';
import { newTrack, tracks } from '../db/dao';
import { localUriOf } from '../db/libraryDao';
import { closeAudenDb, TrackOrigin, type TrackRow } from '../db/schema';
import { identifyRow, IdentStatus } from './identify/identifier';
import { linksOf, rebuildLinkIndex } from './linkIndex';
import { unlinkMatch } from './unlink';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(async () => {
  await closeAudenDb();
});

const yt = (videoId: string, title: string, artist: string, durationSec: number): Track => ({
  videoId, title, artists: [{ name: artist, id: null }], album: null, durationSec, explicit: false, thumbnail: null, index: null, plays: null,
});
const fileRow = (over: Partial<TrackRow> = {}) =>
  newTrack({
    title: 'Hello',
    artist: 'Adele',
    durationMs: 200_000,
    localUri: localUriOf('r', `hello-${Math.random().toString(36).slice(2)}.mp3`),
    path: 'hello.mp3',
    origin: TrackOrigin.LOCAL,
    videoId: 'vid11111111',
    identStatus: IdentStatus.MATCHED,
    identSource: 'SEARCH',
    ...over,
  });

describe('unlinkMatch', () => {
  it('unlinks a local song from its streamed version and the undo puts the link back', async () => {
    const id = await tracks.add(fileRow());
    const before = (await tracks.get(id))!;
    const undo = await unlinkMatch(id);
    expect(undo).toBeTypeOf('function');
    expect(await tracks.get(id)).toMatchObject({ videoId: null, identStatus: IdentStatus.REJECTED, rejectedVideoIds: ['vid11111111'] });
    await undo!();
    expect(await tracks.get(id)).toEqual(before);
  });

  it('returns null, and changes nothing, for a row with no linked video', async () => {
    const id = await tracks.add(fileRow({ videoId: null, identStatus: null }));
    expect(await unlinkMatch(id)).toBeNull();
    expect(await unlinkMatch(9999)).toBeNull();
    expect(await tracks.get(id)).toMatchObject({ videoId: null, identStatus: null });
  });

  it('the matcher will not link the pair again: not by identification, not by metadata', async () => {
    const id = await tracks.add(fileRow());
    await unlinkMatch(id);
    const row = (await tracks.get(id))!;
    const search = vi.fn(async () => [yt('vid11111111', 'Hello', 'Adele', 200)]);
    // The file name carries the vetoed id: it is not taken, and the search does not bring it back.
    const named = await identifyRow({ ...row, path: 'Adele - Hello [vid11111111].mp3' }, search);
    expect(named.videoId).toBeUndefined();
    expect(named.identSource).not.toBe('FILE_NAME');
    expect(await identifyRow(row, search)).toMatchObject({ identStatus: IdentStatus.NOT_FOUND });

    rebuildLinkIndex(await tracks.all());
    expect(linksOf(yt('vid11111111', 'Hello', 'Adele', 200))).toEqual([]);
  });

  it('a different song that matches the file still links to it', async () => {
    const id = await tracks.add(fileRow());
    await unlinkMatch(id);
    rebuildLinkIndex(await tracks.all());
    const other = await identifyRow((await tracks.get(id))!, async () => [yt('otherVid111', 'Hello', 'Adele', 200)]);
    expect(other).toMatchObject({ videoId: 'otherVid111', identStatus: IdentStatus.MATCHED });
  });

  it('a rescan keeps the vetoes', async () => {
    const id = await tracks.add(fileRow());
    await unlinkMatch(id);
    const kept = (await tracks.get(id))!;
    await tracks.put({ ...kept, id, rejectedVideoIds: kept.rejectedVideoIds });
    expect((await tracks.get(id))!.rejectedVideoIds).toEqual(['vid11111111']);
  });

  it('a row that is also the streamed song keeps the streamed song; the file moves to its own row, and undo restores both', async () => {
    const original = fileRow({ origin: TrackOrigin.YTM, title: 'Hello (Live)' });
    const id = await tracks.add(original);
    const before = (await tracks.get(id))!;
    const undo = await unlinkMatch(id);
    expect(undo).toBeTypeOf('function');

    const streamed = (await tracks.get(id))!;
    expect(streamed).toMatchObject({ videoId: 'vid11111111', localUri: null, path: null, origin: TrackOrigin.YTM });

    const all = await tracks.all();
    const file = all.find((r) => r.id !== id && r.localUri);
    expect(file).toMatchObject({ videoId: null, origin: TrackOrigin.LOCAL, identStatus: IdentStatus.REJECTED, rejectedVideoIds: ['vid11111111'] });
    expect(file!.localUri).toBe(before.localUri);

    await undo!();
    expect(await tracks.get(id)).toEqual(before);
    expect((await tracks.all()).filter((r) => r.localUri)).toHaveLength(1);
  });
});
