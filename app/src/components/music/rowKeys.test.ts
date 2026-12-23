// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import type { Track } from '@/data/music/types';
import { rowKeys } from './TrackList';

const list = (...ids: string[]) => ids.map((videoId) => ({ videoId }) as Track);

it('keeps each remaining row on its own song when one is removed, and tells repeats apart', () => {
  expect(rowKeys(list('b', 'c'))).toEqual(rowKeys(list('a', 'b', 'c')).slice(1));
  expect(rowKeys(list('a', 'a'))).toEqual(['a#0', 'a#1']);
});
