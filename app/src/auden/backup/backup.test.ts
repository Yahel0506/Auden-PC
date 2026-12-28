// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccent } from '@/auden/accent/accent';
import { useDisplay } from '@/auden/appearance/display';
import { useHomeSettings } from '@/auden/home/settings';
import { usePins } from '@/auden/playlists/pins';
import { useProfile } from '@/auden/profile/store';
import { useLyricsSettings } from '@/lyrics/settings';
import { partySettings, savePartySettings } from '@/party/listenTogether';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { closeAudenDb, openAudenDb, type TrackRow } from '../db/schema';
import { newTrack } from '../db/dao';
import { artUrlOf } from '../library/scan/diff';
import { exportBackup, restoreBackup } from './backup';
import { finishMosaics } from './mosaics';
import { parseBackup, type PrefValue } from './format';
import { SHARED_KEYS, currentSettings } from './settingsMap';

const drawn = vi.hoisted(() => [] as string[]);
vi.mock('../playlists/covers', async (real) => ({ ...(await real<object>()), refreshCoverFor: async (id: string) => void drawn.push(id) }));

const p = (type: string, value: string): PrefValue => ({ type, value, values: [] });

/** A phone that restores [text] and exports again: it keeps every setting, known to it or not, and no field it does not know. */
function throughPhone(text: string): string {
  const { app, version, exportedAt, settings, listening, library, offlinePlaylists, listenTogether } = JSON.parse(text);
  const { tracks, playlists, entries, lyricsVariants, lyricsPrefs, spotifyMatches, playlistOrigins, followedArtists } = library;
  const lists = playlists.map(({ note: _n, coverDesign: _d, ...row }: Record<string, unknown>) => row);
  const rows = entries.map(({ fromSpotifyId: _f, ...row }: Record<string, unknown>) => row);
  return JSON.stringify({ app, version, versionName: '2.4.2', exportedAt, settings, listening, offlinePlaylists, listenTogether, library: { tracks, playlists: lists, entries: rows, lyricsVariants, lyricsPrefs, spotifyMatches, playlistOrigins, followedArtists } });
}

const FILE = 'auden-file://root/only here.mp3';
const COVER = 'playlist:local:playlist:mix:custom-1';

async function seed(): Promise<void> {
  const db = await openAudenDb();
  const stream = (await db.add('track', newTrack({ title: 'Stream', artist: 'A', videoId: 'aaaaaaaaaaa' }))) as number;
  const file = (await db.add('track', newTrack({ title: 'Only here', artist: 'B', localUri: FILE, path: 'only here.mp3', sizeBytes: 10, modifiedAt: 1, durationMs: 60_000, origin: 'LOCAL' }))) as number;
  const last = (await db.add('track', newTrack({ title: 'Last', artist: 'C', videoId: 'ccccccccccc' }))) as number;
  await db.put('playlist', { id: 'local:playlist:mix', title: 'Mix', createdAt: 1, updatedAt: 1, pinned: false, sourceId: null, coverUrl: artUrlOf(COVER), note: 'Mine', coverDesign: '{"n":1}' });
  await db.put('playlist', { id: 'local:playlist:liked', title: 'Liked', createdAt: 1, updatedAt: 1, pinned: false, sourceId: null, coverUrl: null });
  await db.put('local_art', { key: COVER, bytes: new Uint8Array([1, 2, 3]).buffer, mime: 'image/png' });
  await db.put('local_art', { key: 'playlist-cover-image:local:playlist:mix:0', bytes: new Uint8Array([9]).buffer, mime: 'image/png' });
  for (const [playlistId, ids] of [['local:playlist:mix', [stream, file, last]], ['local:playlist:liked', [file, stream]]] as const) {
    for (const [position, trackId] of ids.entries()) await db.add('playlist_entry', { playlistId, trackId, position, addedAt: 1000 + position });
  }
  await db.put('listening', parseBackup(JSON.stringify({ app: 'auden', version: 2, listening: [{ month: '2026-12', tracks: [{ id: `auden:local:${file}`, title: 'Only here', artist: 'B', ms: 5, plays: 2, last: 1 }] }] })).listening[0]!);
}

const titles = async (playlistId: string) => {
  const db = await openAudenDb();
  const rows = (await db.getAll('playlist_entry')).filter((e) => e.playlistId === playlistId).sort((a, b) => a.position - b.position);
  return Promise.all(rows.map(async (e) => (await db.get('track', e.trackId))?.title));
};

/** Another computer: nothing in it but, when [withFile], the same file in its folder. */
async function fresh(withFile: Partial<TrackRow> | null): Promise<void> {
  await closeAudenDb();
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  if (withFile) await (await openAudenDb()).add('track', newTrack({ title: 'Only here', artist: 'B', localUri: FILE, path: 'only here.mp3', sizeBytes: 10, durationMs: 60_000, origin: 'LOCAL', ...withFile }));
}

