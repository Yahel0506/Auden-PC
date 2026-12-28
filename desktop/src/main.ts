// First: the `browser` global the extension's lib code expects.
import { chromeUserAgent, EXTENSION_ORIGIN, extensionStorage, setTabsHost } from './browserShim';

import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session } from 'electron';
import { randomUUID } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { errorResponse, isBridgeRequest, type BridgeEvent, type Capability } from '@bitchord/shared/bridge';
import { handleAddonRequest, isAddonRequest, mediaScheme, serveAddonMedia } from './addons';
import * as discord from '../../extension/lib/discord';
import { answerDjVoice, DJ_VOICE_PATH } from './djVoice';
import { createCookieWatcher, createDispatcher } from '../../extension/lib/dispatch';
import { LYRIC_ORIGINS } from '../../extension/lib/lyricHosts';
import { installRules } from '../../extension/lib/rules';
import { installEngine, type RequestContext } from './dnr';
import { releaseMemoryWhileHidden } from './memory';
import { attachTrayWindow, closeToTray, flushDesktopSettings, onSessionEnd, resolveTrayRpc, settingsNow, setUpTray, updateTrayPlayback } from './tray';
import { setUpThumbar, type ThumbarController } from './thumbar';
import { ensureAppFolders } from './appPaths';
import { allowPickedFolders, restorePickedFolders } from './folderAccess';
import { MUSIC_PATH, MusicFolders } from './musicFolders';
import { clearCacheFolder, deleteDownload, downloadExists, downloadFolderStatus, downloadsStorage, findAnimatedArt, findCanvas, handleLocalAudioRequest, handleLocalThumbRequest, listDownloads, listDownloadsWithStatus, readDownloadCover, readLyrics, revealDownload, saveAnimatedArt, saveCanvas, saveDownload, saveLyrics, serveRangeRequest, setDownloadFolder } from './downloads';
import { configFlush, configGet, configSet } from './configStore';
import { playbackFlush, playbackGet, playbackSaveNow, playbackSet } from './playbackStore';
import { browserWindows, closeBrowserWindow, openBrowserWindow, openExternally, opensInApp } from './windows';
import {
  disposeExclusiveSync,
  getExclusiveCapabilities,
  getExclusivePlaybackState,
  isExclusiveSupported,
  listExclusiveDevices,
  onExclusiveState,
  pauseExclusivePlayback,
  resumeExclusivePlayback,
  seekExclusivePlayback,
  startExclusivePlayback,
  stopExclusivePlayback,
} from './exclusiveAudio';
import { isAudenServerUrl } from './audenServers';
import { serveUpdates } from './updates';
import { menuTemplate, systemChrome } from './systemChrome';


/**
 * Auden's desktop app: the web player (app's build) in a window, with
 * the companion extension's work done here instead of in a browser
 * extension. The page finds it as it finds the Firefox extension, through
 * window messages (preload.ts relays them over IPC), so the site's code is
 * the same.
 */

const APP_SCHEME = 'app';
const APP_ORIGIN = `${APP_SCHEME}://bitchord`;
const DEV_ORIGIN = 'http://localhost:5173';
const DEV = process.argv.includes('--dev');
const PAGE_ORIGIN = DEV ? DEV_ORIGIN : APP_ORIGIN;

const RENDERER_DIR = join(__dirname, '..', 'renderer');

