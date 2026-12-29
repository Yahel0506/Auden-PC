import { useMutation, useQuery } from '@tanstack/react-query';
import type { Track } from '@/data/music/types';
import type { QueueSource } from '@/playback/queue/timeline';
import { queryClient } from '@/lib/queryClient';

/**
 * The desktop app's own API (desktop/src/preload.ts), present only when
 * the site runs there. The bridge itself goes through window messages, as
 * with the extension; this is just the app's window behaviour.
 */
export interface DesktopSettings {
  /** Closing the window keeps BitChord running in the system tray (the menu bar on macOS). */
  closeToTray: boolean;
  /** Experimental Windows WASAPI Exclusive direct pass-through for external DACs / speakers. */
  bitPerfectAudio?: boolean;
  /** Specific WASAPI endpoint id, or null for automatic external output selection. */
  bitPerfectDeviceId?: string | null;
  /** When auto-selecting, only engage exclusive mode if an external DAC / speaker / headphone is active. */
  bitPerfectAutoExternalOnly?: boolean;
}

/** Bit-Perfect is Windows-only (WASAPI Exclusive). */
export type ExclusiveBackend = 'wasapi' | 'none';

export interface ExclusiveCapabilities {
  platform: string;
  osName: string;
  backend: ExclusiveBackend;
  backendLabel: string;
  decoderLabel: string;
  supported: boolean;
  reason?: string;
}

export interface ExclusiveOutputDevice {
  id: string;
  name: string;
  kind: string;
  enumerator: string;
  isDefault: boolean;
  isExternal: boolean;
  isBluetooth?: boolean;
  defaultSampleRateHz: number;
  defaultChannels: number;
  defaultBitDepth: number;
}

/** Returns true for Bluetooth audio endpoints, which always re-encode and cannot carry bit-perfect PCM. */
export function isBluetoothOutputDevice(
  device: Pick<ExclusiveOutputDevice, 'name' | 'enumerator' | 'isBluetooth'>,
): boolean {
  if (device.isBluetooth) return true;
  const enumerator = device.enumerator ?? '';
  const name = device.name ?? '';
  return /^bth/i.test(enumerator) || /bluetooth/i.test(enumerator) || /\bbluetooth\b/i.test(name) || /hands-free ag/i.test(name);
}

/** Excludes built-in/laptop speakers and Bluetooth devices from Bit-Perfect mode. */
export function isBitPerfectEligibleDevice(
  device: Pick<ExclusiveOutputDevice, 'name' | 'enumerator' | 'isExternal' | 'isBluetooth'>,
): boolean {
  return Boolean(device.isExternal) && !isBluetoothOutputDevice(device);
}

export interface ExclusiveAudioState {
  active: boolean;
  paused: boolean;
  ended: boolean;
  deviceLost: boolean;
  clockFlowing?: boolean;
  deviceId: string;
  deviceName: string;
  currentTimeSec: number;
  durationSec: number;
  sourceSampleRateHz: number;
  sourceBitDepth: number;
  sourceChannels: number;
  outputSampleRateHz: number;
  outputBitDepth: number;
  outputContainerBits: number;
  bufferFrames: number;
  latencyMs: number;
  error: string;
}

export interface ExclusiveStartResult {
  ok: boolean;
  error: string;
  fallbackReason?: string;
  state: ExclusiveAudioState;
}

export interface SavedPlayback {
  accountId: string | null;
  track: Track;
  aliasVideoIds?: string[];
  recentVideoIds?: string[];
  positionSec: number;
  durationSec: number;
  source: QueueSource | null;
  lastYtVideoId?: string | null;
  savedAt: number;
}

interface WindowControls {
  minimize(): void;
  maximize(): void;
  close(): void;
  /** Quits, whether or not closing goes to the tray. */
  quit?(): void;
  /** An editing command on the focused field. */
  edit?(command: EditCommand): void;
  /** One step in or out, or 0 for the app's own size. */
  zoom?(step: 1 | -1 | 0): void;
  /** The menus for the desktop's own menu bar; null is a separator. */
  setMenus?(menus: Array<{ label: string; items: Array<SystemMenuItem | null> }>): void;
  onMenuPick?(callback: (id: string) => void): () => void;
}

