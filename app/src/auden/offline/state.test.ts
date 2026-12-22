// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reasonOf, remoteBlockedOf, useNet, watchNetwork } from './state';

const flags = { network: true, reachable: true, manual: false, streamWhenManual: false };

describe('offline mode', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useNet.setState(flags);
  });
  afterEach(() => vi.useRealTimers());

  it('names why, and only a chosen offline may still stream', () => {
    expect(reasonOf(flags)).toBe('ONLINE');
    expect(reasonOf({ ...flags, reachable: false })).toBe('UNREACHABLE');
    expect(reasonOf({ ...flags, network: false, reachable: false })).toBe('NO_NETWORK');
    expect(remoteBlockedOf({ ...flags, manual: true })).toBe(true);
    expect(remoteBlockedOf({ ...flags, manual: true, streamWhenManual: true })).toBe(false);
    expect(remoteBlockedOf({ ...flags, manual: true, streamWhenManual: true, reachable: false })).toBe(true);
  });

  it('goes offline after two failures in a row and back at the first answer', async () => {
    const answers = [false, false, true];
    const stop = watchNetwork(async () => answers.shift() ?? true);
    await vi.advanceTimersByTimeAsync(0);
    expect(useNet.getState().reachable).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(useNet.getState().reachable).toBe(false);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(useNet.getState().reachable).toBe(true);
    stop();
  });
});