function customise(): void {
  useAccent.getState().setAccent('red');
  useUi.getState().setTheme('dark');
  useHomeSettings.getState().setHideRecents(true);
  useDisplay.getState().setFont('system');
  useLyricsSettings.getState().hydrate({ lyricsOffsetMs: 250 });
  usePlayer.getState().setCrossfade(6);
  usePins.setState({ pinned: ['local:playlist:mix', 'local:playlist:liked'] });
  useProfile.getState().setName('Ana');
  savePartySettings({ nickname: 'Ana' });
}
function reset(): void {
  useAccent.getState().setAccent('blue');
  useUi.getState().setTheme('system');
  useHomeSettings.getState().setHideRecents(false);
  useDisplay.getState().setFont('default');
  useLyricsSettings.getState().hydrate({ lyricsOffsetMs: 0 });
  usePlayer.getState().setCrossfade(0);
  usePins.setState({ pinned: [] });
  useProfile.setState({ name: '', nameIsDefault: true, photo: null });
}
const settings = () => ({
  accent: useAccent.getState().accent,
  theme: useUi.getState().theme,
  hideRecents: useHomeSettings.getState().hideRecents,
  font: useDisplay.getState().font,
  offset: useLyricsSettings.getState().lyricsOffsetMs,
  crossfade: usePlayer.getState().crossfadeSec,
  pinned: usePins.getState().pinned,
  name: useProfile.getState().name,
  nickname: partySettings().nickname,
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  reset();
});
afterEach(() => closeAudenDb());

describe.each([
  ['computer to computer', (text: string) => text],
  ['computer to phone to computer', throughPhone],
])('%s', (_name, travel) => {
  it('brings back the library, the likes, the files here in their places, their listening and every setting', async () => {
    await seed();
    customise();
    const before = settings();
    const file = travel((await exportBackup()).text);
    await fresh({});
    reset();
    const summary = await restoreBackup(parseBackup(file));

    expect(summary.filesNotFound).toBe(0);
    expect(await titles('local:playlist:mix')).toEqual(['Stream', 'Only here', 'Last']);
    expect(await titles('local:playlist:liked')).toEqual(['Only here', 'Stream']);
    const db = await openAudenDb();
    expect((await db.getAll('playlist_entry')).filter((e) => e.playlistId === 'local:playlist:mix').map((e) => e.addedAt)).toEqual([1000, 1001, 1002]);
    const row = (await db.getAll('track')).find((t) => t.localUri === FILE)!;
    expect((await db.getAll('listening'))[0]!.tracks).toEqual([expect.objectContaining({ id: `auden:local:${row.id}`, plays: 2 })]);
    expect(settings()).toEqual(before);
  });

  it('closes up the places of files that are not here, and says how many', async () => {
    await seed();
    const file = travel((await exportBackup()).text);
    await fresh(null);
    const summary = await restoreBackup(parseBackup(file));
    expect(summary.filesNotFound).toBe(1);
    expect(await titles('local:playlist:mix')).toEqual(['Stream', 'Last']);
    expect((await (await openAudenDb()).getAll('playlist_entry')).filter((e) => e.playlistId === 'local:playlist:mix').map((e) => e.position).sort()).toEqual([0, 1]);
  });
});

describe('covers made here', () => {
  it('travel to another computer with their design and its pictures', async () => {
    await seed();
    const { text } = await exportBackup();
    await fresh(null);
    await restoreBackup(parseBackup(text));
    const db = await openAudenDb();
    expect(await db.get('playlist', 'local:playlist:mix')).toMatchObject({ coverUrl: artUrlOf(COVER), coverDesign: '{"n":1}', note: 'Mine' });
    expect(new Uint8Array((await db.get('local_art', COVER))!.bytes)).toEqual(new Uint8Array([1, 2, 3]));
    expect(await db.get('local_art', 'playlist-cover-image:local:playlist:mix:0')).toBeDefined();
  });

  it('stay on this computer when its own backup comes back from the phone', async () => {
    await seed();
    await restoreBackup(parseBackup(throughPhone((await exportBackup()).text)));
    const db = await openAudenDb();
    expect(await db.get('playlist', 'local:playlist:mix')).toMatchObject({ coverUrl: artUrlOf(COVER), coverDesign: '{"n":1}', note: 'Mine' });
    expect((await db.getAllKeys('local_art')).sort()).toEqual(['playlist-cover-image:local:playlist:mix:0', COVER]);
  });

  it('draws the mosaic again of a list that came with none, and of no other', async () => {
    await seed();
    await (await openAudenDb()).put('playlist', { id: 'local:playlist:plain', title: 'Plain', createdAt: 1, updatedAt: 1, pinned: false, sourceId: null, coverUrl: artUrlOf('playlist:local:playlist:plain:abc') });
    const { text } = await exportBackup();
    await fresh(null);
    drawn.length = 0;
    await restoreBackup(parseBackup(text));
    expect(drawn).toEqual(['local:playlist:plain']);
    // Once more at the next start, and never again.
    finishMosaics();
    await vi.waitFor(() => expect(drawn).toHaveLength(2));
    finishMosaics();
    await new Promise((r) => setTimeout(r, 20));
    expect(drawn).toHaveLength(2);
  });

  it('never write over a picture that is not theirs', async () => {
    await seed();
    const file = parseBackup((await exportBackup()).text);
    file.pc!.covers![0]!.pictures.push({ key: 'album:other', mime: 'image/png', data: 'AAAA' });
    await restoreBackup(file);
    expect(await (await openAudenDb()).get('local_art', 'album:other')).toBeUndefined();
  });
});

