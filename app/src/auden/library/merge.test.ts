import { describe, expect, it } from 'vitest';
import { mergeByTitle, type Tile } from './merge';

const tile = (title: string, to: string | null = null): Tile => ({ key: `${title}-${to}`, title, subtitle: '', thumbnail: null, to });

const dated = (title: string, addedAt?: number): Tile => ({ ...tile(title), addedAt });

describe('mergeByTitle', () => {
  it('keeps the account entry for a name both hold', () => {
    const merged = mergeByTitle([tile('nova lane', '/b')], [tile('Nova Lane')]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.to).toBe('/b');
  });
  it('runs newest first, undated after every dated one, ties in the order they came', () => {
    const merged = mergeByTitle([dated('A'), dated('B')], [dated('old', 10), dated('new', 30), dated('mid', 20)]);
    expect(merged.map((t) => t.title)).toEqual(['new', 'mid', 'old', 'A', 'B']);
  });
  it('is the device alone when the account has nothing', () => {
    expect(mergeByTitle([], [dated('x', 1), dated('y', 2)]).map((t) => t.title)).toEqual(['y', 'x']);
  });
});
