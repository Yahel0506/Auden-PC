// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { recentOf, withRecent, type RecentList } from './recents';

const list = (id: string): RecentList => ({ kind: 'album', id, title: id, thumbnail: null });

describe('recents', () => {
  it('knows lists, not loose songs or searches', () => {
    expect(recentOf({ title: 'A', type: 'album', id: 'MPREb1' }, null)?.kind).toBe('album');
    expect(recentOf({ title: 'P', type: 'playlist', id: 'spotify:xyz' }, null)).toMatchObject({ kind: 'spotify', id: 'xyz' });
    expect(recentOf({ title: 'Mine', type: 'library', id: 'pl-1' }, null)?.kind).toBe('local');
    expect(recentOf({ title: 'Folder', type: 'library', id: 'local:folders:x' }, null)).toBeNull();
    expect(recentOf({ title: 'X Radio', type: 'radio', id: 'RDAMVMabc123' }, null)).toMatchObject({ kind: 'radio', id: 'abc123' });
    expect(recentOf({ title: 'q', type: 'search' }, null)).toBeNull();
  });
  it('puts the newest first, drops a repeat and keeps twenty', () => {
    expect(withRecent([list('a'), list('b')], list('b')).map((r) => r.id)).toEqual(['b', 'a']);
    const many = Array.from({ length: 20 }, (_, i) => list(`l${i}`));
    expect(withRecent(many, list('new'))).toHaveLength(20);
  });
});
