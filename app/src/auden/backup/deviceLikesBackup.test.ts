// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Track } from '@/data/music/types';
import { closeAudenDb } from '../db/schema';
import { LIKED_PLAYLIST_ID, setDeviceLiked } from '../library/deviceLikes';
import { createPlaylist, deletePlaylist, entriesOf, getPlaylist, listPlaylists, renamePlaylist, setPlaylistDetails } from '../playlists/store';
import { applyOfflinePlaylists, mergeLiked, phoneLiked, phoneSongOfRow } from './deviceLikesBackup';
import { buildBackup, readSnapshot } from './export';
import { parseBackup, type PrefValue } from './format';
import { importBackup } from './import';
import { forgetHeldOffline, readHeldOffline } from './passthrough';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  forgetHeldOffline();
});
afterEach(async () => {
  await closeAudenDb();
});

const song = (videoId: string, title = videoId): Track => ({
  videoId, title, artists: [{ name: 'A', id: null }], album: null, durationSec: 200, explicit: false, thumbnail: null, index: null, plays: null,
});

/** What OfflinePlaylists.encode() writes: Song.toJson() puts `putOpt` fields only when set, `added`/`modified`/`track` as numbers. */
const stream = (videoId: string, title: string) => ({ videoId, title, artist: 'Artist', thumbnailUrl: `https://i.example/${videoId}.jpg`, durationText: '3:05', artistId: 'UCabc', albumId: 'MPREb1', albumName: 'Album' });
const file = (n: number) => ({ videoId: `content://media/external/audio/media/${n}`, title: `File ${n}`, artist: 'Me', localUri: `content://media/external/audio/media/${n}`, localPath: `/storage/emulated/0/Music/${n}.mp3`, added: 1700000000, modified: 1700000001, track: 3 });

/** The prefs map Backup.kt writes for the store: `playlists_json` a string, `hidden_account_likes` a string set. */
function phonePrefs(liked: unknown[], extra: unknown[] = []): Record<string, PrefValue> {
  const playlists = [{ id: 'liked', title: 'Liked', songs: liked }, ...extra];
  return {
    playlists_json: { type: 'string', value: JSON.stringify(playlists) },
    hidden_account_likes: { type: 'stringSet', values: ['hid00000001'] },
    other_flag: { type: 'bool', value: 'true' },
  };
}
const gym = { id: 'p1', title: 'Gym', songs: [stream('gym00000001', 'Run')] };

const backupOf = (body: Record<string, unknown>) =>
  parseBackup(JSON.stringify({ app: 'auden', version: 2, versionName: '1.11.0', exportedAt: '2026-12-01T10:00:00Z', ...body }));

/** As the reader fills in Kotlin's defaults (`values` empty, `value` null). */
const norm = (prefs: Record<string, PrefValue>) => backupOf({ offlinePlaylists: prefs }).offlinePlaylists!;

const likedTitles = async () => (await entriesOf(LIKED_PLAYLIST_ID)).map((e) => e.row?.title);
const storedLiked = (prefs: Record<string, PrefValue>) => phoneLiked(prefs)!.map((s) => s.title);

describe('reading a phone backup\'s device playlists', () => {
  it('is tolerant: a missing, malformed or partly broken value never fails the file', () => {
    expect(backupOf({}).offlinePlaylists).toBeUndefined();
    expect(backupOf({ offlinePlaylists: null }).offlinePlaylists).toBeUndefined();
    expect(backupOf({ offlinePlaylists: 'nope' }).offlinePlaylists).toBeUndefined();
    expect(backupOf({ offlinePlaylists: [1, 2] }).offlinePlaylists).toBeUndefined();
    const some = backupOf({ offlinePlaylists: { good: { type: 'string', value: 'x' }, bad: 5, worse: { value: 'y' } } }).offlinePlaylists;
    expect(Object.keys(some!)).toEqual(['good']);
  });

  it('phoneLiked reads Kotlin\'s encode() output and gives up quietly on anything else', () => {
    expect(storedLiked(phonePrefs([stream('aaaaaaaaaaa', 'One'), file(7)]))).toEqual(['One', 'File 7']);
    expect(phoneLiked({ playlists_json: { type: 'string', value: '{not json' } })).toBeNull();
    expect(phoneLiked({ playlists_json: { type: 'string', value: '{"a":1}' } })).toBeNull();
    expect(phoneLiked({ playlists_json: { type: 'int', value: '3' } })).toBeNull();
    expect(phoneLiked({})).toBeNull();
  });
});

