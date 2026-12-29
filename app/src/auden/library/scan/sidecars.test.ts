import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newTrack, tracks } from '../../db/dao';
import { localArt, localUriOf } from '../../db/libraryDao';
import { closeAudenDb } from '../../db/schema';
import { artUrlOf } from './diff';
import { attachLyrics, lyricsFileOf, tidyCovers } from './sidecars';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(closeAudenDb);

const song = { relPath: 'A/B/01 - Persiana Americana.flac', title: 'Persiana Americana - Remasterizado 2007', artist: 'Soda Stereo' };

describe('the words beside a song', () => {
  it('are the file of its own name, the best timed of them', () => {
    expect(lyricsFileOf(song, ['A/B/01 - Persiana Americana.txt', 'A/B/01 - persiana americana.LRC', 'A/B/01 - Persiana Americana.ttml'])).toBe('A/B/01 - Persiana Americana.ttml');
  });
  it('are the ones named as the song is, with or without artist and number', () => {
    for (const name of ['Persiana Americana.lrc', 'Soda Stereo - Persiana Americana.lrc', '1. Persiana americana (Remasterizado 2007).lrc', 'Persiana Americana - Soda Stereo.txt', '01 Soda Stereo - Persiana Americana.lrc']) {
      expect(lyricsFileOf(song, [`A/B/${name}`]), name).toBe(`A/B/${name}`);
    }
  });
  it('are never another song’s, another take’s, nor any text', () => {
    for (const name of ['Persiana Americana (En Vivo).lrc', '02 - Persiana Americana.lrc', 'Signos.lrc', 'notas.txt', 'Otro - Persiana.lrc']) expect(lyricsFileOf(song, [`A/B/${name}`]), name).toBeNull();
  });
  it('are written on the row, and go when the file does', async () => {
    const id = await tracks.add(newTrack({ title: song.title, artist: song.artist, localUri: localUriOf('r', song.relPath) }));
    await attachLyrics('r', { 'A/B': ['A/B/Persiana Americana.lrc'] });
    expect((await tracks.get(id))?.lyricsPath).toBe('A/B/Persiana Americana.lrc');
    await attachLyrics('r', {});
    expect((await tracks.get(id))?.lyricsPath).toBeUndefined();
  });
});

describe('tidyCovers', () => {
  it('drops what a scan kept and nothing shows, and nothing else', async () => {
    for (const key of ['album:x|y', 'cover:r/A/cover.jpg@1', 'playlist:p:1']) await localArt.put({ key, bytes: new ArrayBuffer(1), mime: 'image/jpeg' });
    await tracks.add(newTrack({ title: 'S', artist: 'A', thumbnailUrl: artUrlOf('cover:r/A/cover.jpg@1') }));
    expect(await tidyCovers()).toBe(1);
    expect((await localArt.all()).map((a) => a.key).sort()).toEqual(['cover:r/A/cover.jpg@1', 'playlist:p:1']);
  });
});