const COVER_SCHEME = 'bitchord-cover';
const LOCAL_SCHEME = 'bitchord-local';
const THUMB_SCHEME = 'bitchord-thumb';

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true },
  },
  // Addon audio, fetched without an Origin (addons.ts).
  mediaScheme,
  {
    scheme: COVER_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
  {
    scheme: LOCAL_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
  {
    scheme: THUMB_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

// Sites see Chrome; Google's sign-in windows keep Electron's own agent (windows.ts).
app.userAgentFallback = chromeUserAgent();

// A music player works while it's behind other windows or in the tray. Left
// to itself, Chromium treats a window that isn't in front as backgrounded and
// runs it at a lower priority (on Windows 11, in efficiency mode): Automix's
// analysis of a song took 172 s instead of 70 s, and its memory stayed up
// for as long.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-background-timer-throttling');

// `gc()` for the page (app/src/lib/gc.ts): Automix lets go of ~90 MB
// decodes that an otherwise quiet music player can leave uncollected for
// minutes. Measured: 273 MB → 123 MB in the page's process.
app.commandLine.appendSwitch('js-flags', '--expose-gc');

if (!app.requestSingleInstanceLock()) app.quit();

let mainWindow: BrowserWindow | null = null;
let thumbar: ThumbarController | null = null;

// ---- The site, from the app's own files ------------------------------------------

/** The listener's own folders of music, chosen in the system's dialog (musicFolders.ts). */
const musicFolders = new MusicFolders(() => join(app.getPath('userData'), 'music-folders.json'));

/** app://bitchord/<path> → renderer/<path>; anything that isn't a file is the SPA's index.html. */
function serveRenderer(): void {
  protocol.handle(APP_SCHEME, (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === DJ_VOICE_PATH) {
      const key = (process.env.FISH_API_KEY || __FISH_API_KEY__).trim();
      return answerDjVoice(request, key, APP_ORIGIN, (input, init) => net.fetch(input as string, init));
    }
    if (pathname.startsWith(MUSIC_PATH)) return serveRangeRequest(request, (name) => musicFolders.fileAt(name.slice(MUSIC_PATH.length - 1)));
    const relative = normalize(decodeURIComponent(pathname)).replace(/^[\\/]+/, '');
    let file = join(RENDERER_DIR, relative);
    if (!file.startsWith(RENDERER_DIR + sep) || !existsSync(file) || statSync(file).isDirectory()) {
      file = join(RENDERER_DIR, 'index.html');
    }
    return net.fetch(pathToFileURL(file).toString(), { bypassCustomProtocolHandlers: true });
  });
}

// ---- Header rules ----------------------------------------------------------------

const appHost = () => new URL(PAGE_ORIGIN).hostname;

/** `scheme://host[:port]`. Node's URL calls a custom scheme's origin "null", so it's built by hand. */
function originOf(url: string | undefined): string | null {
  try {
    const { protocol, host } = new URL(url ?? '');
    return `${protocol}//${host}`;
  } catch {
    return null;
  }
}

/** Listen Together, presence and Connect, from the app's own page. */
function isPartyRequest(request: RequestContext): boolean {
  return !request.own && request.initiator === appHost() && isAudenServerUrl(request.url);
}

const LYRIC_HOSTS = new Set<string>(LYRIC_ORIGINS);

/**
 * The page asking a lyric provider directly. Some answer only the origins they
 * list (BetterLyrics, PaxSenix), so from app:// they'd fail CORS and fall back
 * to the bridge, with an error in the console each time; their replies get
 * `Access-Control-Allow-Origin: *` instead. The requests carry no cookies.
 */
function isLyricRequest(request: RequestContext): boolean {
  if (request.own || request.initiator !== appHost()) return false;
  try {
    return LYRIC_HOSTS.has(new URL(request.url).origin);
  } catch {
    return false;
  }
}

function deleteHeader(headers: Record<string, unknown>, name: string): void {
  for (const key of Object.keys(headers)) if (key.toLowerCase() === name) delete headers[key];
}

function installHeaderRules(): void {
  installEngine(session.defaultSession, {
    isAppContents: (id) => id !== undefined && mainWindow !== null && !mainWindow.isDestroyed() && mainWindow.webContents.id === id,
    appHost,
    // The party and Connect servers accept the browser origins they list and
    // native clients, which send no Origin. The desktop app is the latter, as the
    // Android app is; its replies then get the CORS headers the page needs.
    extraRequestHeaders(request, headers) {
      if (isPartyRequest(request)) deleteHeader(headers, 'origin');
    },
    extraResponseHeaders(request, headers) {
      if (isLyricRequest(request)) {
        deleteHeader(headers, 'access-control-allow-origin');
        headers['Access-Control-Allow-Origin'] = ['*'];
        return;
      }
      if (!isPartyRequest(request) || request.resourceType === 'webSocket') return;
      deleteHeader(headers, 'access-control-allow-origin');
      headers['Access-Control-Allow-Origin'] = ['*'];
      headers['Access-Control-Allow-Methods'] = ['GET, POST, OPTIONS'];
      headers['Access-Control-Allow-Headers'] = ['Content-Type, Authorization'];
    },
  });
  void installRules([APP_ORIGIN, DEV_ORIGIN]);
}

// ---- The bridge ------------------------------------------------------------------

const CAPABILITIES: Capability[] = [
  'yt',
  'yt.auth',
  'yt.stats',
  'addon',
  'lyrics',
  'spotify',
  'spotify.library',
  ...(discord.AVAILABLE ? (['discord'] as const) : []),
];

function broadcast(event: BridgeEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('bitchord-bridge:event', event);
}

const dispatch = createDispatcher({
  version: __BRIDGE_VERSION__,
  browser: 'chromium',
  capabilities: CAPABILITIES,
  broadcast,
});

/** Only the app's own page, at its own origin, talks to the bridge. */
function fromPage(event: { sender: Electron.WebContents; senderFrame?: Electron.WebFrameMain | null }): boolean {
  if (!mainWindow || event.sender !== mainWindow.webContents) return false;
  return originOf(event.senderFrame?.url) === PAGE_ORIGIN;
}

function serveBridge(): void {
  ipcMain.handle('bitchord-bridge:call', async (event, message: unknown) => {
    if (!isBridgeRequest(message)) return null;
    if (!fromPage(event)) return errorResponse(message.id, 'forbidden', 'Only the Auden page may use the bridge.');
    return (isAddonRequest(message) ? handleAddonRequest(message) : dispatch(message)).catch((error: unknown) => errorResponse(message.id, 'internal', String(error)));
  });

  const onCookie = createCookieWatcher(broadcast);
  browser.cookies.onChanged.addListener(({ cookie }) => onCookie(cookie));

  discord.onDiscordState((data) => broadcast({ event: 'discord.state', data }));
  extensionStorage().onChanged((changes) => {
    if (!Object.keys(changes).some((key) => key.startsWith('discord.'))) return;
    void discord.discordState().then((data) => broadcast({ event: 'discord.state', data }));
  });

  setTabsHost({
    async open(url) {
      return openBrowserWindow(url, mainWindow).webContents.id;
    },
    list: browserWindows,
    close: closeBrowserWindow,
    async openExtensionPage(path) {
      // The extension's connect page asks for discord.com and then reads the
      // session; a desktop app has nothing to ask, so it goes straight on.
      if (path.startsWith('/discord.html')) {
        discord.connectFromTab(() => {}).catch((error: unknown) => console.warn('BitChord: connecting Discord failed', error));
        return;
      }
      console.warn(`BitChord: no desktop page for ${EXTENSION_ORIGIN}${path}`);
    },
  });
}

// ---- The window ------------------------------------------------------------------

/** The whole interface at 125 %: at 100 % it is too small and spread out on a large monitor. */
const UI_ZOOM = 1.25;

function createMainWindow(): void {
  const x11 = app.commandLine.getSwitchValue('ozone-platform') === 'x11' || process.env.XDG_SESSION_TYPE === 'x11';
  // The page draws its own menus, or sends them for the desktop's menu bar (window:menus). Electron's hidden default ones would answer Ctrl+0 with 100 % and Ctrl+R with a reload.
  if (process.platform !== 'darwin' && !DEV) Menu.setApplicationMenu(null);
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    // The smallest layout is 760 x 560 page pixels, which take more of the screen when zoomed.
    minWidth: 760 * UI_ZOOM,
    minHeight: 560 * UI_ZOOM,
    title: 'Auden',
    show: false,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    frame: false,
    titleBarStyle: 'hidden',
    // macOS keeps its own window buttons with the title bar hidden; they sit
    // at the top of the sidebar, above the BitChord logo, which the sidebar
    // leaves room for (app/src/shell/Sidebar.tsx, MAC_TRAFFIC_LIGHTS).
    ...(process.platform === 'darwin' && { trafficLightPosition: { x: 18, y: 18 } }),
    icon: join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      additionalArguments: [`--system-chrome=${JSON.stringify(systemChrome(x11))}`, `--device-name=${encodeURIComponent(hostname())}`],
      zoomFactor: UI_ZOOM,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // Playback keeps going, and its timers keep their pace, while minimised.
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  thumbar?.attach(mainWindow);
  attachTrayWindow(mainWindow);

  // Tell the page when the window enters or leaves OS full screen, so the
  // full-screen player can show or hide its own toggle accordingly.
  // The page needs both flags: a maximized window already fills the screen (so
  // the in-app full-screen button is redundant there), while OS full screen is
  // the state the button itself enters and exits.
  const broadcastWindowState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('bitchord-desktop:window-state', {
      maximized: mainWindow.isMaximized(),
      fullscreen: mainWindow.isFullScreen(),
    });
  };
  mainWindow.on('enter-full-screen', broadcastWindowState);
  mainWindow.on('leave-full-screen', broadcastWindowState);
  mainWindow.on('maximize', broadcastWindowState);
  mainWindow.on('unmaximize', broadcastWindowState);

  // Sign-ins open in the app's own browser; every other link in the system's.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (opensInApp(url)) openBrowserWindow(url, mainWindow);
    else openExternally(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (originOf(url) === PAGE_ORIGIN) return;
    event.preventDefault();
    if (opensInApp(url)) openBrowserWindow(url, mainWindow);
    else openExternally(url);
  });

  // With the tray on, closing hides the window and the music keeps playing (tray.ts).
  mainWindow.on('close', (event) => mainWindow && closeToTray(mainWindow, event));
  // Windows: logging off or shutting down closes it for real.
  mainWindow.on('session-end', onSessionEnd);
  // Minimised or in the tray: the page goes to the background and lets go of memory.
  releaseMemoryWhileHidden(mainWindow);

  mainWindow.on('closed', () => {
    mainWindow = null;
    discord.allPagesClosed();
    // Sign-in windows don't outlive the player (macOS keeps the app itself running).
    for (const { id } of browserWindows()) closeBrowserWindow(id);
  });

  void mainWindow.loadURL(`${PAGE_ORIGIN}/`);
  if (DEV) mainWindow.webContents.openDevTools({ mode: 'detach' });
}

