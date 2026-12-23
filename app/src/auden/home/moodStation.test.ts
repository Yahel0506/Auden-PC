import { describe, expect, it } from 'vitest';
import type { MusicItem, Shelf } from '@/data/music/types';
import { chooseMoodPlaylists, regionHints } from './moodStation';
import { CORE_MOODS, MOODS } from './moods';

const playlist = (id: string): MusicItem => ({ kind: 'playlist', id, title: id, subtitle: '', artists: [], album: null, thumbnail: null, wide: false, durationSec: null, explicit: false });
const shelf = (title: string, ids: string[]): Shelf => ({ title, strapline: null, layout: 'square', items: ids.map(playlist), seeAll: null });

describe('mood stations', () => {
  it('has Apple\'s seven moods first and the activities after', () => {
    expect(CORE_MOODS).toBe(7);
    expect(MOODS.slice(0, 7).map((m) => m.id)).toEqual(['energy', 'relax', 'feeling_blue', 'feel_good', 'focus', 'heartbreak', 'love']);
    expect(MOODS).toHaveLength(28);
  });
  it('prefers the shelf that names the mood, then the listener\'s scene', () => {
    const shelves = [shelf('Pop romance', ['a']), shelf('Sad and lonely', ['b', 'c']), shelf('Latin romance', ['d'])];
    expect(chooseMoodPlaylists(shelves, { words: ['sad'] }, [], () => 0)?.map((i) => i.id).sort()).toEqual(['b', 'c']);
    expect(chooseMoodPlaylists(shelves, { words: [] }, ['latin'], () => 0)?.map((i) => i.id)).toEqual(['d']);
  });
  it('gives nothing when the category has no playlists', () => {
    expect(chooseMoodPlaylists([], { words: [] }, [])).toBeNull();
  });
  it('reads the scene from the system language', () => {
    expect(regionHints('es-MX')).toContain('reggaeton');
    expect(regionHints('en-US')).toEqual([]);
  });
});
