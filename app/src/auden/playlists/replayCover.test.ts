import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { refreshMosaic } from './covers';
import { artistLines, replayGradient, wearReplayCover } from './replayCover';
import { createPlaylist, getPlaylist, isCustomCover, isReplayCover, setPlaylistCover } from './store';

const COVER = { word: 'Replay', big: '2026', period: 'Diciembre', artists: 'Ana, Bo', photo: null };
const drawn = async () => ({ bytes: new ArrayBuffer(4), mime: 'image/jpeg' });

describe('the cover of a Replay kept as a playlist', () => {
  it('is put on, and the mosaic of its songs never takes its place', async () => {
    const { id } = await createPlaylist('Resumen');
    expect(await wearReplayCover(id, COVER, drawn)).toBe(true);
    const url = (await getPlaylist(id))!.coverUrl;
    expect(isReplayCover(url)).toBe(true);
    expect(isCustomCover(url)).toBe(false);
    expect(await refreshMosaic(id, ['https://a/1', 'https://a/2'], drawn)).toBe(url);
    expect((await getPlaylist(id))!.coverUrl).toBe(url);
  });
  it('leaves alone a cover the listener chose', async () => {
    const { id } = await createPlaylist('Mía');
    await setPlaylistCover(id, new Blob(['x'], { type: 'image/png' }));
    expect(await wearReplayCover(id, COVER, drawn)).toBe(false);
    expect(isCustomCover((await getPlaylist(id))!.coverUrl)).toBe(true);
  });
  it('is the phone’s gradient, taken 65 % of the way to the photograph', () => {
    expect(replayGradient(null)[0]).toEqual([255, 193, 7]);
    expect(replayGradient([[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]])[1]).toEqual([89, 56, 0]);
  });
  it('breaks the artists at the first comma from the middle on when they do not fit', () => {
    expect(artistLines('Ana, Bo', () => true)).toEqual(['Ana, Bo']);
    expect(artistLines('Ana, Bo, Cy, Di', () => false)).toEqual(['Ana, Bo,', 'Cy, Di']);
    expect(artistLines('Ana', () => false)).toEqual(['Ana']);
  });
});
