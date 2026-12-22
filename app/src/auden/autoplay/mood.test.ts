import { describe, expect, it } from 'vitest';
import { djTrack } from '../dj/model';
import { discoverFrom, family, interleave, knownIds, moodIds, tasteOf } from './mood';

describe('AutoPlay moods', () => {
  it('reads a genre tag as a family', () => {
    expect(family('Traditional Mexicano')).toBe('regional mexicano');
    expect(family('Rap/Hip Hop')).toBe('hip hop');
    expect(family('Films/Games')).toBeNull();
    expect(family('Indie Rock')).toBe('alternative');
  });
  it('keeps one song of an artist per turn', () => {
    expect(interleave([['A', 'A'], ['B']], (x) => x, 1)).toEqual(['A', 'B']);
  });
  it('offers the base chips only with something played, then the genres', () => {
    const tracks = [djTrack({ id: 'a', title: 'a', artist: 'x', genre: 'Rock', plays: 3 })];
    expect(moodIds(tracks, tasteOf(tracks, () => []))).toEqual(['known', 'popular', 'discover', 'obscure', 'genre:rock']);
    expect(moodIds([], tasteOf([], () => []))).toEqual([]);
  });
  it('knows only streamed songs, and discovers only unheard ones', () => {
    const tracks = [djTrack({ id: 'a', title: 'a', artist: 'x', plays: 2 }), djTrack({ id: 'f', title: 'f', artist: 'y', plays: 2, localUri: 'x' })];
    expect(knownIds(tracks, 'x', 0, () => 0)).toEqual(['a']);
    const radios = [[{ videoId: 'a' }, { videoId: 'b' }], [{ videoId: 'b' }, { videoId: 'c' }]];
    expect(discoverFrom(radios, tracks, new Set(), () => 'z', false, () => 0).map((t) => t.videoId)).toEqual(['b', 'c']);
    expect(discoverFrom(radios, tracks, new Set(), () => 'z', true, () => 0).map((t) => t.videoId)).toEqual(['c']);
  });
});