describe('importing: the phone\'s Liked becomes this device\'s Liked', () => {
  it('keeps its order, plays only its streams, and holds the whole store', async () => {
    const prefs = phonePrefs([stream('aaaaaaaaaaa', 'New'), file(7), stream('bbbbbbbbbbb', 'Old')], [gym]);
    await importBackup(backupOf({ offlinePlaylists: prefs, library: null }));
    expect(await likedTitles()).toEqual(['New', 'Old']);
    expect((await getPlaylist(LIKED_PLAYLIST_ID))?.title).toBe('Liked songs');
    expect(readHeldOffline()?.prefs).toEqual(norm(prefs));
  });

  it('adds no second row for a song the library already has (by video id)', async () => {
    await createPlaylist('Mine', [song('aaaaaaaaaaa', 'Library copy')]);
    await importBackup(backupOf({ offlinePlaylists: phonePrefs([stream('aaaaaaaaaaa', 'Phone copy')]), library: null }));
    const rows = (await entriesOf(LIKED_PLAYLIST_ID)).map((e) => e.row);
    expect(rows.map((r) => r?.title)).toEqual(['Library copy']);
    const mine = (await listPlaylists()).find((p) => p.playlist.title === 'Mine')!;
    expect((await entriesOf(mine.playlist.id))[0]!.row?.id).toBe(rows[0]!.id);
  });

  it('a store that cannot be read is not held, so the next export leaves the phone its own likes', async () => {
    const prefs = { ...phonePrefs([]), playlists_json: { type: 'string', value: 'garbage' } };
    await expect(importBackup(backupOf({ offlinePlaylists: prefs, library: null }))).resolves.toBeDefined();
    expect(readHeldOffline()).toBeNull();
    expect(buildBackup(await readSnapshot(), null, { heldOffline: readHeldOffline() }).file.offlinePlaylists).toBeUndefined();
  });

  it('a later backup that replaces the library without them drops the held store: it no longer matches', async () => {
    await applyOfflinePlaylists(phonePrefs([stream('aaaaaaaaaaa', 'One')]), 't');
    const { file: older } = buildBackup({ ...(await readSnapshot()), playlists: [], entries: [] }, null, {});
    await importBackup(parseBackup(JSON.stringify(older)));
    expect(readHeldOffline()).toBeNull();
  });

  it('likes that could not be written here are not held either', async () => {
    const broken = globalThis.indexedDB;
    await closeAudenDb();
    globalThis.indexedDB = { open: () => { throw new Error('no database'); } } as unknown as IDBFactory;
    await applyOfflinePlaylists(phonePrefs([stream('aaaaaaaaaaa', 'One')]), 't');
    globalThis.indexedDB = broken;
    expect(readHeldOffline()).toBeNull();
  });

  it('a liked download travels as its stream', () => {
    const row = { id: 1, videoId: 'aaaaaaaaaaa', title: 'One', artist: 'A', localUri: 'auden-file://1/one.mp3' } as unknown as Parameters<typeof phoneSongOfRow>[0];
    expect(phoneSongOfRow(row)).toEqual({ videoId: 'aaaaaaaaaaa', title: 'One', artist: 'A' });
  });

  it('a file without the field leaves what is held, and the likes, alone', async () => {
    await applyOfflinePlaylists(phonePrefs([stream('aaaaaaaaaaa', 'One')]), 't');
    await importBackup(backupOf({ library: null }));
    expect(await likedTitles()).toEqual(['One']);
    expect(readHeldOffline()).not.toBeNull();
  });
});

describe('exporting', () => {
  it('sends Liked as the phone’s own likes even when no phone backup was imported, and as nothing else', async () => {
    await setDeviceLiked(song('aaaaaaaaaaa', 'One'), true);
    const { file: out } = buildBackup(await readSnapshot(), null, { heldOffline: readHeldOffline() });
    expect(phoneLiked(out.offlinePlaylists)).toEqual([expect.objectContaining({ videoId: 'aaaaaaaaaaa', title: 'One' })]);
    expect(out.library!.playlists).toEqual([]);
  });

  it('writes no likes when this computer has none and no phone backup was imported', async () => {
    expect(buildBackup(await readSnapshot(), null, {}).file.offlinePlaylists).toBeUndefined();
  });

  it('a song the phone downloaded is liked here too, and goes back with its file; unliked here, it goes', async () => {
    const saved = { ...stream('bbbbbbbbbbb', 'Saved'), localUri: 'content://media/7' };
    await applyOfflinePlaylists(phonePrefs([stream('aaaaaaaaaaa', 'One'), saved]), 't');
    expect(await likedTitles()).toEqual(['One', 'Saved']);
    const out = async () => phoneLiked(buildBackup(await readSnapshot(), null, { heldOffline: readHeldOffline() }).file.offlinePlaylists);
    expect((await out())![1]).toEqual(saved);
    await setDeviceLiked(song('bbbbbbbbbbb', 'Saved'), false);
    expect((await out())!.map((s) => s.title)).toEqual(['One']);
  });

  it('with the store held: Liked updated from the PC (new first, unliked gone), files in place, the rest untouched, and not also a playlist', async () => {
    const prefs = phonePrefs([stream('aaaaaaaaaaa', 'Kept'), file(7), stream('bbbbbbbbbbb', 'Unliked'), file(9)], [gym]);
    await applyOfflinePlaylists(prefs, 't');
    await setDeviceLiked(song('bbbbbbbbbbb', 'Unliked'), false);
    await setDeviceLiked(song('ccccccccccc', 'Fresh'), true);

    const { file: out } = buildBackup(await readSnapshot(), null, { heldOffline: readHeldOffline() });
    const written = out.offlinePlaylists!;
    expect(storedLiked(written)).toEqual(['Fresh', 'File 7', 'Kept', 'File 9']);
    expect(written.hidden_account_likes).toEqual(prefs.hidden_account_likes);
    expect(written.other_flag).toEqual(prefs.other_flag);
    const lists = JSON.parse(written.playlists_json!.value!) as Array<{ id: string }>;
    expect(lists.map((p) => p.id)).toEqual(['liked', 'p1']);
    // The phone's file is handed back exactly as it was.
    expect(phoneLiked(written)!.find((s) => s.title === 'File 7')).toEqual(file(7));
    // Never both forms in one file.
    expect(out.library!.playlists.map((p) => p.id)).not.toContain('sp_local_liked');
    expect(out.library!.entries).toHaveLength(0);
  });
});