/** Brings the window back: from the tray, the dock, or launching Auden again. */
function showMainWindow(): void {
  if (!mainWindow) return createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

app.on('second-instance', showMainWindow);

/** The page's Settings → Desktop section (app/src/desktop.ts, through preload.ts). */
async function serveDesktopSettings(): Promise<void> {
  const update = await setUpTray(() => mainWindow, createMainWindow);
  ipcMain.handle('bitchord-desktop:settings', (event) => (fromPage(event) ? settingsNow() : null));
  ipcMain.handle('bitchord-desktop:set-settings', (event, change: unknown) =>
    fromPage(event) && change && typeof change === 'object' ? update(change) : null,
  );
}

/** Serves embedded cover art directly from downloaded audio files inside `BitChord/songs`. */
function serveDownloadedCovers(): void {
  protocol.handle(COVER_SCHEME, async (request) => {
    try {
      const { pathname } = new URL(request.url);
      const rawName = decodeURIComponent(pathname.replace(/^\/+/, ''));
      const cover = await readDownloadCover(rawName);
      if (!cover) return new Response(null, { status: 404 });
      return new Response(new Uint8Array(cover.bytes), {
        status: 200,
        headers: {
          'Content-Type': cover.mime,
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

app.whenReady().then(async () => {
  ensureAppFolders();
  serveRenderer();
  serveAddonMedia(PAGE_ORIGIN);
  serveDownloadedCovers();
  protocol.handle(LOCAL_SCHEME, (request) => handleLocalAudioRequest(request));
  protocol.handle(THUMB_SCHEME, (request) => handleLocalThumbRequest(request));
  installHeaderRules();
  allowPickedFolders(session.defaultSession, PAGE_ORIGIN);
  serveBridge();
  await serveDesktopSettings();
  serveUpdates(() => mainWindow, fromPage);

  // The app's own folder in the user's Music directory, and its JSON config.
  ipcMain.handle('auden-folders:restore', (event) => (fromPage(event) && event.senderFrame ? restorePickedFolders(event.senderFrame) : null));
  ipcMain.handle('auden-music:pick', async (event) => {
    if (!fromPage(event)) return null;
    const win = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = { properties: ['openDirectory'], defaultPath: app.getPath('music') };
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return picked.canceled || !picked.filePaths[0] ? null : musicFolders.add(picked.filePaths[0], randomUUID().slice(0, 8));
  });
  ipcMain.handle('auden-music:list', (event, id: unknown) => (fromPage(event) && typeof id === 'string' ? musicFolders.list(id) : null));
  ipcMain.handle('auden-music:there', (event, ids: unknown) => (fromPage(event) && Array.isArray(ids) ? musicFolders.there(ids.filter((x) => typeof x === 'string')) : {}));
  ipcMain.handle('auden-music:remove', (event, id: unknown) => void (fromPage(event) && typeof id === 'string' && musicFolders.remove(id)));
  ipcMain.handle('bitchord-app:get-root', (event) => (fromPage(event) ? ensureAppFolders() : null));
  ipcMain.handle('bitchord-downloads:save', (event, name: unknown, extension: unknown, bytes: unknown) =>
    fromPage(event) ? saveDownload(name, extension, bytes) : null,
  );
  ipcMain.handle('bitchord-downloads:save-lyrics', (event, name: unknown, extension: unknown, content: unknown, songPath?: unknown) =>
    fromPage(event) ? saveLyrics(name, extension, content, songPath) : null,
  );
  ipcMain.handle('bitchord-downloads:read-lyrics', (event, path: unknown) =>
    fromPage(event) ? readLyrics(path) : null,
  );
  ipcMain.handle('bitchord-downloads:save-animated-art', (event, name: unknown, extension: unknown, bytes: unknown, songPath?: unknown) =>
    fromPage(event) ? saveAnimatedArt(name, extension, bytes, songPath) : null,
  );
  ipcMain.handle('bitchord-downloads:save-canvas', (event, songPath: unknown, extension: unknown, bytes: unknown) =>
    fromPage(event) ? saveCanvas(songPath, extension, bytes) : null,
  );
  ipcMain.handle('bitchord-downloads:find-canvas', (event, songPath: unknown) => (fromPage(event) ? findCanvas(songPath) : null));
  ipcMain.handle('bitchord-downloads:find-animated-art', (event, query: unknown) =>
    fromPage(event) ? findAnimatedArt(query) : null,
  );
  ipcMain.handle('bitchord-downloads:exists', (event, path: unknown) => (fromPage(event) ? downloadExists(path) : false));
  ipcMain.handle('bitchord-downloads:list', (event) => (fromPage(event) ? listDownloads() : []));
  ipcMain.handle('bitchord-downloads:list-status', (event) =>
    fromPage(event) ? listDownloadsWithStatus() : { files: [], unavailable: [] },
  );
  ipcMain.handle('bitchord-downloads:folder-status', (event) => (fromPage(event) ? downloadFolderStatus() : null));
  ipcMain.handle('bitchord-downloads:pick-folder', async (event) => {
    if (!fromPage(event)) return null;
    const win = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: downloadFolderStatus().currentPath,
    };
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (picked.canceled || !picked.filePaths[0]) return { ok: false, reason: 'canceled' };
    return setDownloadFolder(picked.filePaths[0]);
  });
  ipcMain.handle('bitchord-downloads:reset-folder', (event) => (fromPage(event) ? setDownloadFolder(null) : null));
  ipcMain.handle('bitchord-downloads:storage', (event) => (fromPage(event) ? downloadsStorage() : null));
  ipcMain.handle('bitchord-downloads:clear-caches', async (event) => {
    if (!fromPage(event)) return false;
    await clearCacheFolder();
    await session.defaultSession.clearCache().catch(() => {});
    return true;
  });
  ipcMain.handle('bitchord-downloads:remove', (event, path: unknown) => (fromPage(event) ? deleteDownload(path) : false));
  ipcMain.handle('bitchord-downloads:reveal', (event, path: unknown) => (fromPage(event) ? revealDownload(path) : false));
  ipcMain.handle('bitchord-config:get', (event) => (fromPage(event) ? configGet() : null));
  ipcMain.handle('bitchord-config:set', (event, patch: unknown) => {
    if (!fromPage(event)) return null;
    if (patch && typeof patch === 'object' && !Array.isArray(patch)) configSet(patch as Record<string, unknown>);
    return configGet();
  });

  // Dedicated config/playback.json for resuming the last played song and its timestamp.
  ipcMain.handle('bitchord-playback:get', (event) => (fromPage(event) ? playbackGet() : null));
  ipcMain.handle('bitchord-playback:set', (event, state: unknown) => (fromPage(event) ? playbackSet(state) : null));
  ipcMain.on('bitchord-playback:save-now', (event, state: unknown) => {
    if (fromPage(event)) playbackSaveNow(state);
  });

  // Windows taskbar hover controls (Previous / Play-Pause / Next).
  thumbar = setUpThumbar(() => mainWindow);
  ipcMain.on('bitchord-playback:thumbar', (event, state: unknown) => {
    if (fromPage(event)) thumbar?.update(state);
  });
  ipcMain.on('bitchord-playback:tray', (event, state: unknown) => {
    if (fromPage(event)) updateTrayPlayback(state);
  });
  ipcMain.on('bitchord-playback:tray-rpc-result', (event, result: unknown) => {
    if (fromPage(event)) resolveTrayRpc(result);
  });

  // Window full screen, backed by the OS (Windows API) rather than the page's
  // document.fullscreenElement, so it remembers and restores the windowed bounds.
  ipcMain.handle('bitchord-window:state', (event) => (!fromPage(event) ? null : {
    maximized: mainWindow?.isMaximized() ?? false,
    fullscreen: mainWindow?.isFullScreen() ?? false,
  }));
  ipcMain.handle('bitchord-window:set-fullscreen', (event, on: unknown) => {
    if (!fromPage(event) || !mainWindow) return null;
    mainWindow.setFullScreen(!!on);
    return mainWindow.isFullScreen();
  });

  // Window control IPC for the frameless custom title bar.
  ipcMain.on('window:minimize', (event) => {
    if (fromPage(event)) mainWindow?.minimize();
  });
  ipcMain.on('window:maximize', (event) => {
    if (!fromPage(event) || !mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', (event) => {
    if (fromPage(event)) mainWindow?.close();
  });
  // The title bar's menus (app/src/shell/TitleBar.tsx): what only the main process can do.
  ipcMain.on('window:quit', (event) => {
    if (fromPage(event)) app.quit();
  });
  ipcMain.on('window:menus', (event, menus: unknown) => {
    if (!fromPage(event) || process.platform === 'darwin') return;
    Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(menus, (id) => mainWindow?.webContents.send('window:menu-pick', id))));
  });
  ipcMain.on('window:edit', (event, command: unknown) => {
    if (!fromPage(event) || !mainWindow) return;
    const page = mainWindow.webContents;
    if (command === 'undo') page.undo();
    else if (command === 'redo') page.redo();
    else if (command === 'cut') page.cut();
    else if (command === 'copy') page.copy();
    else if (command === 'paste') page.paste();
    else if (command === 'selectAll') page.selectAll();
  });
  ipcMain.on('window:zoom', (event, step: unknown) => {
    if (!fromPage(event) || !mainWindow) return;
    const page = mainWindow.webContents;
    const next = step === 1 ? page.getZoomFactor() * 1.1 : step === -1 ? page.getZoomFactor() / 1.1 : UI_ZOOM;
    page.setZoomFactor(Math.min(2, Math.max(0.8, next)));
  });
  ipcMain.on('bitchord-desktop:open-external', (event, url: unknown) => {
    if (fromPage(event) && typeof url === 'string') openExternally(url);
  });

  // Native Bit-Perfect audio engine: WASAPI Exclusive, Windows only.
  if (process.platform === 'win32') {
    onExclusiveState((state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bitchord-exclusive:state', state);
      }
    });
    ipcMain.handle('bitchord-exclusive:supported', (event) => (fromPage(event) ? isExclusiveSupported() : false));
    ipcMain.handle('bitchord-exclusive:capabilities', (event) => (fromPage(event) ? getExclusiveCapabilities() : null));
    ipcMain.handle('bitchord-exclusive:devices', (event) => (fromPage(event) ? listExclusiveDevices() : []));
    ipcMain.handle('bitchord-exclusive:state', (event) => (fromPage(event) ? getExclusivePlaybackState() : null));
    ipcMain.handle('bitchord-exclusive:start', (event, options: unknown) => {
      if (!fromPage(event) || !options || typeof options !== 'object') return null;
      const opts = options as Record<string, unknown>;
      const desktopCfg = settingsNow();
      return startExclusivePlayback({
        path: typeof opts.path === 'string' ? opts.path : undefined,
        url: typeof opts.url === 'string' ? opts.url : undefined,
        bytes: ArrayBuffer.isView(opts.bytes) ? (opts.bytes as Uint8Array) : undefined,
        deviceId: 'deviceId' in opts ? (opts.deviceId as string | null) : desktopCfg.bitPerfectDeviceId,
        autoExternalOnly: true,
        startSec: typeof opts.startSec === 'number' ? opts.startSec : 0,
        paused: typeof opts.paused === 'boolean' ? opts.paused : false,
      });
    });
    ipcMain.handle('bitchord-exclusive:pause', (event) => {
      if (fromPage(event)) pauseExclusivePlayback();
    });
    ipcMain.handle('bitchord-exclusive:resume', (event) => {
      if (fromPage(event)) resumeExclusivePlayback();
    });
    ipcMain.handle('bitchord-exclusive:seek', (event, sec: unknown) => {
      if (fromPage(event) && typeof sec === 'number') seekExclusivePlayback(sec);
    });
    ipcMain.handle('bitchord-exclusive:stop', (event) => (fromPage(event) ? stopExclusivePlayback() : undefined));
  }

  createMainWindow();
  app.on('activate', showMainWindow);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  disposeExclusiveSync();
  thumbar?.dispose();
  playbackFlush();
  extensionStorage().flush();
  flushDesktopSettings();
  configFlush();
});
