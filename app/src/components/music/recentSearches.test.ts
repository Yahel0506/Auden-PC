import { describe, expect, it } from 'vitest';
import { withQuery } from './recentSearches';

describe('withQuery', () => {
  it('puts the newest first and drops a repeat whatever its case', () => {
    expect(withQuery(['b', 'Rock', 'a'], 'rock')).toEqual(['rock', 'b', 'a']);
  });
  it('ignores a blank query and keeps ten', () => {
    expect(withQuery(['a'], '  ')).toEqual(['a']);
    const ten = Array.from({ length: 10 }, (_, i) => `q${i}`);
    expect(withQuery(ten, 'new')).toHaveLength(10);
    expect(withQuery(ten, 'new')[0]).toBe('new');
  });
});