export interface SystemMenuItem {
  id: string;
  label: string;
  keys?: string;
  checked?: boolean;
  disabled?: boolean;
}

export type WindowButton = 'close' | 'minimize' | 'maximize';

export type EditCommand = 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll';

interface DesktopWindow {
  state(): Promise<{ maximized: boolean; fullscreen: boolean }>;
  setFullScreen(on: boolean): Promise<boolean>;
  onStateChange?(callback: (state: { maximized: boolean; fullscreen: boolean }) => void): () => void;
}

export type ThumbarAction = 'toggleShuffle' | 'previous' | 'togglePlay' | 'next' | 'cycleRepeat';
export type TrayAction =
  | 'togglePlay'
  | 'previous'
  | 'next'
  | 'toggleShuffle'
  | 'cycleRepeat'
  | 'repeatOff'
  | 'repeatAll'
  | 'repeatOne'
  | 'toggleMute'
  | 'toggleLike'
  | 'startRadio'
  | 'openArtist'
  | 'openSong';

export interface ThumbarState {
  hasTrack: boolean;
  playing: boolean;
  hasNext: boolean;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
}

export interface TrayState extends ThumbarState {
  muted: boolean;
  canRate: boolean;
  canRadio?: boolean;
  radioActive?: boolean;
  liked: boolean;
  title: string | null;
  artist: string | null;
  artworkUrl: string | null;
}

export interface TrayPlaylistOption {
  playlistId: string;
  title: string;
}

export type TrayRpcRequest =
  | { id: number; type: 'getPlaylists' }
  | { id: number; type: 'addToPlaylist'; playlistId: string };

export type TrayRpcResult = {
  id: number;
  ok: boolean;
  playlists?: TrayPlaylistOption[];
  error?: string;
};

export interface ListedDownloadFile {
  path: string;
  fileName: string;
  stem: string;
  ext: string;
  sizeBytes: number;
  mtimeMs: number;
  lyricsExt: 'ttml' | 'lrc' | null;
  animatedArtExt: string | null;
  hasCanvas?: boolean;
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  durationSec?: number;
  hasCover?: boolean;
  coverUrl?: string | null;
}

/** A folder of music as the app reads it: every song in it, and the picture and the words that are beside them, by folder. */
export interface ListedMusic {
  files: { relPath: string; size: number; modifiedAt: number }[];
  covers: Record<string, { relPath: string; modifiedAt: number }>;
  lyrics: Record<string, string[]>;
  errors: string[];
}

