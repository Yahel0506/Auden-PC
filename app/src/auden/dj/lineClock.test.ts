import { expect, it } from 'vitest';
import { HOLD_MS, LEAVE_MS, WORD_MS, lineAt } from './lineClock';

it('brings a line in word by word, holds it, lets it go and moves on, round and round', () => {
  const words = [3, 5];
  const first = 3 * WORD_MS + HOLD_MS + LEAVE_MS;
  expect(lineAt(words, 0)).toEqual({ line: 0, wordsIn: 0, leaving: false });
  expect(lineAt(words, WORD_MS * 2)).toEqual({ line: 0, wordsIn: 2, leaving: false });
  expect(lineAt(words, WORD_MS * 3)).toEqual({ line: 0, wordsIn: 3, leaving: false });
  expect(lineAt(words, WORD_MS * 3 + HOLD_MS)).toEqual({ line: 0, wordsIn: 3, leaving: true });
  expect(lineAt(words, first + WORD_MS)).toEqual({ line: 1, wordsIn: 1, leaving: false });
  expect(lineAt(words, first + 5 * WORD_MS + HOLD_MS + LEAVE_MS)).toEqual({ line: 0, wordsIn: 0, leaving: false });
});
