import { describe, expect, it } from 'vitest';
import { sortedForLibrary, type Sortable } from './sort';

// FolderSortDirectionTest.kt: a date sort runs either way and an undated file goes last in both.
const song = (title: string, addedAt: number | null, modifiedAt: number | null = null): Sortable => ({ title, addedAt, modifiedAt });
const songs = [song('old', 100, 5), song('none', null, null), song('new', 300, 9), song('mid', 200, 7)];
const names = (order: Parameters<typeof sortedForLibrary>[1]) => sortedForLibrary(songs, order).map((s) => s.title);

describe('sortedForLibrary', () => {
  it('date added runs newest first or oldest first', () => {
    expect(names('added')).toEqual(['new', 'mid', 'old', 'none']);
    expect(names('added-oldest')).toEqual(['old', 'mid', 'new', 'none']);
  });
  it('date modified runs newest first or oldest first', () => {
    expect(names('modified')).toEqual(['new', 'mid', 'old', 'none']);
    expect(names('modified-oldest')).toEqual(['old', 'mid', 'new', 'none']);
  });
  it('title runs A to Z or Z to A, ignoring case', () => {
    const list = [song('beta', 1), song('Alpha', 2), song('gamma', 3)];
    expect(sortedForLibrary(list, 'title-asc').map((s) => s.title)).toEqual(['Alpha', 'beta', 'gamma']);
    expect(sortedForLibrary(list, 'title-desc').map((s) => s.title)).toEqual(['gamma', 'beta', 'Alpha']);
  });
  it('does not change the list it is given', () => {
    const before = songs.map((s) => s.title);
    sortedForLibrary(songs, 'title-desc');
    expect(songs.map((s) => s.title)).toEqual(before);
  });
});