interface DesktopApi {
  /** The listener's folders of music, chosen in the system's dialog and read by the app itself, by id. */
  music?: {
    /** Null when the dialog is closed; `taken`, the folder it is, is in or has inside. */
    pick(): Promise<{ id: string; name: string } | { taken: string } | null>;
    list(id: string): Promise<ListedMusic | null>;
    there(ids: string[]): Promise<Record<string, boolean>>;
    remove(id: string): Promise<void>;
  };
  platform: string;
  /** What the system calls this computer: its name among the listener's devices until they give it another. */
  deviceName?: string;
  settings: {
    get(): Promise<DesktopSettings>;
    set(change: Partial<DesktopSettings>): Promise<DesktopSettings>;
  };
  paths?: {
    root(): Promise<string>;
  };
  downloads?: {
    /** Saves into Music/BitChord/songs; the full path, or null when refused. */
    save(name: string, extension: string, bytes: Uint8Array): Promise<string | null>;
    /** Saves lyrics (`.ttml` or `.lrc`) into Music/BitChord/lyrics; the full path, or null when refused. */
    saveLyrics?(name: string, extension: 'ttml' | 'lrc', content: string, songPath?: string): Promise<string | null>;
    /** Reads sidecar lyrics (`.ttml` or `.lrc`) saved in Music/BitChord/lyrics for a downloaded track path. */
    readLyrics?(path: string): Promise<{ ext: 'ttml' | 'lrc'; content: string } | null>;
    /** Saves animated cover art (`.mp4` / `.ts`) into Music/BitChord/thumbnails; the full path, or null when refused. */
    saveAnimatedArt?(name: string, extension: string, bytes: Uint8Array, songPath?: string): Promise<string | null>;
    /** Looks up saved animated art in Music/BitChord/thumbnails by song path, album, or title/artist. */
    findAnimatedArt?(query: {
      songPath?: string | null;
      title?: string | null;
      artist?: string | null;
      album?: string | null;
    }): Promise<{ fileName: string; ext: string; url: string } | null>;
    /** Saves the Spotify Canvas of a downloaded song beside its animated cover; the full path, or null when refused. */
    saveCanvas?(songPath: string, extension: string, bytes: Uint8Array): Promise<string | null>;
    /** The saved Canvas of a downloaded song, as an address the page can play. */
    findCanvas?(songPath: string): Promise<string | null>;
    /** Whether a saved song file still exists on disk. */
    exists?(path: string): Promise<boolean>;
    /** Lists saved songs on disk inside Music/BitChord/songs. */
    list?(): Promise<ListedDownloadFile[]>;
    /** Like list, plus the folders used before that can't be reached now (their songs are not in `files`). */
    listWithStatus?(): Promise<{ files: ListedDownloadFile[]; unavailable: string[] }>;
    /** The folder new downloads go to and every folder used before, with whether each is reachable. */
    folderStatus?(): Promise<DownloadFolderStatus | null>;
    /** Opens the system folder dialog and makes the pick the folder for new downloads. */
    pickFolder?(): Promise<SetDownloadFolderResult | null>;
    /** Goes back to Music/BitChord for new downloads; earlier folders stay known. */
    resetFolder?(): Promise<SetDownloadFolderResult | null>;
    /** Sizes by type over every reachable folder (caches include the window's). */
    storage?(): Promise<DownloadsStorage | null>;
    /** Empties real caches only (never songs, playlists, history or settings). */
    clearCaches?(): Promise<boolean>;
    /** Removes a saved song file (and matching sidecar lyrics) from disk. */
    remove?(path: string): Promise<boolean>;
    /** Shows a saved file in the file manager (the songs folder, given null). */
    reveal(path: string | null): Promise<boolean>;
  };
  config?: {
    get(): Promise<Record<string, unknown>>;
    set(patch: Record<string, unknown>): Promise<Record<string, unknown>>;
  };
  playback?: {
    get(): Promise<SavedPlayback | null>;
    set(state: SavedPlayback): Promise<SavedPlayback | null>;
    saveNow(state: SavedPlayback): void;
    updateThumbar?(state: ThumbarState): void;
    onThumbarAction?(callback: (action: ThumbarAction) => void): () => void;
    updateTray?(state: TrayState): void;
    onTrayAction?(callback: (action: TrayAction) => void): () => void;
    onTrayRpc?(callback: (request: TrayRpcRequest) => void): () => void;
    sendTrayRpcResult?(result: TrayRpcResult): void;
  };
  /** What the desktop draws for its programs: a menu bar of its own, and the order of a window's buttons. */
  systemChrome?: { menuBar: boolean; left: WindowButton[]; right: WindowButton[] };
  windowControls?: WindowControls;
  window?: DesktopWindow;
  openExternal?(url: string): void;
  exclusiveAudio?: {
    supported(): Promise<boolean>;
    capabilities?(): Promise<ExclusiveCapabilities | null>;
    listDevices(): Promise<ExclusiveOutputDevice[]>;
    state(): Promise<ExclusiveAudioState | null>;
    start(options: {
      path?: string;
      url?: string;
      bytes?: Uint8Array;
      deviceId?: string | null;
      autoExternalOnly?: boolean;
      startSec?: number;
      paused?: boolean;
    }): Promise<ExclusiveStartResult | null>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    seek(sec: number): Promise<void>;
    stop(): Promise<void>;
    onStateChange(callback: (state: ExclusiveAudioState) => void): () => void;
  };
  /** Software updates from the app's GitHub releases (desktop/src/updates.ts). */
  updates?: {
    snapshot(): Promise<UpdateSnapshot | null>;
    check(): Promise<UpdateSnapshot | null>;
    /** Offers betas or stops, and checks again. */
    setBetas(on: boolean): Promise<UpdateSnapshot | null>;
    download(): Promise<void>;
    cancel(): Promise<void>;
    install(): Promise<boolean>;
    openRelease(): Promise<void>;
    onChange(callback: (snapshot: UpdateSnapshot) => void): () => void;
  };
}