describe('phone to computer to phone', () => {
  const phone: Record<string, PrefValue> = {
    accent_color: p('string', 'white'),
    theme_mode: p('string', 'DARK'),
    home_local_weight: p('int', '47'),
    glass_opacity: p('float', '0.75'),
    repeat_mode: p('int', '2'),
    lyrics_sources: p('string', 'LRCLIB,SIMP_MUSIC'),
    lyrics_sources_seen: p('string', 'LYRICS_PLUS,BETTER_LYRICS,SIMP_MUSIC,KUGOU,LRCLIB,GENIUS'),
    pinned_playlists: p('string', 'local:playlist:sp_local_mix,local:offline:p1'),
    player_theme: p('string', 'LEGACY'),
    backdrop_motion: p('string', 'REACTIVE'),
    phone_only: p('string', 'SOMETHING_ONLY_THE_PHONE_HAS'),
    auden_profile: p('string', JSON.stringify({ id: 'x', name: 'Ana', nameIsDefault: false, photo: '/data/user/0/me.jpg', partyUserId: 'u', connectRoom: 'ab'.repeat(16), createdAt: 1, migratedFrom: 'google' })),
  };
  const backup = () => parseBackup(JSON.stringify({ app: 'auden', version: 2, versionName: '2.4.2', exportedAt: '2026-12-01T00:00:00Z', settings: phone, listening: [], library: { tracks: [], playlists: [], entries: [], lyricsVariants: [], lyricsPrefs: [], spotifyMatches: [] } }));

  it('applies what this app has too, and changes nothing of the phone’s by itself', async () => {
    await restoreBackup(backup());
    expect(useUi.getState().theme).toBe('dark');
    expect(usePlayer.getState().repeat).toBe('all');
    expect(useProfile.getState().name).toBe('Ana');
    expect(usePins.getState().pinned).toEqual(['local:playlist:mix']);
    expect(useUi.getState()).toMatchObject({ playerTheme: 'colors', backdropMotion: 'animated' });
    const out = JSON.parse((await exportBackup()).text).settings;
    for (const [key, value] of Object.entries(phone)) expect([key, out[key]]).toEqual([key, value]);
  });

  it('takes the changes made here, and only those', async () => {
    await restoreBackup(backup());
    useUi.getState().setTheme('light');
    useUi.getState().setPlayerTheme('blur');
    useProfile.getState().setName('Eva');
    const out = JSON.parse((await exportBackup()).text).settings;
    expect(out.theme_mode).toEqual(p('string', 'LIGHT'));
    expect(JSON.parse(out.auden_profile.value)).toMatchObject({ name: 'Eva', photo: '/data/user/0/me.jpg', partyUserId: 'u', connectRoom: 'ab'.repeat(16) });
    expect(out.accent_color).toEqual(phone.accent_color);
    expect(out.phone_only).toEqual(phone.phone_only);
    expect(out.player_theme).toEqual(p('string', 'SIMPLE'));
    expect(out.backdrop_motion).toEqual(phone.backdrop_motion);
  });

  it('writes every setting it shares in the type the phone reads, and no secret', () => {
    const out = currentSettings({});
    for (const key of SHARED_KEYS) if (key !== 'auden_profile') expect([key, ['bool', 'int', 'float', 'string', 'stringSet'].includes(out[key]?.type ?? '')]).toEqual([key, true]);
    expect(Object.keys(out).filter((k) => /token|secret|password|api_key|spdc/.test(k))).toEqual([]);
  });

  it('a value it cannot read costs only that value', async () => {
    const file = backup();
    file.settings = { theme_mode: p('string', 'PURPLE'), repeat_mode: p('int', 'x'), equalizer_bands: p('string', 'a,,3'), recent_sources: p('string', '{'), pc_settings: p('string', '[1'), hide_recents: p('bool', 'true') };
    await restoreBackup(file);
    expect(useUi.getState().theme).toBe('system');
    expect(useHomeSettings.getState().hideRecents).toBe(true);
  });
});
