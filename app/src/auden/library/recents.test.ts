// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { GENERATED_KINDS } from '@/auden/home/topPicks';
import type { QueueEntry } from '@/playback/queue/timeline';
import { cleanRecents, recentHref, recentOf, recentOfEntry, withoutPhoneCopies, withRecent, type RecentList } from './recents';

const list = (id: string): RecentList => ({ kind: 'album', id, title: id, thumbnail: null });

describe('recents', () => {
  it('knows lists, not loose songs or searches', () => {
    expect(recentOf({ title: 'A', type: 'album', id: 'MPREb1' }, null)?.kind).toBe('album');
    expect(recentOf({ title: 'P', type: 'playlist', id: 'spotify:xyz' }, null)).toMatchObject({ kind: 'spotify', id: 'xyz' });
    expect(recentOf({ title: 'Mine', type: 'library', id: 'pl-1' }, null)?.kind).toBe('local');
    expect(recentOf({ title: 'Folder', type: 'library', id: 'local:folders:x' }, null)).toBeNull();
    for (const id of ['RDAMVMabc123', 'x']) expect(recentOf({ title: 'X Radio', type: 'radio', id }, null)).toBeNull();
    expect(recentOf({ title: 'Recently played', type: 'library', id: 'recent' }, null)).toBeNull();
    expect(recentOf({ title: 'Auden DJ', type: 'other', id: 'dj' }, null)).toBeNull();
    expect(recentOf({ title: 'q', type: 'search' }, null)).toBeNull();
  });
  it('an artist goes by their own name and picture, not by the song playing', () => {
    const source = { title: 'Mora: Top Songs', type: 'artist' as const, id: 'UC1', name: 'Mora', image: 'photo' };
    expect(recentOf(source, 'song cover')).toEqual({ kind: 'artist', id: 'UC1', title: 'Mora', thumbnail: 'photo' });
    expect(recentOf({ title: 'Mora: Top Songs', type: 'artist', id: 'UC1' }, null)).toBeNull();
  });
  it('counts only what was played from its list, not a song queued from it nor what Autoplay added', () => {
    const entry = (tier: QueueEntry['tier']) => ({ entryId: '1', tier, source: { title: 'A', type: 'album', id: 'MPREb1' }, track: { thumbnail: null } }) as unknown as QueueEntry;
    expect(recentOfEntry(entry('context'))?.id).toBe('MPREb1');
    expect(recentOfEntry(entry('user'))).toBeNull();
    expect(recentOfEntry(entry('autoplay'))).toBeNull();
  });
  it('each opens the page it was played from', () => {
    const href = (source: Parameters<typeof recentOf>[0]) => recentHref(recentOf(source, null)!);
    expect(href({ title: 'D', type: 'library', id: 'local:albums:a & b' })).toBe('/library/albums?group=a+%26+b');
    expect(href({ title: 'D', type: 'library', id: 'local:artists:mora' })).toBe('/library/artists?group=mora');
    expect(href({ title: 'M', type: 'library', id: 'local:playlist:liked' })).toBe('/local/playlist/local%3Aplaylist%3Aliked');
    expect(href({ title: 'Mix', type: 'playlist', id: GENERATED_KINDS[0]! })).toBe(`/toppick/${GENERATED_KINDS[0]}`);
    expect(href({ title: 'P', type: 'playlist', id: 'VLPL1' })).toBe('/playlist/VLPL1');
  });
  it('clears the radios, DJ sessions and song history an older version kept', () => {
    const old = [list('a'), { ...list('r'), kind: 'radio' }, { ...list('d'), kind: 'dj' }, { ...list('recent'), kind: 'local' }];
    expect(cleanRecents(old).map((r) => r.id)).toEqual(['a']);
    expect(cleanRecents(undefined)).toEqual([]);
  });
  it('puts the newest first, drops a repeat and keeps twenty', () => {
    expect(withRecent([list('a'), list('b')], list('b')).map((r) => r.id)).toEqual(['b', 'a']);
    const many = Array.from({ length: 20 }, (_, i) => list(`l${i}`));
    expect(withRecent(many, list('new'))).toHaveLength(20);
  });
  it('the copies the phone’s names left become the list they were, once, or go', () => {
    const local = (id: string, title = id): RecentList => ({ kind: 'local', id, title, thumbnail: null });
    const lists = [{ id: 'local:playlist:7', title: 'Mine', sourceId: null }, { id: 'local:playlist:liked', title: 'Liked', sourceId: null }];
    const kept = [local('local:playlist:sp_local_7', 'Old name'), list('MPREb1'), local('local:playlist:7', 'Mine'), local('local:playlist:sp_local_9'), local('local:offline:liked'), local('local:offline:all')];
    expect(withoutPhoneCopies(kept, lists).map((r) => [r.kind, r.id, r.title])).toEqual([
      ['local', 'local:playlist:7', 'Mine'],
      ['album', 'MPREb1', 'MPREb1'],
      ['local', 'local:playlist:liked', 'Liked'],
    ]);
    // Nothing of the phone's: the same list, untouched, also where a playlist of it is not in the library.
    const own = [local('local:playlist:gone')];
    expect(withoutPhoneCopies(own, lists)).toBe(own);
  });
});
