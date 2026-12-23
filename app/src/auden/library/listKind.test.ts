import { expect, it } from 'vitest';
import { albumLists, realPlaylists, type PlaylistSummary } from '../playlists/store';
import { isAlbumList, kindOf } from './listKind';

it('reads what a list is off its source, like the phone', () => {
  for (const id of ['MPREb_x', 'VLOLAK5uy_x', 'spotify:album:1', 'deezer:album:7']) expect(kindOf(id)).toBe('ALBUM');
  for (const id of [null, '', 'PLx', 'spotify:playlist:1', 'deezer:playlist:7']) expect(kindOf(id)).toBe('PLAYLIST');
});

it('believes the kind a backup brought, and derives it for lists restored before it was kept', () => {
  expect(isAlbumList({ kind: 'ALBUM', sourceId: null })).toBe(true);
  expect(isAlbumList({ kind: 'PLAYLIST', sourceId: 'MPREb_x' })).toBe(false);
  expect(isAlbumList({ sourceId: 'MPREb_x' })).toBe(true);
});

it('splits the lists in two, none lost', () => {
  const of = (id: string, sourceId: string | null) => ({ playlist: { id, sourceId }, count: 0, thumbnails: [] }) as unknown as PlaylistSummary;
  const all = [of('a', 'MPREb_x'), of('b', null), of('c', 'spotify:playlist:1')];
  expect(albumLists(all).map((s) => s.playlist.id)).toEqual(['a']);
  expect(realPlaylists(all).map((s) => s.playlist.id)).toEqual(['b', 'c']);
});
