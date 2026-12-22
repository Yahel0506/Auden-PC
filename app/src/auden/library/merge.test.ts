import { describe, expect, it } from 'vitest';
import { mergeByTitle, type Tile } from './merge';

const tile = (title: string, to: string | null = null): Tile => ({ key: `${title}-${to}`, title, subtitle: '', thumbnail: null, to });

describe('mergeByTitle', () => {
  it('keeps the account entry for a name both hold and sorts by title', () => {
    const merged = mergeByTitle([tile('Zeta', '/a'), tile('nova lane', '/b')], [tile('Nova Lane'), tile('Alpha')]);
    expect(merged.map((t) => t.title)).toEqual(['Alpha', 'nova lane', 'Zeta']);
    expect(merged[1]!.to).toBe('/b');
  });
  it('is the device alone when the account has nothing', () => {
    expect(mergeByTitle([], [tile('B'), tile('A')]).map((t) => t.title)).toEqual(['A', 'B']);
  });
});
