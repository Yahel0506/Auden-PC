import { create } from 'zustand';

// Port of dev/auden/offline/OfflineState.kt: when the app holds back from the network, and why.

export type OfflineReason = 'ONLINE' | 'MANUAL' | 'NO_NETWORK' | 'UNREACHABLE';

const FAILURES_TO_GO_OFFLINE = 2;
const RECHECK_OK_MS = 20_000;
const BACKOFF_START_MS = 2_000;
const BACKOFF_MAX_MS = 10_000;
const PROBE_TIMEOUT_MS = 3_000;
const MANUAL_KEY = 'auden:offline:manual';
const STREAM_KEY = 'auden:offline:stream';

const read = (key: string) => typeof localStorage !== 'undefined' && localStorage.getItem(key) === '1';
const write = (key: string, on: boolean) => typeof localStorage !== 'undefined' && localStorage.setItem(key, on ? '1' : '0');

interface NetState {
  network: boolean;
  reachable: boolean;
  /** Chosen by the listener: it stays until taken off. */
  manual: boolean;
  /** Whether a manual offline mode may still stream. */
  streamWhenManual: boolean;
  setManual: (manual: boolean) => void;
  setStreamWhenManual: (on: boolean) => void;
}

export const useNet = create<NetState>()((set) => ({
  network: typeof navigator === 'undefined' || navigator.onLine !== false,
  reachable: true,
  manual: read(MANUAL_KEY),
  streamWhenManual: read(STREAM_KEY),
  setManual: (manual) => (write(MANUAL_KEY, manual), set({ manual })),
  setStreamWhenManual: (streamWhenManual) => (write(STREAM_KEY, streamWhenManual), set({ streamWhenManual })),
}));

type Flags = Pick<NetState, 'network' | 'reachable' | 'manual' | 'streamWhenManual'>;

export const reasonOf = (s: Flags): OfflineReason => (s.manual ? 'MANUAL' : !s.network ? 'NO_NETWORK' : !s.reachable ? 'UNREACHABLE' : 'ONLINE');
/** Nothing is to be fetched: offline, unless that was chosen and streaming was allowed with it. */
export const remoteBlockedOf = (s: Flags): boolean => {
  const reason = reasonOf(s);
  return reason !== 'ONLINE' && !(reason === 'MANUAL' && s.streamWhenManual && s.network && s.reachable);
};
export const remoteBlocked = (): boolean => remoteBlockedOf(useNet.getState());

/** Whether the internet answers: an opaque response from an empty page is an answer. */
export async function probeInternet(): Promise<boolean> {
  try {
    await fetch('https://www.gstatic.com/generate_204', { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return true;
  } catch {
    return false;
  }
}

/** Ask again at once (a tap on "retry", a network that came back). */
let nudge: () => void = () => {};
export const recheck = (): void => nudge();

/** Watches the network while the window is seen; returns how to stop. */
export function watchNetwork(probe: () => Promise<boolean> = probeInternet): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let running = false;
  let failures = 0;
  let backoff = BACKOFF_START_MS;

  const later = (ms: number) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void check(), ms);
  };
  const check = async () => {
    if (stopped || running || document.visibilityState === 'hidden' || !useNet.getState().network) return;
    running = true;
    const ok = await probe();
    running = false;
    if (stopped) return;
    if (ok) {
      failures = 0;
      backoff = BACKOFF_START_MS;
      useNet.setState({ reachable: true });
      later(RECHECK_OK_MS);
    } else {
      failures++;
      if (failures >= FAILURES_TO_GO_OFFLINE) useNet.setState({ reachable: false });
      later(backoff);
      backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
    }
  };
  const now = () => {
    failures = 0;
    backoff = BACKOFF_START_MS;
    clearTimeout(timer);
    void check();
  };
  const up = () => (useNet.setState({ network: true }), now());
  const down = () => {
    clearTimeout(timer);
    // The next network is probed before it is believed.
    useNet.setState({ network: false, reachable: false });
  };
  const seen = () => (document.visibilityState === 'hidden' ? clearTimeout(timer) : now());

  nudge = now;
  window.addEventListener('online', up);
  window.addEventListener('offline', down);
  document.addEventListener('visibilitychange', seen);
  void check();
  return () => {
    stopped = true;
    clearTimeout(timer);
    nudge = () => {};
    window.removeEventListener('online', up);
    window.removeEventListener('offline', down);
    document.removeEventListener('visibilitychange', seen);
  };
}
