import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Track } from '@/data/music/types';
import { closeAudenDb } from '../db/schema';
import { createPlaylist, entriesOf, getPlaylist, listPlaylists } from '../playlists/store';
import { isDeviceLiked, LIKED_PLAYLIST_ID, replaceDeviceLiked, setDeviceLiked, usesDeviceLikes } from './deviceLikes';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(async () => {
  await closeAudenDb();
});

const song = (videoId: string, title = videoId): Track => ({
  videoId, title, artists: [{ name: 'A', id: null }], album: null, durationSec: 200, explicit: false, thumbnail: null, index: null, plays: null,
});

describe('who is liked on the device', () => {
  it('a guest, a local file and an addon song are; a signed-in YouTube song and a clip are not', () => {
    expect(usesDeviceLikes('abcdefghijk', false)).toBe(true);
    expect(usesDeviceLikes('auden:local:7', true)).toBe(true);
    expect(usesDeviceLikes('src:addon:1', true)).toBe(true);
    expect(usesDeviceLikes('abcdefghijk', true)).toBe(false);
    expect(usesDeviceLikes('auden:clip:1', false)).toBe(false);
    expect(usesDeviceLikes(null, false)).toBe(false);
  });
});

describe('device likes', () => {
  it('are listed before every other playlist, newer ones included', async () => {
    await setDeviceLiked(song('aaaaaaaaaaa'), true);
    await new Promise((r) => setTimeout(r, 5));
    await createPlaylist('Newer', []);
    expect((await listPlaylists()).map((p) => p.playlist.title)).toEqual(['Liked songs', 'Newer']);
  });

  it('make the "Liked songs" playlist on the first like, newest first, and show as liked', async () => {
    expect(await getPlaylist(LIKED_PLAYLIST_ID)).toBeUndefined();
    expect(await setDeviceLiked(song('aaaaaaaaaaa', 'One'), true)).toBe(true);
    expect(await setDeviceLiked(song('bbbbbbbbbbb', 'Two'), true)).toBe(true);
    expect((await getPlaylist(LIKED_PLAYLIST_ID))?.title).toBe('Liked songs');
    expect((await entriesOf(LIKED_PLAYLIST_ID)).map((e) => e.row?.title)).toEqual(['Two', 'One']);
    expect(await isDeviceLiked('aaaaaaaaaaa')).toBe(true);
    expect(await isDeviceLiked('ccccccccccc')).toBe(false);
    // It is an ordinary playlist of the library: it is in the playlist list.
    expect((await listPlaylists()).map((p) => p.playlist.id)).toContain(LIKED_PLAYLIST_ID);
  });

  it('two versions of one song are two likes, as on the phone; the same video id is one', async () => {
    await replaceDeviceLiked([song('aaaaaaaaaaa', 'Lithium'), song('bbbbbbbbbbb', 'Lithium'), song('aaaaaaaaaaa', 'Lithium')]);
    expect((await entriesOf(LIKED_PLAYLIST_ID)).map((e) => e.row?.videoId)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);
    await setDeviceLiked(song('ccccccccccc', 'Lithium'), true);
    expect(await isDeviceLiked('ccccccccccc')).toBe(true);
  });

  it('liking twice keeps one entry; unliking takes it out and the playlist stays', async () => {
    await setDeviceLiked(song('aaaaaaaaaaa'), true);
    await setDeviceLiked(song('aaaaaaaaaaa'), true);
    expect(await entriesOf(LIKED_PLAYLIST_ID)).toHaveLength(1);
    await setDeviceLiked(song('aaaaaaaaaaa'), false);
    expect(await entriesOf(LIKED_PLAYLIST_ID)).toHaveLength(0);
    expect(await isDeviceLiked('aaaaaaaaaaa')).toBe(false);
    expect(await getPlaylist(LIKED_PLAYLIST_ID)).toBeDefined();
  });

  it('refuses what a playlist cannot hold (a clip)', async () => {
    expect(await setDeviceLiked(song('auden:clip:1'), true)).toBe(false);
  });
});
