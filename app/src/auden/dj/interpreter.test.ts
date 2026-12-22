// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { interpret } from './interpreter';
import type { DjTrack } from './model';

const track = (id: string, artist: string): DjTrack => ({ id, title: id, artist }) as DjTrack;
const pool = [track('a', 'Zoé'), track('b', 'Prey')];
const answering = (body: string) => (async () => new Response(body)) as typeof fetch;

describe('the model reading of an ask', () => {
  it('holds its names against the library', async () => {
    const got = await interpret('el de siempre de los noventa', pool, 'es', { base: 'https://x', fetchImpl: answering('```json\n{"artists":["prey"],"decades":[1994]}\n```') });
    expect([got!.artist, got!.decade]).toEqual(['Prey', 1990]);
  });
  it('falls back to the keyword reading with no service or a bad answer', async () => {
    const plain = await interpret('pon Zoé', pool, 'es', { base: '' });
    expect(plain!.artist).toBe('Zoé');
    expect(await interpret('pon Zoé', pool, 'es', { base: 'https://x', fetchImpl: answering('nope') })).toEqual(plain);
  });
});
