import { YouTubeBlockedError } from '@/playback/youtube/blocked';

/** The searches stopped answering (offline, a throttle): whatever is being matched is given up rather than left to crawl. */
export class SearchDownError extends Error {
  constructor() {
    super('the searches are not answering');
  }
}

/** How long one search may take: an answer that never comes must not hold the whole list. */
export const SEARCH_TIMEOUT_MS = 20_000;
/** This many searches failing in a row is the service, not the songs. */
const FAILURES_IN_A_ROW = 8;

let inHand = 0;
/** Whether a list is being matched now: background searches (identifying a folder) wait for it, it is what was asked for. */
export const isMatching = (): boolean => inHand > 0;

/** Settles with [work], or rejects once [ms] have passed or [signal] aborts. */
export function within<T>(work: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const end = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      end();
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      end();
      reject(new DOMException('No answer in time', 'TimeoutError'));
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        end();
        resolve(value);
      },
      (error: unknown) => {
        end();
        reject(error);
      },
    );
  });
}

export interface MatchAllOptions {
  signal?: AbortSignal;
  /** Called after each item, found or not. */
  onProgress?: (done: number, total: number) => void;
  timeoutMs?: number;
}

/**
 * Looks every item up, 4 at a time (what the search tolerates), results in input order. An item [find] answered null
 * for has no match; one whose search failed or ran out of time is in `failed` instead: nobody could say. Throws
 * [SearchDownError] when nothing answers any more, and the signal's reason when stopped.
 */
export async function matchAll<S, R>(
  items: readonly S[],
  find: (item: S, index: number) => Promise<R | null>,
  { signal, onProgress, timeoutMs = SEARCH_TIMEOUT_MS }: MatchAllOptions = {},
): Promise<{ found: (R | null)[]; failed: Set<number> }> {
  const found: (R | null)[] = new Array<R | null>(items.length).fill(null);
  const failed = new Set<number>();
  let next = 0;
  let done = 0;
  let inARow = 0;
  let over = false;
  inHand++;
  try {
    await Promise.all(
      Array.from({ length: Math.min(4, items.length) }, async () => {
        while (next < items.length) {
          if (over) return;
          signal?.throwIfAborted();
          if (inARow >= FAILURES_IN_A_ROW) throw new SearchDownError();
          const i = next++;
          try {
            found[i] = await within(find(items[i]!, i), timeoutMs, signal);
            inARow = 0;
          } catch (error) {
            signal?.throwIfAborted();
            // Refused outright: every other search would be too.
            if (error instanceof YouTubeBlockedError) throw error;
            failed.add(i);
            inARow++;
          }
          // Given up elsewhere while this one was out: whoever asked is no longer listening.
          if (over) return;
          onProgress?.(++done, items.length);
        }
      }),
    );
  } finally {
    over = true;
    inHand--;
  }
  if (failed.size > 0 && failed.size === items.length) throw new SearchDownError();
  return { found, failed };
}
