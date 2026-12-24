import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YouTubeBlockedError } from '@/playback/youtube/blocked';
import { isMatching, matchAll, SearchDownError } from './matchAll';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const never = () => new Promise<never>(() => undefined);
const numbers = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('matchAll', () => {
  it('goes on past a search that never answers, and says which one it was', async () => {
    const progress = vi.fn();
    const run = matchAll(numbers(10), (n) => (n === 3 ? never() : Promise.resolve(n === 5 ? null : `m${n}`)), { onProgress: progress });
    await vi.advanceTimersByTimeAsync(20_000);
    const { found, failed } = await run;
    expect([...failed]).toEqual([3]);
    expect(found[5]).toBeNull();
    expect(found[9]).toBe('m9');
    expect(progress).toHaveBeenLastCalledWith(10, 10);
  });

  it('gives up on a long list when nothing answers any more', async () => {
    const find = vi.fn(never);
    const run = matchAll(numbers(500), find).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await run).toBeInstanceOf(SearchDownError);
    expect(find.mock.calls.length).toBeLessThan(20);
  });

  it('stops at the first refusal of the whole connection, and nothing moves after', async () => {
    const progress = vi.fn();
    let answer!: (v: string) => void;
    const find = vi.fn((n: number) => (n === 0 ? new Promise<string>((r) => (answer = r)) : Promise.reject(new YouTubeBlockedError())));
    await expect(matchAll(numbers(50), find, { onProgress: progress })).rejects.toBeInstanceOf(YouTubeBlockedError);
    expect(isMatching()).toBe(false);
    answer('late');
    await vi.advanceTimersByTimeAsync(10);
    expect(progress).not.toHaveBeenCalled();
    expect(find).toHaveBeenCalledTimes(4);
  });

  it('stops at once when told to, with a search still out', async () => {
    const controller = new AbortController();
    const find = vi.fn(never);
    const run = matchAll(numbers(50), find, { signal: controller.signal }).catch((e: unknown) => e);
    controller.abort();
    expect((await run as Error).name).toBe('AbortError');
    expect(find).toHaveBeenCalledTimes(4);
  });
});
