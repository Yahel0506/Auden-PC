import { describe, expect, it } from 'vitest';
import { line } from '@/lyrics/model';
import { fitsOnCard, passage, revealed, wordsOf, wrap } from './share';

describe('the lyrics card', () => {
  it('holds 250 characters and no more', () => {
    expect(fitsOnCard(200, 'x'.repeat(50))).toBe(true);
    expect(fitsOnCard(200, 'x'.repeat(51))).toBe(false);
  });
  it('keeps song order and marks skipped lines, not blank ones', () => {
    expect(passage(['a', 'b', '', 'c', 'd'], new Set([4, 1, 0]))).toEqual([0, 1, null, 4]);
    expect(passage(['b', '', 'c'], new Set([0, 2]))).toEqual([0, 2]);
  });
  it('wraps at words, and inside one where there is no other place', () => {
    expect(wrap('one two three', (s) => s.length, 7)).toEqual(['one two', 'three']);
    expect(wrap('abcdefgh', (s) => s.length, 3)).toEqual(['abc', 'def', 'gh']);
    expect(wrap('夜に駆ける', (s) => s.length, 2)).toEqual(['夜に', '駆け', 'る']);
    expect(wrap('', (s) => s.length, 2)).toEqual([]);
  });
  it('lights the letters of each word as it is sung, and creeps over the pause to the next', () => {
    const word = (text: string, startMs: number, endMs: number) => ({ text, startMs, endMs, syllables: [] });
    const words = wordsOf(line(1000, 'la la land', { words: [word('la', 1000, 1200), word('la', 1200, 1400), word('land', 1600, 2000)] }));
    expect(words.map((w) => [w.from, w.to])).toEqual([[0, 2], [3, 5], [6, 10]]);
    expect(revealed(words, 900)).toBe(0);
    expect(revealed(words, 1100)).toBe(1);
    expect(revealed(words, 1500)).toBe(5.5);
    expect(revealed(words, 1800)).toBe(8);
    expect(revealed(words, 5000)).toBe(10);
  });
});
