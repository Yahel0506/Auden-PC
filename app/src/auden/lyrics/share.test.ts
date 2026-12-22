import { describe, expect, it } from 'vitest';
import { fitsOnCard, passage, wrap } from './share';

describe('the lyrics card', () => {
  it('holds 250 characters and no more', () => {
    expect(fitsOnCard(200, 'x'.repeat(50))).toBe(true);
    expect(fitsOnCard(200, 'x'.repeat(51))).toBe(false);
  });
  it('keeps song order and marks skipped lines, not blank ones', () => {
    expect(passage(['a', 'b', '', 'c', 'd'], new Set([4, 1, 0]))).toEqual(['a', 'b', null, 'd']);
    expect(passage(['b', '', 'c'], new Set([0, 2]))).toEqual(['b', 'c']);
  });
  it('wraps at words and breaks a word longer than a row', () => {
    expect(wrap('one two three', (s) => s.length, 7)).toEqual(['one two', 'three']);
    expect(wrap('abcdefgh', (s) => s.length, 3)).toEqual(['abc', 'def', 'gh']);
  });
});
