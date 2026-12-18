// Capture the built app's desktop screens with remote traffic disabled.
// Run `pnpm build` first; screenshots are written to the ignored shots/ folder.

import { access, mkdtemp, mkdir, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { _electron as electron, chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appDist = join(root, 'app', 'dist', 'index.html');
const desktopRenderer = join(root, 'desktop', 'renderer', 'index.html');
const electronExecutable = join(root, 'desktop', 'node_modules', '.bin', 'electron');
const shotsDir = join(root, 'shots');
const host = '127.0.0.1';
const port = Number(process.env.SHOTS_PORT ?? 4179);
const baseUrl = `http://${host}:${port}`;
const fixturePort = port + 1;
const fixtureUrl = `http://${host}:${fixturePort}/shots.html`;
const fixtureOrigin = new URL(fixtureUrl).origin;
const connectFixtureUrl = `http://${host}:${port}/shots-connect.html`;
const libraryFixtureUrl = `http://${host}:${port}/shots-library.html`;
const lyricsFixtureUrl = `http://${host}:${port}/shots-lyrics.html`;
const replayFixtureUrl = `http://${host}:${port}/shots-replay.html`;
const sizes = [
  { width: 1440, height: 900 },
  { width: 1100, height: 720 },
];
const availableScreens = [
  { name: 'home', path: '/home' },
  { name: 'new', path: '/new' },
  { name: 'search', path: '/search' },
  { name: 'library-playlists', path: '/library/playlists' },
  { name: 'settings', path: '/settings' },
];
const selectedScreens = new Set(['home', 'settings']);
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--connect-only') {
  await captureConnectOnly();
  process.exit(0);
}
if (args.length === 1 && args[0] === '--replay-only') {
  await captureReplayOnly();
  process.exit(0);
}
if (args.length === 1 && args[0] === '--lyrics-only') {
  await captureLyricsOnly();
  process.exit(0);
}
if (args.length === 1 && (args[0] === '--library-only' || args[0] === '--b3-only')) {
  await captureLibraryOnly();
  process.exit(0);
}
for (let index = 0; index < args.length; index++) {
  const arg = args[index];
  if (arg === '--all') {
    for (const screen of availableScreens) selectedScreens.add(screen.name);
    continue;
  }
  if (arg === '--screen') {
    const name = args[++index];
    if (!name) throw new Error('Expected a screen name after --screen.');
    selectedScreens.add(name);
    continue;
  }
  if (arg.startsWith('--screen=')) {
    selectedScreens.add(arg.slice('--screen='.length));
    continue;
  }
  throw new Error(`Unknown screenshot option: ${arg}. Use --screen <name> or --all.`);
}
const knownScreens = new Set(availableScreens.map((screen) => screen.name));
for (const name of selectedScreens) {
  if (!knownScreens.has(name)) {
    throw new Error(`Unknown screen "${name}". Available screens: ${[...knownScreens].join(', ')}.`);
  }
}
const screens = availableScreens.filter((screen) => selectedScreens.has(screen.name));

try {
  await access(appDist);
} catch {
  throw new Error('Built app not found at app/dist. Run `pnpm build` before `pnpm shots`.');
}

try {
  await access(desktopRenderer);
  await access(electronExecutable);
} catch {
  throw new Error('Built Electron renderer not found. Run `VITE_PARTY_SERVER_URL=http://127.0.0.1:9 pnpm --dir desktop build:app` before `pnpm shots`.');
}

await mkdir(shotsDir, { recursive: true });
const server = spawn(process.execPath, [
  join(root, 'app', 'node_modules', 'vite', 'bin', 'vite.js'),
  'preview', '--host', host,
  '--port', String(port), '--strictPort',
], { cwd: join(root, 'app'), stdio: ['ignore', 'pipe', 'pipe'] });
const fixtureServer = spawn(process.execPath, [
  join(root, 'app', 'node_modules', 'vite', 'bin', 'vite.js'),
  '--host', host, '--port', String(fixturePort), '--strictPort',
], { cwd: join(root, 'app'), stdio: ['ignore', 'pipe', 'pipe'] });
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });
fixtureServer.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
fixtureServer.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

