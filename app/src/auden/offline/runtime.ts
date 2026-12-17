// Stub: offline downloads arrive in block 8 (web: auden/offline/...)

/** The offline runtime as the PC port sees it; `supported` stays false until block 8 lands. */
export interface OfflineRuntime {
  supported: boolean;
}

export function getOfflineRuntime(): OfflineRuntime {
  return { supported: false };
}
