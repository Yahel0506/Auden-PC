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