let browser;
let electronApp;
let profileDir;
try {
  const waitFor = async (url, process) => {
    for (let attempt = 0; attempt < 80; attempt++) {
      if (process.exitCode !== null) break;
      try {
        const response = await fetch(url);
        if (response.ok) return;
      } catch { /* Vite is still starting. */ }
      await delay(250);
    }
    throw new Error(`Screenshot server did not start for ${url}.\n${serverOutput}`);
  };
  await Promise.all([waitFor(baseUrl, server), waitFor(fixtureUrl, fixtureServer)]);

  browser = await chromium.launch({ headless: true });
  for (const size of sizes) {
    const context = await browser.newContext({
      viewport: size,
      deviceScaleFactor: 1,
      locale: 'en-US',
      timezoneId: 'UTC',
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === baseUrl || url.origin === fixtureOrigin) return route.continue();
      return route.abort('blockedbyclient');
    });

    const page = await context.newPage();
    for (const screen of screens) {
      await page.goto(`${baseUrl}${screen.path}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.evaluate(() => document.fonts.ready);
      await delay(2200);
      const path = join(shotsDir, `${screen.name}-${size.width}x${size.height}.png`);
      await page.screenshot({ path, animations: 'disabled', caret: 'hide' });
      console.log(`shots/${screen.name}-${size.width}x${size.height}.png`);
    }
    await page.goto(`${baseUrl}/settings/backup`, { waitUntil: 'domcontentloaded', timeout: 15000 });
    const backupHeading = page.getByRole('heading', { name: /backup & restore/i });
    await backupHeading.waitFor({ state: 'visible', timeout: 15000 });
    await backupHeading.scrollIntoViewIfNeeded();
    await delay(500);
    const backupPath = join(shotsDir, `backup-${size.width}x${size.height}.png`);
    await page.screenshot({ path: backupPath, animations: 'disabled', caret: 'hide' });
    console.log(`shots/backup-${size.width}x${size.height}.png`);

    await page.goto(fixtureUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await delay(900);
    const fixturePath = join(shotsDir, `home-fixture-${size.width}x${size.height}.png`);
    await page.screenshot({ path: fixturePath, animations: 'disabled', caret: 'hide' });
    console.log(`shots/home-fixture-${size.width}x${size.height}.png`);
    await context.close();
  }

  profileDir = await mkdtemp(join(tmpdir(), 'auden-electron-shots-'));
  electronApp = await electron.launch({
    executablePath: electronExecutable,
    args: [
      '.',
      `--user-data-dir=${profileDir}`,
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
    ],
    cwd: join(root, 'desktop'),
    timeout: 30000,
  });
  await electronApp.context().route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'app:' || url.protocol === 'file:') return route.continue();
    return route.abort('blockedbyclient');
  });

  const electronPage = await waitForElectronMain(electronApp);
  const loadedUrl = electronPage.url();
  if (!loadedUrl.startsWith('app://bitchord/')) {
    throw new Error(`Electron main window loaded an unexpected URL: ${loadedUrl}`);
  }
  await electronPage.setViewportSize({ width: 1440, height: 900 });
  await electronPage.getByText('Auden', { exact: true }).first().waitFor({ state: 'visible', timeout: 20000 });
  await electronPage.locator('body').waitFor({ state: 'visible', timeout: 10000 });
  const electronText = await electronPage.locator('body').innerText();
  if (/bitchord/i.test(electronText)) throw new Error('Electron main window still displays BitChord text.');
  const electronShot = join(shotsDir, 'electron-main-1440x900.png');
  await electronPage.screenshot({ path: electronShot, animations: 'disabled', caret: 'hide' });
  console.log(`shots/electron-main-1440x900.png (${loadedUrl})`);
} finally {
  await electronApp?.close().catch(() => {});
  await browser?.close();
  server.kill('SIGTERM');
  fixtureServer.kill('SIGTERM');
  if (profileDir) await rm(profileDir, { recursive: true, force: true });
}

async function waitForElectronMain(app) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const mainPage = app.windows().find((candidate) => candidate.url().startsWith('app://bitchord/'));
    if (mainPage) {
      await mainPage.waitForLoadState('domcontentloaded', { timeout: 20000 });
      return mainPage;
    }
    await Promise.race([
      app.waitForEvent('window', { timeout: 500 }).catch(() => {}),
      delay(500),
    ]);
  }
  const openUrls = app.windows().map((candidate) => candidate.url()).join(', ') || '(none)';
  throw new Error(`Electron main window app://bitchord did not open. Current windows: ${openUrls}`);
}

async function captureConnectOnly() {
  const server = spawn(process.execPath, [
    join(root, 'app', 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host', host, '--port', String(port), '--strictPort',
  ], { cwd: join(root, 'app'), stdio: ['ignore', 'pipe', 'pipe'] });
  let serverOutput = '';
  server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });
  let browser;
  try {
    await mkdir(shotsDir, { recursive: true });
    for (let attempt = 0; attempt < 80; attempt++) {
      if (server.exitCode !== null) throw new Error(`Vite fixture server exited.\n${serverOutput}`);
      try {
        const response = await fetch(connectFixtureUrl);
        if (response.ok) break;
      } catch { /* Vite is still starting. */ }
      if (attempt === 79) throw new Error(`Vite fixture server did not start.\n${serverOutput}`);
      await delay(250);
    }

    browser = await chromium.launch({ headless: true });
    for (const size of sizes) {
      const context = await browser.newContext({
        viewport: size,
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'UTC',
        colorScheme: 'dark',
        reducedMotion: 'reduce',
      });
      await context.route('**/*', async (route) => {
        if (new URL(route.request().url()).origin === new URL(connectFixtureUrl).origin) return route.continue();
        return route.abort('blockedbyclient');
      });
      await context.routeWebSocket('**/*', (socket) => socket.close({ code: 1000, reason: 'External traffic disabled for screenshots' }));
      try {
        const page = await context.newPage();
        await page.goto(connectFixtureUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForFunction(() => Boolean(window.__connectShotFixture));
        await page.evaluate(() => window.__connectShotFixture.apply());
        await page.getByRole('button', { name: 'Audio output' }).waitFor({ state: 'visible' });
        const snapshot = await page.evaluate(() => window.__connectShotFixture.snapshot());
        if (!snapshot.mirror || snapshot.title !== 'Midnight City' || snapshot.activeId !== 'auden-phone-fixture' || snapshot.devices.length !== 3) {
          throw new Error(`Connect fixture state is incomplete: ${JSON.stringify(snapshot)}`);
        }
        const picker = page.getByRole('button', { name: 'Audio output' });
        await picker.click();
        const items = page.getByRole('menuitemradio');
        await items.first().waitFor({ state: 'visible' });
        for (const deviceName of ['This computer', 'Yahel’s phone', 'Living room TV']) {
          if (!(await page.getByText(deviceName, { exact: true }).count())) {
            throw new Error(`Connect fixture is missing device ${deviceName}.`);
          }
        }
        if (await items.count() !== 3 || await page.getByRole('menuitemradio', { checked: true }).count() !== 1) {
          throw new Error('Connect device picker must show three devices and exactly one active device.');
        }
        const deviceShot = join(shotsDir, `connect-devices-${size.width}x${size.height}.png`);
        await page.screenshot({ path: deviceShot, animations: 'disabled', caret: 'hide' });
        console.log(`shots/connect-devices-${size.width}x${size.height}.png`);
        await page.keyboard.press('Escape');
        await page.getByRole('menuitemradio').first().waitFor({ state: 'hidden' });
        const remoteShot = join(shotsDir, `connect-remote-${size.width}x${size.height}.png`);
        await page.screenshot({ path: remoteShot, animations: 'disabled', caret: 'hide' });
        console.log(`shots/connect-remote-${size.width}x${size.height}.png`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser?.close();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([
        new Promise((resolve) => server.once('exit', resolve)),
        delay(5000),
      ]);
    }
  }
}

async function captureLibraryOnly() {
  const server = spawn(process.execPath, [
    join(root, 'app', 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host', host, '--port', String(port), '--strictPort',
  ], { cwd: join(root, 'app'), stdio: ['ignore', 'pipe', 'pipe'] });
  let serverOutput = '';
  server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });
  let browser;
  try {
    await mkdir(shotsDir, { recursive: true });
    for (let attempt = 0; attempt < 80; attempt++) {
      if (server.exitCode !== null) throw new Error(`Vite fixture server exited.\n${serverOutput}`);
      try {
        const response = await fetch(libraryFixtureUrl);
        if (response.ok) break;
      } catch { /* Vite is still starting. */ }
      if (attempt === 79) throw new Error(`Vite fixture server did not start.\n${serverOutput}`);
      await delay(250);
    }

    browser = await chromium.launch({ headless: true });
    for (const size of sizes) {
      const suffix = `${size.width}x${size.height}`;
      const context = await browser.newContext({
        viewport: size,
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'UTC',
        colorScheme: 'dark',
        reducedMotion: 'reduce',
      });
      await context.route('**/*', async (route) => {
        if (new URL(route.request().url()).origin === new URL(libraryFixtureUrl).origin) return route.continue();
        return route.abort('blockedbyclient');
      });
      await context.routeWebSocket('**/*', (socket) => socket.close({ code: 1000, reason: 'External traffic disabled for screenshots' }));
      try {
        const page = await context.newPage();
        const open = async (route) => {
          await page.goto(`${libraryFixtureUrl}?route=${encodeURIComponent(route)}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
          await page.waitForFunction(() => Boolean(window.__libraryShotFixture), null, { timeout: 15000 });
          const fixture = await page.evaluate(() => window.__libraryShotFixture);
          if (!fixture.ready) throw new Error(`Library fixture failed to seed: ${fixture.error}`);
          await page.evaluate(() => document.fonts.ready);
          return fixture;
        };
        const expectVisible = async (texts, where) => {
          await where.getByText(texts[0], { exact: true }).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
          for (const text of texts) {
            const count = await where.getByText(text, { exact: true }).count();
            if (!count) {
              const visibleText = (await page.locator('body').innerText()).slice(0, 600);
              throw new Error(`Library screen is missing "${text}" (blank or broken page?). Visible text: ${JSON.stringify(visibleText)}`);
            }
          }
        };
        // Page shots (no modal open) must show the extension banner: it is waited for, and a missing one fails the run.
        const extensionBanner = page.getByRole('region', { name: 'Play YouTube Music with the Auden extension.', exact: true });
        const shoot = async (name, { banner = false } = {}) => {
          if (banner) await extensionBanner.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {
            throw new Error(`The extension banner is not shown before the "${name}" screenshot.`);
          });
          await delay(800);
          const path = join(shotsDir, `${name}-${suffix}.png`);
          await page.screenshot({ path, animations: 'disabled', caret: 'hide' });
          console.log(`shots/${name}-${suffix}.png`);
        };

        // Songs tab of the on-device library.
        const songs = await open('/local');
        await expectVisible(songs.songTitles, page.locator('body'));
        await shoot('library', { banner: true });

        // Playlists tab.
        const playlistFixture = await open('/local?tab=playlists');
        // The playlists load after the page opens: wait for the first one before checking them all.
        await page.getByText(Object.keys(playlistFixture.playlists)[0], { exact: true }).first().waitFor({ state: 'visible', timeout: 15000 });
        for (const title of Object.keys(playlistFixture.playlists)) {
          if (!(await page.getByText(title, { exact: true }).count())) {
            throw new Error(`Playlists tab is missing playlist "${title}".`);
          }
        }
        await shoot('library-playlists', { banner: true });

        // One playlist's detail page, by the id the fixture seeded.
        const playlistId = playlistFixture.playlistIds['Night Drive'];
        if (!playlistId) throw new Error('Fixture did not seed the "Night Drive" playlist.');
        await open(`/local/playlist/${encodeURIComponent(playlistId)}`);
        await expectVisible(playlistFixture.playlists['Night Drive'], page.locator('body'));
        await shoot('playlist-detail', { banner: true });

        // Helpers for the dialogs below: each one asserts what it needs before a screenshot is taken.
        const nightDriveId = playlistFixture.playlistIds['Night Drive'];
        const roadTripId = playlistFixture.playlistIds['Road Trip'];
        if (!roadTripId) throw new Error('Fixture did not seed the "Road Trip" Spotify copy.');
        const playlistRoute = (id) => `/local/playlist/${encodeURIComponent(id)}`;
        // Waits for the text to show (async rows load after the dialog opens), then fails loudly if it never does.
        const expectText = async (text, where = page.locator('body')) => {
          await where.getByText(text, { exact: true }).first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
          if (!(await where.getByText(text, { exact: true }).count())) {
            throw new Error(`Screen is missing "${text}" before its screenshot.`);
          }
        };
        const expectPressed = async (locator, label) => {
          if ((await locator.getAttribute('aria-pressed')) !== 'true') throw new Error(`"${label}" is not selected before its screenshot.`);
        };
        const openMenuItem = async (name) => {
          await page.getByRole('button', { name: 'More', exact: true }).click();
          await page.getByRole('menuitem', { name, exact: true }).click();
        };
        // The playlist's editor, then the cover creator from it (a fresh creator each time).
        const openCreator = async () => {
          await open(playlistRoute(nightDriveId));
          await openMenuItem('Edit playlist');
          await page.getByRole('dialog', { name: 'Edit playlist', exact: true }).waitFor({ state: 'visible', timeout: 15000 });
          await page.getByText('Create cover', { exact: true }).click();
          const creator = page.getByRole('dialog', { name: 'Create cover', exact: true });
          await creator.waitFor({ state: 'visible', timeout: 15000 });
          return creator;
        };

        // Multi-selection on Night Drive: three songs picked, the floating selection bar above the player bar.
        await open(playlistRoute(nightDriveId));
        await expectVisible(playlistFixture.playlists['Night Drive'], page.locator('body'));
        await openMenuItem('Select');
        for (const title of ['Midnight Drive', 'Glass Horizon', 'Slow Harbor']) {
          await page.getByText(title, { exact: true }).first().click();
        }
        await expectText('3 selected');
        await shoot('multiselect', { banner: true });

        // The playlist editor with a description set.
        await open(playlistRoute(nightDriveId));
        await openMenuItem('Edit playlist');
        const editor = page.getByRole('dialog', { name: 'Edit playlist', exact: true });
        await editor.waitFor({ state: 'visible', timeout: 15000 });
        if ((await editor.locator('textarea').inputValue()) !== playlistFixture.nightDriveNote) {
          throw new Error('The editor does not show the Night Drive description.');
        }
        await shoot('playlist-editor');

        // The cover creator on the Background tab, with a patterned background.
        const background = await openCreator();
        await background.getByRole('button', { name: 'Background', exact: true }).click();
        await background.getByRole('button', { name: 'Style', exact: true }).click();
        await background.getByRole('button', { name: 'Stripes', exact: true }).click();
        await expectPressed(background.getByRole('button', { name: 'Stripes', exact: true }), 'Stripes');
        await shoot('cover-creator-template');

        // The Text tab: a text layer added and selected, with an effect.
        const text = await openCreator();
        await text.getByRole('button', { name: 'Text', exact: true }).click();
        await text.getByRole('button', { name: 'Add text', exact: true }).click();
        await text.getByRole('textbox', { name: 'Text', exact: true }).fill('Night Drive');
        await text.getByRole('button', { name: 'Effects', exact: true }).click();
        await text.getByRole('button', { name: 'Neon', exact: true }).click();
        await expectPressed(text.getByRole('button', { name: 'Neon', exact: true }), 'Neon');
        await shoot('cover-creator-text');

        // The Stickers tab, with a label added first (Labels tab) and a sticker added from here.
        const sticker = await openCreator();
        await sticker.getByRole('button', { name: 'Labels', exact: true }).click();
        await sticker.locator('[data-testid="label-GLASS"]').click();
        await expectPressed(sticker.locator('[data-testid="label-GLASS"]'), 'Glass label');
        await sticker.getByRole('button', { name: 'Stickers', exact: true }).click();
        await sticker.locator('[data-testid="sticker-STAR"]').click();
        await shoot('cover-creator-sticker');

        // The New playlist dialog on its Import step.
        await open('/local?tab=playlists');
        await extensionBanner.waitFor({ state: 'visible', timeout: 10000 });
        const pillBefore = await playerPill(page).boundingBox();
        const bannerBefore = await extensionBanner.boundingBox();
        await page.getByRole('main').getByRole('button', { name: 'New Playlist', exact: true }).click();
        const flow = page.getByRole('dialog', { name: 'New playlist', exact: true });
        await flow.waitFor({ state: 'visible', timeout: 15000 });
        // The modal covers the page chrome (the player bar and the banner) and nothing under it moves.
        await expectNoRelayout(playerPill(page), pillBefore, 'The player bar');
        await expectNoRelayout(extensionBanner, bannerBefore, 'The extension banner');
        await expectUnderScrim(playerPill(page), 'The player bar');
        await expectUnderScrim(extensionBanner, 'The extension banner');
        await shoot('modal');
        await flow.getByText('Import a playlist', { exact: true }).click();
        const importStep = page.getByRole('dialog', { name: 'Import from', exact: true });
        await importStep.waitFor({ state: 'visible', timeout: 15000 });
        for (const text of ['Playlist file', 'Spotify', 'YouTube Music']) await expectText(text, importStep);
        await shoot('import-flow');

        // Review matches on the Road Trip Spotify copy, opened from its menu.
        await open(playlistRoute(roadTripId));
        await openMenuItem('Review matches');
        const review = page.getByRole('dialog', { name: 'Review matches', exact: true });
        await review.waitFor({ state: 'visible', timeout: 15000 });
        for (const title of playlistFixture.roadTripList) await expectText(title, review);
        for (const status of ['Matched', 'Fixed by you', 'Not found']) await expectText(status, review);
        await shoot('match-review');
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser?.close();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([
        new Promise((resolve) => server.once('exit', resolve)),
        delay(5000),
      ]);
    }
  }
}


async function captureLyricsOnly() {
  const server = spawn(process.execPath, [
    join(root, 'app', 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host', host, '--port', String(port), '--strictPort',
  ], { cwd: join(root, 'app'), stdio: ['ignore', 'pipe', 'pipe'] });
  let serverOutput = '';
  server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });
  let browser;
  try {
    await mkdir(shotsDir, { recursive: true });
    for (let attempt = 0; attempt < 80; attempt++) {
      if (server.exitCode !== null) throw new Error(`Vite fixture server exited.\n${serverOutput}`);
      try {
        const response = await fetch(lyricsFixtureUrl);
        if (response.ok) break;
      } catch { /* Vite is still starting. */ }
      if (attempt === 79) throw new Error(`Vite fixture server did not start.\n${serverOutput}`);
      await delay(250);
    }

    browser = await chromium.launch({ headless: true });
    for (const size of sizes) {
      const suffix = `${size.width}x${size.height}`;
      // Motion stays on: the synced shot is taken mid-scroll, and the dialogs animate in.
      const context = await browser.newContext({
        viewport: size,
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'UTC',
        colorScheme: 'dark',
        reducedMotion: 'no-preference',
      });
      await context.route('**/*', async (route) => {
        if (new URL(route.request().url()).origin === new URL(lyricsFixtureUrl).origin) return route.continue();
        return route.abort('blockedbyclient');
      });
      await context.routeWebSocket('**/*', (socket) => socket.close({ code: 1000, reason: 'External traffic disabled for screenshots' }));
      try {
        const page = await context.newPage();
        // Each shot opens a fresh fixture page, seeded and positioned as the shot needs.
        const open = async ({ positionSec, translate = false, songOffsetMs = null }) => {
          await page.goto(lyricsFixtureUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
          await page.waitForFunction(() => Boolean(window.__lyricsShotFixture), null, { timeout: 15000 });
          await page.evaluate(() => document.fonts.ready);
          await page.evaluate((options) => window.__lyricsShotFixture.apply(options), { positionSec, translate, songOffsetMs });
          await page.evaluate(() => window.__lyricsShotFixture.openSidePanel());
          const panel = page.getByRole('complementary', { name: 'Lyrics', exact: true });
          await expectVisible(panel, 'The lyrics side panel');
          await expectVisible(page.getByText('Midnight City', { exact: true }).first(), 'The player bar title "Midnight City"');
          return panel;
        };
        // The text of the highlighted line inside am-lyrics (its shadow root), or null.
        const activeLine = () => page.evaluate(() => {
          const root = document.querySelector('am-lyrics')?.shadowRoot;
          const active = root?.querySelector('.lyrics-line.active');
          return active ? active.textContent.replace(/\s+/g, ' ').trim() : null;
        });
        const expectActive = async (text) => {
          await page.waitForFunction((expected) => {
            const root = document.querySelector('am-lyrics')?.shadowRoot;
            const active = root?.querySelector('.lyrics-line.active');
            return !!active && active.textContent.replace(/\s+/g, ' ').trim().includes(expected);
          }, text, { timeout: 10000 }).catch(async () => {
            throw new Error(`The highlighted lyric line is not "${text}" (got ${JSON.stringify(await activeLine())}).`);
          });
        };
        const expectVisible = async (locator, what) => {
          await locator.waitFor({ state: 'visible', timeout: 12000 }).catch(() => {});
          if (!(await locator.count()) || !(await locator.first().isVisible())) {
            const visibleText = (await page.locator('body').innerText()).slice(0, 600);
            throw new Error(`${what} is not visible (blank or broken page?). Visible text: ${JSON.stringify(visibleText)}`);
          }
        };
        const expectText = async (text, where = page) => {
          await expectVisible(where.getByText(text, { exact: true }).first(), `"${text}"`);
        };
        const save = async (name) => {
          const path = join(shotsDir, `${name}-${suffix}.png`);
          await page.screenshot({ path, caret: 'hide' });
          console.log(`shots/${name}-${suffix}.png`);
        };
        const LINE_SIX = 'Hold the lantern high above the river';
        const LINE_SEVEN = 'Let the tide carry what we learned';
        const settle = 1200; // The side panel's slide-in and the lines' first placement.

        // 1. Synced lyrics: line 6 is active, then the position moves on one line and the shot is taken 150 ms later.
        const sixSec = await lyricsStart(6);
        const synced = await open({ positionSec: sixSec + 1.2 });
        await expectText(LINE_SIX, synced);
        await expectActive(LINE_SIX);
        await delay(settle);
        await page.evaluate((sec) => window.__lyricsShotFixture.setPosition(sec), (await lyricsStart(7)) + 1.2);
        await delay(150);
        await expectActive(LINE_SEVEN);
        await save('lyrics-synced');

        // 2. Provider dialog: the provider button in the panel header opens the list.
        await open({ positionSec: sixSec + 1.2 });
        await expectText(LINE_SIX);
        await expectActive(LINE_SIX);
        await delay(settle);
        await page.getByRole('complementary', { name: 'Lyrics', exact: true }).hover();
        await delay(350);
        const pillBefore = await playerPill(page).boundingBox();
        await page.getByRole('button', { name: 'LRCLIB', exact: true }).click();
        const providers = page.getByRole('dialog', { name: 'Choose lyrics provider', exact: true });
        await expectVisible(providers, 'The provider dialog');
        await expectVisible(providers.getByText('Saved lyrics', { exact: true }), 'The "Saved lyrics" section');
        await expectVisible(providers.getByText('Use for this song', { exact: true }).first(), 'The "Use for this song" button');
        await expectNoRelayout(playerPill(page), pillBefore, 'The player bar');
        await delay(700);
        await expectUnderScrim(playerPill(page), 'The player bar');
        await expectUnderScrim(providers.locator('header'), 'The provider dialog header');
        await expectScrollableFooter(providers, /^(Save these lyrics|Saved for this song)$/, size.height, 'The provider dialog');
        await save('lyrics-provider');
        // The same dialog scrolled to its bottom: the footer button is reachable and the header has stayed.
        await providers.locator('div.overflow-y-auto').first().evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await delay(300);
        await save('lyrics-provider-bottom');

        // 3. Offset dialog: the song's own offset is +0.3 s, so the timing button is lit.
        await open({ positionSec: sixSec + 1.2, songOffsetMs: 300 });
        await expectText(LINE_SIX);
        await delay(settle);
        const timingPanel = page.getByRole('complementary', { name: 'Lyrics', exact: true });
        await timingPanel.hover();
        await delay(350);
        await page.getByRole('button', { name: 'Timing…', exact: true }).click();
        const offset = page.getByRole('dialog', { name: 'Lyrics offset', exact: true });
        await expectVisible(offset, 'The offset dialog');
        await expectVisible(offset.getByText('+0.3 s', { exact: true }), 'The offset value "+0.3 s"');
        await delay(700);
        await save('lyrics-offset');

        // 4. Manage: Lyric settings (gear) -> Saved lyrics -> Manage lyrics; the library batch button is shown.
        await open({ positionSec: sixSec + 1.2 });
        await expectText(LINE_SIX);
        await delay(settle);
        await timingPanel.hover();
        await delay(350);
        await page.getByRole('button', { name: 'Lyric settings', exact: true }).click();
        const settings = page.getByRole('dialog', { name: 'Lyric settings', exact: true });
        await expectVisible(settings, 'The lyric settings dialog');
        await settings.getByRole('button', { name: /Manage lyrics/ }).click();
        // Manage is a subpage of the same settings dialog: the dialog is renamed, its header gets a back arrow.
        const manage = page.getByRole('dialog', { name: 'Manage lyrics', exact: true });
        await expectVisible(manage, 'The manage lyrics subpage');
        await expectVisible(manage.getByRole('button', { name: 'Back', exact: true }), 'The back arrow of the manage subpage');
        await expectVisible(manage.getByRole('button', { name: 'Get lyrics for the library', exact: true }), 'The "Get lyrics for the library" button');
        await expectVisible(manage.getByText('Midnight City', { exact: false }).first(), 'The saved "Midnight City" entry');
        await delay(700);
        await save('lyrics-manage');
        // Escape on the subpage goes back to the main page of the same dialog first.
        await page.keyboard.press('Escape');
        await expectVisible(page.getByRole('dialog', { name: 'Lyric settings', exact: true }), 'The main page of the lyric settings dialog');
        await delay(600);

        // 5. Translation: the translate toggle on, translated lines under the originals (endpoint answered in place).
        await open({ positionSec: sixSec + 1.2 });
        await expectText(LINE_SIX);
        await delay(settle);
        await timingPanel.hover();
        await delay(350);
        await page.getByRole('button', { name: 'Translate lyrics', exact: true }).click();
        await expectText(`Translated: ${LINE_SIX}`);
        await expectText(LINE_SIX);
        await delay(700);
        await save('lyrics-translation');
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser?.close();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([
        new Promise((resolve) => server.once('exit', resolve)),
        delay(5000),
      ]);
    }
  }
}

/** The player bar's pill (the page's bottom chrome) and the extension banner's region, as the modal checks see them. */
function playerPill(page) {
  return page.locator('[data-player-pill]');
}

/** Fails unless the middle of [locator] is under an open modal's scrim (the scrim covers it). */
async function expectUnderScrim(locator, what) {
  const covered = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return Boolean(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.bg-scrim'));
  });
  if (!covered) throw new Error(`${what} is not under the modal scrim.`);
}

/** Fails if [locator] moved or changed height since [before] (a box from boundingBox() taken before the modal opened). */
async function expectNoRelayout(locator, before, what) {
  const after = await locator.boundingBox();
  if (!before || !after || Math.abs(after.y - before.y) > 0.5 || Math.abs(after.height - before.height) > 0.5) {
    throw new Error(`${what} moved when the modal opened (y ${before?.y} -> ${after?.y}).`);
  }
}

/**
 * A dialog that scrolls: the header stays where it is, the body can be scrolled to its bottom, and the
 * last control (the footer button) then sits inside the viewport, as does the whole card.
 */
async function expectScrollableFooter(dialog, footerName, viewportHeight, what) {
  const header = dialog.locator('header').first();
  const body = dialog.locator('div.overflow-y-auto').first();
  const footer = dialog.getByRole('button', { name: footerName });
  const headerBefore = await header.boundingBox();
  if (!(await body.evaluate((el) => el.scrollHeight > el.clientHeight))) throw new Error(`${what}: the body does not scroll.`);
  await body.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await delay(200);
  const headerAfter = await header.boundingBox();
  if (Math.abs(headerAfter.y - headerBefore.y) > 0.5) throw new Error(`${what}: the header scrolled away.`);
  const box = await footer.boundingBox();
  if (!box || box.y < 0 || box.y + box.height > viewportHeight) throw new Error(`${what}: the footer button is outside the viewport (${JSON.stringify(box)}).`);
  const card = await dialog.boundingBox();
  if (card.y < 0 || card.y + card.height > viewportHeight) throw new Error(`${what}: the card is taller than the viewport.`);
}

/** The start (seconds) of lyric line [index], as the fixture seeds it. */
async function lyricsStart(index) {
  return 2 + index * 4.2;
}

// Replay: Home with its Top Picks and the December banner, Home without the season (the chip), the Replay page (Month
// tab, and its lower sections), and the year story's opener, two mid cards and the summary. Assertions run on each
// size; the WebGL backdrop is asked for with software GL, and the shot says whether it drew or fell back.
async function captureReplayOnly() {
  const server = spawn(process.execPath, [
    join(root, 'app', 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host', host, '--port', String(port), '--strictPort',
  ], { cwd: join(root, 'app'), stdio: ['ignore', 'pipe', 'pipe'] });
  let serverOutput = '';
  server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });
  let browser;
  try {
    await mkdir(shotsDir, { recursive: true });
    for (let attempt = 0; attempt < 80; attempt++) {
      if (server.exitCode !== null) throw new Error(`Vite fixture server exited.\n${serverOutput}`);
      try {
        const response = await fetch(replayFixtureUrl);
        if (response.ok) break;
      } catch { /* Vite is still starting. */ }
      if (attempt === 79) throw new Error(`Vite fixture server did not start.\n${serverOutput}`);
      await delay(250);
    }

    browser = await chromium.launch({
      headless: true,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    for (const size of sizes) {
      const suffix = `${size.width}x${size.height}`;
      const context = await browser.newContext({
        viewport: size,
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'UTC',
        colorScheme: 'dark',
        // Motion stays on: the year story's cards play their entrances, and the shots are taken after them.
        reducedMotion: 'no-preference',
      });
      await context.route('**/*', async (route) => {
        if (new URL(route.request().url()).origin === new URL(replayFixtureUrl).origin) return route.continue();
        return route.abort('blockedbyclient');
      });
      const consoleErrors = [];
      const failures = [];
      try {
        const newPage = async () => {
          const page = await context.newPage();
          // Vite's hot-update socket is the dev server's own (it cannot connect in this run): not an app error.
          page.on('console', (msg) => { if (msg.type() === 'error' && !/\[vite\]|Failed to send error to Vite server/.test(msg.text())) consoleErrors.push(msg.text()); });
          page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
          return page;
        };
        const page = await newPage();
        const open = async (route) => {
          await page.goto(`${replayFixtureUrl}?route=${encodeURIComponent(route)}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
          await page.waitForFunction(() => Boolean(window.__replayShotFixture), null, { timeout: 20000 });
          const fixture = await page.evaluate(() => window.__replayShotFixture);
          if (!fixture?.ready) throw new Error(`Replay fixture failed to seed: ${fixture?.error ?? 'no fixture'}`);
          await page.evaluate(() => document.fonts.ready);
          return fixture;
        };
        const shoot = async (name) => {
          await delay(800);
          const path = join(shotsDir, `${name}-${suffix}.png`);
          await page.screenshot({ path, animations: 'disabled', caret: 'hide' });
          console.log(`shots/${name}-${suffix}.png`);
        };
        const expect = (condition, message) => {
          if (!condition) failures.push(message);
        };

        // 1. Home in the season: the December banner leads, then Top Picks as cover cards.
        await open('/home?replay=season');
        const topPicks = page.locator(`section[aria-label="Top Picks for You"]`);
        await topPicks.waitFor({ state: 'visible', timeout: 20000 });
        await delay(600);
        const banner = page.getByRole('link', { name: /^Replay \d{4}$/ });
        expect(await banner.count() === 1, 'Home in the season has no December Replay banner.');
        await topPicks.hover();
        await delay(500);
        const nextArrow = topPicks.getByRole('button', { name: 'Next Page' });
        // The arrows only exist for a shelf that overflows: a local-only day has at most four lists, so at 1440 they
        // may fit. Asserted when there is something to page through; otherwise reported, not passed.
        const overflows = await topPicks.locator('ul, div').evaluateAll((els) => els.some((el) => el.scrollWidth > el.clientWidth + 2));
        if (size.width === 1440 && overflows) {
          const arrow = await nextArrow.evaluate((el) => ({ opacity: getComputedStyle(el).opacity, disabled: el.disabled }));
          expect(arrow.opacity === '1' && !arrow.disabled, `Top Picks "Next Page" arrow is not visible on hover at 1440 (${JSON.stringify(arrow)}).`);
        } else {
          console.log(`Top Picks arrows not asserted at ${suffix}: the shelf ${overflows ? 'overflows' : 'fits without paging'}.`);
        }
        // The pointer rests over the shelf from the arrow check: moved off, so no cover caption shows a hover underline.
        await page.mouse.move(0, 0);
        await delay(300);
        await shoot('home');
        const topPickCards = await topPicks.locator('li').count();
        expect(topPickCards >= 2, `Top Picks shelf has ${topPickCards} cover cards.`);

        // 2. Home outside the season: the Replay chip in the header, no banner. A June clock for this page.
        const chipPage = await newPage();
        await chipPage.clock.setSystemTime(new Date('2026-06-15T12:00:00Z'));
        await chipPage.goto(`${replayFixtureUrl}?route=${encodeURIComponent('/home')}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await chipPage.waitForFunction(() => Boolean(window.__replayShotFixture), null, { timeout: 20000 });
        await chipPage.locator(`section[aria-label="Top Picks for You"]`).waitFor({ state: 'visible', timeout: 20000 });
        await chipPage.evaluate(() => document.fonts.ready);
        await delay(600);
        expect(await chipPage.getByRole('link', { name: 'Replay', exact: true }).count() === 1, 'Home outside the season has no Replay chip.');
        expect(await chipPage.getByRole('link', { name: /^Replay \d{4}$/ }).count() === 0, 'Home outside the season still shows the December banner.');
        await delay(800);
        await chipPage.screenshot({ path: join(shotsDir, `home-chip-${suffix}.png`), animations: 'disabled', caret: 'hide' });
        console.log(`shots/home-chip-${suffix}.png`);
        await chipPage.close();

        // 3. The Replay page on the Month tab, then its lower sections.
        await open('/replay');
        const monthTab = page.getByRole('button', { name: 'Month', exact: true });
        await monthTab.waitFor({ state: 'visible', timeout: 20000 });
        await monthTab.click();
        await page.getByRole('button', { name: 'Month', exact: true }).and(page.locator('[aria-pressed="true"]')).waitFor({ state: 'visible', timeout: 10000 });
        await page.locator('section[aria-label="Your top songs"]').waitFor({ state: 'visible', timeout: 20000 });
        await delay(1200);
        await shoot('stats');
        await page.evaluate(() => {
          const main = document.getElementById('scrollable-page');
          if (main) main.scrollTop = main.scrollHeight;
        });
        await delay(900);
        await shoot('stats-lower');

        // 4. The year story: the opener, then two mid cards, then the summary. Keys move one card at a time.
        const story = await open('/replay/year');
        await page.locator('.ry-story').waitFor({ state: 'visible', timeout: 20000 });
        const activeIndex = () => page.evaluate(() => [...document.querySelectorAll('.ry-story .ry-card')].findIndex((c) => c.getAttribute('data-active') === 'true'));
        const goTo = async (target) => {
          for (let guard = 0; guard < 80; guard++) {
            const now = await activeIndex();
            if (now === target) return;
            await page.keyboard.press(now < target ? 'ArrowRight' : 'ArrowLeft');
            await page.waitForFunction((from) => {
              const cards = [...document.querySelectorAll('.ry-story .ry-card')];
              return cards.findIndex((c) => c.getAttribute('data-active') === 'true') !== from;
            }, now, { timeout: 5000 });
            await delay(150);
          }
          throw new Error(`The story did not reach card ${target}.`);
        };
        const centred = () => page.evaluate(() => {
          const column = document.querySelector('.ry-story .ry-card[data-active="true"] > div');
          if (!column) return null;
          const box = column.getBoundingClientRect();
          return Math.round(Math.abs(box.left + box.width / 2 - window.innerWidth / 2));
        });
        const blurred = () => page.evaluate(() => {
          const bad = [];
          for (const el of document.querySelector('.ry-story')?.querySelectorAll('*') ?? []) {
            const cs = getComputedStyle(el);
            if (cs.backdropFilter !== 'none' || /blur\(/.test(cs.filter)) bad.push(el.tagName.toLowerCase());
          }
          return bad;
        });
        const backdrop = await page.evaluate(() => (document.querySelector('[data-testid="liquid-fallback"]') ? 'CSS fallback' : document.querySelector('.ry-story canvas') ? 'WebGL canvas' : 'none'));
        console.log(`backdrop at ${suffix}: ${backdrop}`);
        await delay(3800);
        const offCentre = await centred();
        expect(offCentre !== null && offCentre <= 2, `The story column is ${offCentre}px off centre at ${suffix}.`);
        const badNodes = await blurred();
        expect(badNodes.length === 0, `Story elements with blur or backdrop-filter at ${suffix}: ${badNodes.join(', ')}`);
        await shoot('replay-intro');

        const artist = story.slides.indexOf('ARTIST_REVEAL');
        const topSongs = story.slides.indexOf('TOP_SONGS');
        const summary = story.slides.indexOf('SUMMARY');
        expect(artist >= 0 && topSongs >= 0 && summary >= 0, 'The story is missing ARTIST_REVEAL, TOP_SONGS or SUMMARY.');
        await goTo(artist);
        await delay(3500);
        await shoot('replay-card-1');
        await goTo(topSongs);
        await delay(3500);
        await shoot('replay-card-2');
        await goTo(summary);
        await delay(3500);
        expect((await centred()) !== null && (await centred()) <= 2, `The summary card is off centre at ${suffix}.`);
        await shoot('replay-summary');
        await page.close();
      } finally {
        await context.close();
      }
      if (consoleErrors.length) failures.push(`Console errors at ${suffix}: ${consoleErrors.join(' | ')}`);
      if (failures.length) throw new Error(`Replay shots failed at ${suffix}:\n- ${failures.join('\n- ')}`);
      console.log(`assertions passed at ${suffix}`);
    }
  } finally {
    await browser?.close();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([
        new Promise((resolve) => server.once('exit', resolve)),
        delay(5000),
      ]);
    }
  }
}