/** A release of Yahel0506/Auden-PC newer than this app (desktop/src/updateRelease.ts). */
export interface AvailableUpdate {
  version: string;
  releaseUrl: string;
  notes: string | null;
  asset: { name: string; url: string; size: number | null; sha256: string | null } | null;
}

export type UpdateDownload =
  | { state: 'idle' }
  | { state: 'downloading'; fraction: number | null }
  | { state: 'ready' }
  | { state: 'failed'; message: string };

/** Where software updates stand (desktop/src/updates.ts). */
export interface UpdateSnapshot {
  currentVersion: string;
  available: AvailableUpdate | null;
  download: UpdateDownload;
  /** How Install works here: nsis (Windows), dmg (macOS), appimage, deb or rpm (Linux); other has no package of ours. */
  installKind: 'nsis' | 'dmg' | 'appimage' | 'deb' | 'rpm' | 'other';
  /** Whether betas are offered too. */
  betas: boolean;
}

export interface DownloadFolderStatus {
  defaultPath: string;
  currentPath: string;
  currentAvailable: boolean;
  folders: { path: string; available: boolean; isDefault: boolean; current: boolean }[];
}
export type SetDownloadFolderResult =
  | { ok: true; status: DownloadFolderStatus }
  | { ok: false; reason: 'invalid' | 'missing' | 'not-writable' | 'canceled' };
export interface DownloadsStorage {
  songs: number;
  songCount: number;
  lyrics: number;
  animatedCovers: number;
  caches: number;
  images: number;
  database: number;
  appData: number;
  /** The disk new downloads go to; 0 when unknown. */
  diskTotal: number;
  diskFree: number;
}

export const desktop: DesktopApi | null =
  typeof window !== 'undefined' ? ((window as { bitchordDesktop?: DesktopApi }).bitchordDesktop ?? null) : null;

export const desktopSettingsKey = ['desktop', 'settings'] as const;
const settingsKey = desktopSettingsKey;
const exclusiveSupportedKey = ['desktop', 'exclusiveSupported'] as const;
const exclusiveCapabilitiesKey = ['desktop', 'exclusiveCapabilities'] as const;
export const exclusiveDevicesKey = ['desktop', 'exclusiveDevices'] as const;

/**
 * Bit-Perfect is hidden for now: Settings → Playback leaves out its section,
 * and the app reads the setting as off everywhere, so nobody is left with it
 * switched on and no way to switch it off. The saved choice is kept in the
 * desktop settings file; set this back to false to bring it all back.
 */
export const BIT_PERFECT_HIDDEN = true;

function withHiddenFeatures(settings: DesktopSettings | null): DesktopSettings | null {
  return settings && BIT_PERFECT_HIDDEN ? { ...settings, bitPerfectAudio: false } : settings;
}

const fetchDesktopSettings = async () => withHiddenFeatures(await desktop!.settings.get());

export function useDesktopSettings() {
  return useQuery({ queryKey: settingsKey, queryFn: fetchDesktopSettings, enabled: !!desktop, staleTime: Infinity });
}

export function getCachedDesktopSettings(): DesktopSettings | null {
  return queryClient.getQueryData<DesktopSettings>(settingsKey) ?? null;
}

export async function loadDesktopSettings(): Promise<DesktopSettings | null> {
  if (!desktop?.settings) return null;
  if (desktop.exclusiveAudio?.capabilities) {
    void queryClient
      .ensureQueryData({
        queryKey: exclusiveCapabilitiesKey,
        queryFn: async () => (await desktop!.exclusiveAudio!.capabilities!()) ?? fallbackExclusiveCapabilities(),
        staleTime: Infinity,
      })
      .catch(() => {});
  }
  const cached = getCachedDesktopSettings();
  if (cached) return cached;
  return queryClient.ensureQueryData({ queryKey: settingsKey, queryFn: fetchDesktopSettings, staleTime: Infinity }).catch(() => null);
}