describe('PC to PC', () => {
  it('a file with no held store: Liked comes back as the one liked list, not as sp_local_liked', async () => {
    await setDeviceLiked(song('aaaaaaaaaaa', 'One'), true);
    await setDeviceLiked(song('bbbbbbbbbbb', 'Two'), true);
    const { file: out } = buildBackup(await readSnapshot(), null, {});
    await importBackup(parseBackup(JSON.stringify(out)));
    const ids = (await listPlaylists()).map((p) => p.playlist.id);
    expect(ids).toEqual([LIKED_PLAYLIST_ID]);
    expect(await likedTitles()).toEqual(['Two', 'One']);
  });

  it('a file with the held store: Liked comes from the field, once, and the older reader that does not know it still parses the file', async () => {
    await applyOfflinePlaylists(phonePrefs([stream('aaaaaaaaaaa', 'One'), file(7)], [gym]), 't');
    await setDeviceLiked(song('ccccccccccc', 'Fresh'), true);
    const { file: out } = buildBackup(await readSnapshot(), null, { heldOffline: readHeldOffline() });
    const text = JSON.stringify(out);
    const read = parseBackup(text);
    expect(read.offlinePlaylists).toEqual(norm(out.offlinePlaylists!));
    // An older reader picks the fields it knows and ignores the rest: this file without the field is the same file for it.
    const { offlinePlaylists: _ignored, ...older } = JSON.parse(text) as Record<string, unknown>;
    void _ignored;
    expect(() => parseBackup(JSON.stringify(older))).not.toThrow();

    forgetHeldOffline();
    await importBackup(read);
    expect((await listPlaylists()).map((p) => p.playlist.id)).toEqual([LIKED_PLAYLIST_ID]);
    expect(await likedTitles()).toEqual(['Fresh', 'One']);
    expect(storedLiked(readHeldOffline()!.prefs)).toEqual(['Fresh', 'File 7', 'One']);
  });
});

describe('merging', () => {
  it('puts a file back at its old place, clamped when the list is now shorter', () => {
    const held = phonePrefs([stream('a0000000000', 'A'), stream('b0000000000', 'B'), stream('c0000000000', 'C'), file(1)]);
    expect(storedLiked(mergeLiked(held, []))).toEqual(['File 1']);
    expect(storedLiked(mergeLiked(held, [stream('z0000000000', 'Z')]))).toEqual(['Z', 'File 1']);
  });

  it('makes a Liked when the store has none, and leaves the other playlists alone', () => {
    const held = { playlists_json: { type: 'string', value: JSON.stringify([gym]) } } as Record<string, PrefValue>;
    const merged = mergeLiked(held, [stream('z0000000000', 'Z')]);
    expect((JSON.parse(merged.playlists_json!.value!) as Array<{ id: string }>).map((p) => p.id)).toEqual(['liked', 'p1']);
  });
});

describe('the Liked list cannot be renamed or deleted from anywhere', () => {
  it('the store refuses, whichever screen asks (sidebar, Library, playlist page, picker, edit dialog)', async () => {
    await setDeviceLiked(song('aaaaaaaaaaa', 'One'), true);
    expect(await renamePlaylist(LIKED_PLAYLIST_ID, 'Mine')).toBe(false);
    expect(await setPlaylistDetails(LIKED_PLAYLIST_ID, { title: 'Mine', note: 'x' })).toBe(false);
    expect(await deletePlaylist(LIKED_PLAYLIST_ID)).toBe(false);
    const liked = await getPlaylist(LIKED_PLAYLIST_ID);
    expect(liked?.title).toBe('Liked songs');
    expect(await likedTitles()).toEqual(['One']);
    // Another playlist is still free to change.
    const other = await createPlaylist('Other', []);
    expect(await renamePlaylist(other.id, 'Renamed')).toBe(true);
    expect(await deletePlaylist(other.id)).toBe(true);
  });
});
