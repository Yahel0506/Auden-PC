// @vitest-environment happy-dom
import { beforeEach, expect, it } from 'vitest';
import { buildBackup, type Snapshot } from './export';
import { parseBackup } from './format';
import { holdExtras, readHeldExtras } from './passthrough';

const artist = { id: 'UCa', name: 'Nsqk', thumb: null, originService: 'SPOTIFY', originId: 'x', addedAt: 5 };
const list = (id: string) => ({ id, title: id, description: '', source: 'local', sourceId: null, thumbnailUrl: null, createdAt: 1, updatedAt: 1 });
const file = (library: object, rest: object = {}) =>
  parseBackup(JSON.stringify({ app: 'auden', version: 2, library: { playlists: [list('a')], ...library }, ...rest }));
const empty: Snapshot = { tracks: [], playlists: [], entries: [], lyricsVariants: [], lyricsPrefs: [], spotifyMatches: [], listening: [] };

beforeEach(() => localStorage.clear());

it('hands back the followed artists, the playlist origins and the nickname the phone sent', () => {
  const read = file({ followedArtists: [artist, { name: 'no id' }], playlistOrigins: [{ playlistId: 'a', snapshot: '["v"]' }, { playlistId: 'gone' }] }, { listenTogether: { nickname: 'Yo' } });
  holdExtras(read);
  const { file: out } = buildBackup({ ...empty, playlists: read.library!.playlists }, null, { heldExtras: readHeldExtras() });
  const back = parseBackup(JSON.stringify(out));
  expect(back.library!.followedArtists).toEqual([artist]);
  expect(back.library!.playlistOrigins).toEqual([{ playlistId: 'a', snapshot: '["v"]' }]);
  expect(back.listenTogether).toEqual({ nickname: 'Yo' });
});

it('leaves the fields out when the phone never sent them, and keeps the held ones when a later file lacks them', () => {
  expect(buildBackup(empty, null, { heldExtras: readHeldExtras() }).file.library).not.toHaveProperty('followedArtists');
  holdExtras(file({ followedArtists: [artist] }));
  holdExtras(file({}));
  expect(readHeldExtras().followedArtists).toEqual([artist]);
});