export function useExclusiveSupported() {
  return useQuery({
    queryKey: exclusiveSupportedKey,
    queryFn: () => desktop!.exclusiveAudio!.supported(),
    enabled: Boolean(desktop?.exclusiveAudio),
    staleTime: Infinity,
  });
}

export function fallbackExclusiveCapabilities(platform = desktop?.platform ?? null): ExclusiveCapabilities {
  switch (platform) {
    case 'win32':
      return {
        platform: 'win32',
        osName: 'Windows',
        backend: 'wasapi',
        backendLabel: 'WASAPI Exclusive',
        decoderLabel: 'Windows Media Foundation (Native)',
        supported: false,
      };
    default:
      return {
        platform: platform ?? 'unknown',
        osName: platform ?? 'Desktop',
        backend: 'none',
        backendLabel: 'Native Exclusive Audio',
        decoderLabel: 'Chromium Media Engine',
        supported: false,
      };
  }
}

export function useExclusiveCapabilities() {
  return useQuery({
    queryKey: exclusiveCapabilitiesKey,
    queryFn: async () => (await desktop!.exclusiveAudio!.capabilities?.()) ?? fallbackExclusiveCapabilities(),
    enabled: Boolean(desktop?.exclusiveAudio),
    staleTime: Infinity,
  });
}

export function getCachedExclusiveCapabilities(): ExclusiveCapabilities {
  return queryClient.getQueryData<ExclusiveCapabilities>(exclusiveCapabilitiesKey) ?? fallbackExclusiveCapabilities();
}

export function useExclusiveDevices(enabled = true) {
  return useQuery({
    queryKey: exclusiveDevicesKey,
    queryFn: () => desktop!.exclusiveAudio!.listDevices(),
    enabled: Boolean(desktop?.exclusiveAudio) && enabled,
    refetchInterval: 4000,
  });
}

/** True when Bit-Perfect is enabled and at least one eligible external DAC/output is active or selected, bypassing OS mixing/Crossfade/Automix. */
export function isBitPerfectBypassActive({
  bitPerfectAudio,
  supported,
  exclusiveActive,
  deviceId,
  devices,
}: {
  bitPerfectAudio: boolean;
  supported: boolean;
  exclusiveActive: boolean;
  deviceId: string | null | undefined;
  devices: readonly ExclusiveOutputDevice[];
}): boolean {
  if (!bitPerfectAudio || !supported) return false;
  if (exclusiveActive) return true;
  const eligible = devices.filter(isBitPerfectEligibleDevice);
  return deviceId ? eligible.some((d) => d.id === deviceId) : eligible.length > 0;
}

export function useBitPerfectBypass(exclusiveActive: boolean): boolean {
  const settings = useDesktopSettings();
  const capabilities = useExclusiveCapabilities();
  const exclusiveSupported = useExclusiveSupported();
  const supported = Boolean(
    desktop?.exclusiveAudio &&
      (capabilities.data?.backend ?? 'none') !== 'none' &&
      exclusiveSupported.data,
  );
  const devices = useExclusiveDevices(supported && Boolean(settings.data?.bitPerfectAudio));
  return isBitPerfectBypassActive({
    bitPerfectAudio: Boolean(settings.data?.bitPerfectAudio),
    supported,
    exclusiveActive,
    deviceId: settings.data?.bitPerfectDeviceId ?? null,
    devices: devices.data ?? [],
  });
}

export function useSetDesktopSettings() {
  return useMutation({
    mutationFn: (change: Partial<DesktopSettings>) => desktop!.settings.set(change),
    onMutate: (change) => {
      const before = queryClient.getQueryData<DesktopSettings>(settingsKey);
      if (before) queryClient.setQueryData(settingsKey, { ...before, ...change });
      return before;
    },
    onSuccess: (settings) => queryClient.setQueryData(settingsKey, withHiddenFeatures(settings)),
    onError: (_error, _change, before) => before && queryClient.setQueryData(settingsKey, before),
  });
}
