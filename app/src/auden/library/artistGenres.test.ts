// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appleGenreOf, appleGenres, genreFromSearch, matchKey, resetArtistGenres } from './artistGenres';

const answer = (name: string, genre?: string) => JSON.stringify({ results: [{ artistName: 'Someone Else', primaryGenreName: 'Rock' }, { artistName: name, primaryGenreName: genre }] });

beforeEach(() => {
  localStorage.clear();
  resetArtistGenres();
});

describe('genreFromSearch', () => {
  it('takes the genre of the result with the same name, ignoring case, accents and "$"', () => {
    expect(genreFromSearch(answer('Rosalía', 'Pop'), 'rosalia')).toBe('Pop');
    expect(matchKey('A$AP Rocky')).toBe(matchKey('asap rocky'));
  });
  it('is empty when Apple has no artist by that name, and null when the body is not an answer', () => {
    expect(genreFromSearch(answer('Other', 'Pop'), 'Nobody')).toBe('');
    expect(genreFromSearch('not json', 'x')).toBeNull();
  });
});

describe('appleGenreOf', () => {
  it('asks once and remembers the answer, also across runs', async () => {
    const get = vi.fn(async () => answer('Bad Bunny', 'Latin'));
    expect(await appleGenreOf('Bad Bunny', get)).toBe('Latin');
    expect(await appleGenreOf('bad bunny', get)).toBe('Latin');
    expect(get).toHaveBeenCalledTimes(1);
    resetArtistGenres();
    expect(await appleGenreOf('Bad Bunny', get)).toBe('Latin');
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('does not remember a failed request, so it is tried again', async () => {
    const get = vi.fn<(url: string) => Promise<string | null>>().mockResolvedValueOnce(null).mockResolvedValueOnce(answer('Duki', 'Hip-Hop/Rap'));
    expect(await appleGenreOf('Duki', get)).toBeNull();
    expect(await appleGenreOf('Duki', get)).toBe('Hip-Hop/Rap');
  });
  it('does not keep "no such artist" for the next run', async () => {
    const get = vi.fn(async () => answer('Other', 'Pop'));
    expect(await appleGenreOf('Nobody', get)).toBeNull();
    resetArtistGenres();
    await appleGenreOf('Nobody', get);
    expect(get).toHaveBeenCalledTimes(2);
  });
});

describe('appleGenres', () => {
  it('names the artists it found, by lower-case name', async () => {
    const get = async (url: string) => (url.includes('Duki') ? answer('Duki', 'Hip-Hop/Rap') : null);
    const out = await appleGenres(['Duki', 'Unknown'], get);
    expect([...out]).toEqual([['duki', ['Hip-Hop/Rap']]]);
  });
});
