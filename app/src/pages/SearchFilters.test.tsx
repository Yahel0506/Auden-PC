// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { MusicItem, SearchResults } from '@/data/music/types';
import { parseSearchFilter } from '@/data/music/searchFilter';
import { shelvesFor } from './SearchPage';

const item = (kind: MusicItem['kind'], id: string): MusicItem => ({ kind, id, title: id, subtitle: '', artists: [], album: null, thumbnail: null, wide: false, durationSec: null, explicit: false }) as MusicItem;
const results: SearchResults = {
  top: [item('artist', 'a')],
  songs: [item('song', 's')],
  artists: [item('artist', 'a')],
  albums: [item('album', 'al')],
  playlists: [item('playlist', 'p')],
  videos: [item('video', 'v')],
};

describe('search filters', () => {
  it('All keeps every group, in the page order', () => {
    expect(shelvesFor(results).map((s) => s.items[0]!.id)).toEqual(['a', 'al', 's', 'p', 'v']);
  });
  it.each([
    ['songs', 's'],
    ['videos', 'v'],
    ['albums', 'al'],
    ['artists', 'a'],
    ['playlists', 'p'],
  ] as const)('%s keeps only its own group', (filter, id) => {
    expect(shelvesFor(results, filter).map((s) => s.items[0]!.id)).toEqual([id]);
  });
  it('a filter with nothing in it leaves no shelf', () => {
    expect(shelvesFor({ ...results, songs: [] }, 'songs')).toEqual([]);
  });
  it('an unknown filter falls back to All', () => {
    expect(parseSearchFilter('nope')).toBe('all');
    expect(parseSearchFilter(null)).toBe('all');
    expect(parseSearchFilter('albums')).toBe('albums');
  });
});
