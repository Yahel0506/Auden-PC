// Stub: offline downloads arrive in block 8 (web: auden/offline/...)

/** Mirrors autoSync's OfflineReport: what the offline pass queued and what it is asking about. */
export interface OfflineSyncReport {
  queued: number;
  asking: number;
}

export interface OfflineSyncGate {
  isDue: (key: string) => boolean;
  stamp: (key: string, ok: boolean) => void;
  cancelled?: () => boolean;
  pause: () => Promise<void>;
}

/** Stub: nothing is synced until the offline runtime is supported (it is not, before block 8). */
export async function syncAllLive(_gate: OfflineSyncGate): Promise<OfflineSyncReport> {
  return { queued: 0, asking: 0 };
}
