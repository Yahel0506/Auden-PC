import { contextBridge, ipcRenderer } from 'electron';
import {
  BRIDGE_CHANNEL,
  errorResponse,
  isBridgeRequest,
  type BridgeEvent,
  type BridgeEventMessage,
} from '@bitchord/shared/bridge';

/**
 * The desktop app's half of the bridge's relay transport, the one the
 * Firefox extension's content script (extension/entrypoints/relay.content.ts)
 * provides: the page's window messages go to the main process over IPC, and
 * the answers and pushes come back as window messages. The page's own code
 * (detectExtension, relayBridge) is unchanged.
 *
 * It runs in an isolated world, so the page can't reach ipcRenderer.
 */

/**
 * Tells the site it's the desktop app (app/src/config.ts), so it doesn't
 * ask for the extension, and gives its Settings page the app's own settings
 * (app/src/desktop.ts).
 */
const nameArgument = process.argv.find((a) => a.startsWith('--device-name='))?.slice('--device-name='.length);
const chromeArgument = process.argv.find((a) => a.startsWith('--system-chrome='))?.slice('--system-chrome='.length);

contextBridge.exposeInMainWorld('bitchordDesktop', {
  platform: process.platform,
  /** What the system calls this computer: its name in Auden Connect until the listener gives it another. */
  deviceName: nameArgument ? decodeURIComponent(nameArgument) : undefined,
  /** The desktop's menu bar and window button order (systemChrome.ts). */
  systemChrome: chromeArgument ? JSON.parse(chromeArgument) : undefined,
  settings: {
    get: () => ipcRenderer.invoke('bitchord-desktop:settings'),
    set: (change: unknown) => ipcRenderer.invoke('bitchord-desktop:set-settings', change),
  },
  paths: {
    root: () => ipcRenderer.invoke('bitchord-app:get-root'),
  },
  downloads: {
    save: (name: string, extension: string, bytes: Uint8Array) =>
      ipcRenderer.invoke('bitchord-downloads:save', name, extension, bytes),
    saveLyrics: (name: string, extension: string, content: string, songPath?: string) =>
      ipcRenderer.invoke('bitchord-downloads:save-lyrics', name, extension, content, songPath),
    readLyrics: (path: string) => ipcRenderer.invoke('bitchord-downloads:read-lyrics', path),
    saveAnimatedArt: (name: string, extension: string, bytes: Uint8Array, songPath?: string) =>
      ipcRenderer.invoke('bitchord-downloads:save-animated-art', name, extension, bytes, songPath),
    findAnimatedArt: (query: { songPath?: string | null; title?: string | null; artist?: string | null; album?: string | null }) =>
      ipcRenderer.invoke('bitchord-downloads:find-animated-art', query),
    saveCanvas: (songPath: string, extension: string, bytes: Uint8Array) =>
      ipcRenderer.invoke('bitchord-downloads:save-canvas', songPath, extension, bytes),
    findCanvas: (songPath: string) => ipcRenderer.invoke('bitchord-downloads:find-canvas', songPath),
    exists: (path: string) => ipcRenderer.invoke('bitchord-downloads:exists', path),
    list: () => ipcRenderer.invoke('bitchord-downloads:list'),
    listWithStatus: () => ipcRenderer.invoke('bitchord-downloads:list-status'),
    folderStatus: () => ipcRenderer.invoke('bitchord-downloads:folder-status'),
    pickFolder: () => ipcRenderer.invoke('bitchord-downloads:pick-folder'),
    resetFolder: () => ipcRenderer.invoke('bitchord-downloads:reset-folder'),
    storage: () => ipcRenderer.invoke('bitchord-downloads:storage'),
    clearCaches: () => ipcRenderer.invoke('bitchord-downloads:clear-caches'),
    remove: (path: string) => ipcRenderer.invoke('bitchord-downloads:remove', path),
    reveal: (path: string | null) => ipcRenderer.invoke('bitchord-downloads:reveal', path),
  },
  folders: {
    /** Runs the page's own `__audenRestoreFolders` as if from a click (folderAccess.ts). */
    restore: () => ipcRenderer.invoke('auden-folders:restore'),
  },
  /** The listener's folders of music, read by the app itself (musicFolders.ts). */
  music: {
    pick: () => ipcRenderer.invoke('auden-music:pick'),
    list: (id: string) => ipcRenderer.invoke('auden-music:list', id),
    there: (ids: string[]) => ipcRenderer.invoke('auden-music:there', ids),
    remove: (id: string) => ipcRenderer.invoke('auden-music:remove', id),
  },
  config: {
    get: () => ipcRenderer.invoke('bitchord-config:get'),
    set: (patch: unknown) => ipcRenderer.invoke('bitchord-config:set', patch),
  },
  playback: {
    get: () => ipcRenderer.invoke('bitchord-playback:get'),
    set: (state: unknown) => ipcRenderer.invoke('bitchord-playback:set', state),
    saveNow: (state: unknown) => ipcRenderer.send('bitchord-playback:save-now', state),
    updateThumbar: (state: {
      hasTrack: boolean;
      playing: boolean;
      hasNext: boolean;
      shuffle: boolean;
      repeat: 'off' | 'all' | 'one';
    }) => ipcRenderer.send('bitchord-playback:thumbar', state),
    onThumbarAction: (callback: (action: 'toggleShuffle' | 'previous' | 'togglePlay' | 'next' | 'cycleRepeat') => void) => {
      const handler = (_event: unknown, action: 'toggleShuffle' | 'previous' | 'togglePlay' | 'next' | 'cycleRepeat') =>
        callback(action);
      ipcRenderer.on('bitchord-playback:thumbar-action', handler);
      return () => ipcRenderer.removeListener('bitchord-playback:thumbar-action', handler);
    },
    updateTray: (state: {
      hasTrack: boolean;
      playing: boolean;
      hasNext: boolean;
      shuffle: boolean;
      repeat: 'off' | 'all' | 'one';
      muted: boolean;
      canRate: boolean;
      canRadio?: boolean;
      radioActive?: boolean;
      liked: boolean;
      title: string | null;
      artist: string | null;
      artworkUrl: string | null;
    }) => ipcRenderer.send('bitchord-playback:tray', state),
    onTrayAction: (
      callback: (
        action:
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
          | 'openSong',
      ) => void,
    ) => {
      const handler = (
        _event: unknown,
        action:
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
          | 'openSong',
      ) => callback(action);
      ipcRenderer.on('bitchord-playback:tray-action', handler);
      return () => ipcRenderer.removeListener('bitchord-playback:tray-action', handler);
    },
    onTrayRpc: (
      callback: (request: { id: number; type: 'getPlaylists' } | { id: number; type: 'addToPlaylist'; playlistId: string }) => void,
    ) => {
      const handler = (
        _event: unknown,
        request: { id: number; type: 'getPlaylists' } | { id: number; type: 'addToPlaylist'; playlistId: string },
      ) => callback(request);
      ipcRenderer.on('bitchord-playback:tray-rpc', handler);
      return () => ipcRenderer.removeListener('bitchord-playback:tray-rpc', handler);
    },
    sendTrayRpcResult: (result: {
      id: number;
      ok: boolean;
      playlists?: { playlistId: string; title: string }[];
      error?: string;
    }) => ipcRenderer.send('bitchord-playback:tray-rpc-result', result),
  },
  updates: {
    snapshot: () => ipcRenderer.invoke('bitchord-update:snapshot'),
    check: () => ipcRenderer.invoke('bitchord-update:check'),
    setBetas: (on: boolean) => ipcRenderer.invoke('bitchord-update:betas', on),
    download: () => ipcRenderer.invoke('bitchord-update:download'),
    cancel: () => ipcRenderer.invoke('bitchord-update:cancel'),
    install: () => ipcRenderer.invoke('bitchord-update:install'),
    openRelease: () => ipcRenderer.invoke('bitchord-update:open-release'),
    onChange: (callback: (snapshot: unknown) => void) => {
      const handler = (_event: unknown, value: unknown) => callback(value);
      ipcRenderer.on('bitchord-update:event', handler);
      return () => ipcRenderer.removeListener('bitchord-update:event', handler);
    },
  },
  windowControls: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close: () => ipcRenderer.send('window:close'),
    quit: () => ipcRenderer.send('window:quit'),
    edit: (command: string) => ipcRenderer.send('window:edit', command),
    zoom: (step: 1 | -1 | 0) => ipcRenderer.send('window:zoom', step),
    setMenus: (menus: unknown) => ipcRenderer.send('window:menus', menus),
    onMenuPick: (callback: (id: string) => void) => {
      const handler = (_event: unknown, id: string) => callback(id);
      ipcRenderer.on('window:menu-pick', handler);
      return () => ipcRenderer.removeListener('window:menu-pick', handler);
    },
  },
  window: {
    state: () => ipcRenderer.invoke('bitchord-window:state'),
    setFullScreen: (on: boolean) => ipcRenderer.invoke('bitchord-window:set-fullscreen', on),
    onStateChange: (callback: (state: { maximized: boolean; fullscreen: boolean }) => void) => {
      const handler = (_event: unknown, value: { maximized: boolean; fullscreen: boolean }) => callback(value);
      ipcRenderer.on('bitchord-desktop:window-state', handler);
      return () => ipcRenderer.removeListener('bitchord-desktop:window-state', handler);
    },
  },
  openExternal: (url: string) => ipcRenderer.send('bitchord-desktop:open-external', url),
  // Bit-Perfect (WASAPI Exclusive) is Windows-only: elsewhere the page sees no bridge and keeps shared output.
  exclusiveAudio: process.platform !== 'win32' ? undefined : {
    supported: () => ipcRenderer.invoke('bitchord-exclusive:supported'),
    capabilities: () => ipcRenderer.invoke('bitchord-exclusive:capabilities'),
    listDevices: () => ipcRenderer.invoke('bitchord-exclusive:devices'),
    state: () => ipcRenderer.invoke('bitchord-exclusive:state'),
    start: (options: unknown) => ipcRenderer.invoke('bitchord-exclusive:start', options),
    pause: () => ipcRenderer.invoke('bitchord-exclusive:pause'),
    resume: () => ipcRenderer.invoke('bitchord-exclusive:resume'),
    seek: (sec: number) => ipcRenderer.invoke('bitchord-exclusive:seek', sec),
    stop: () => ipcRenderer.invoke('bitchord-exclusive:stop'),
    onStateChange: (callback: (state: unknown) => void) => {
      const handler = (_event: unknown, state: unknown) => callback(state);
      ipcRenderer.on('bitchord-exclusive:state', handler);
      return () => ipcRenderer.removeListener('bitchord-exclusive:state', handler);
    },
  },
});

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window || event.origin !== location.origin) return;
  if (!isBridgeRequest(event.data)) return;
  const request = event.data;
  ipcRenderer
    .invoke('bitchord-bridge:call', request)
    .then((response: unknown) => {
      if (response) window.postMessage(response, location.origin);
    })
    .catch((error: unknown) => window.postMessage(errorResponse(request.id, 'internal', String(error)), location.origin));
});

ipcRenderer.on('bitchord-bridge:event', (_event, payload: BridgeEvent) => {
  const message: BridgeEventMessage = { channel: BRIDGE_CHANNEL, direction: 'event', payload };
  window.postMessage(message, location.origin);
});
