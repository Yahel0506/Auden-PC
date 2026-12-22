import type { QueueEntry } from '@/playback/queue/timeline';

/** A row taken out of the queue, with the neighbours it had, so Undo finds its place whatever moved meanwhile. */
export interface RemovedEntry {
  entry: QueueEntry;
  afterId: string | null;
  beforeId: string | null;
}

/** What is needed to put the rows at [indices] back. */
export function removedEntries(queue: readonly QueueEntry[], indices: readonly number[]): RemovedEntry[] {
  return [...new Set(indices)]
    .filter((i) => i >= 0 && i < queue.length)
    .sort((a, b) => a - b)
    .map((i) => ({ entry: queue[i]!, afterId: queue[i - 1]?.entryId ?? null, beforeId: queue[i + 1]?.entryId ?? null }));
}

/**
 * The queue with [removed] back in it. Each row goes after the one it followed, else before the one it preceded, else at
 * the end; never at or before the playing one, and never twice.
 */
export function restoredQueue(queue: readonly QueueEntry[], index: number, removed: readonly RemovedEntry[]): QueueEntry[] {
  const next = [...queue];
  for (const { entry, afterId, beforeId } of removed) {
    const find = (id: string | null) => (id === null ? -1 : next.findIndex((e) => e.entryId === id));
    if (find(entry.entryId) >= 0) continue;
    const after = find(afterId);
    const before = find(beforeId);
    const at = after >= 0 ? after + 1 : before >= 0 ? before : next.length;
    next.splice(Math.max(index + 1, at), 0, entry);
  }
  return next;
}
