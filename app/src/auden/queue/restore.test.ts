import { describe, expect, it } from 'vitest';
import type { QueueEntry } from '@/playback/queue/timeline';
import { removedEntries, restoredQueue } from './restore';

const q = (ids: string) => [...ids].map((id) => ({ entryId: id }) as QueueEntry);
const ids = (queue: QueueEntry[]) => queue.map((e) => e.entryId).join('');

describe('queue undo', () => {
  it('puts removed rows back where they were', () => {
    const queue = q('abcde');
    const removed = removedEntries(queue, [2, 3]);
    expect(ids(restoredQueue(q('abe'), 0, removed))).toBe('abcde');
  });
  it('never adds a row twice', () => {
    const removed = removedEntries(q('abcde'), [2, 3]);
    expect(ids(restoredQueue(restoredQueue(q('abe'), 0, removed), 0, removed))).toBe('abcde');
  });
  it('stays after the playing row when the neighbours are gone', () => {
    const removed = removedEntries(q('abcde'), [2, 3]);
    expect(ids(restoredQueue(q('e'), 0, removed))).toBe('ecd');
  });
});
