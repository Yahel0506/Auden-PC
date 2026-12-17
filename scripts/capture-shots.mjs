// Capture the built app's desktop screens with remote traffic disabled.
// Run `pnpm build` first; screenshots are written to the ignored shots/ folder.

import { access, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appDist = join(root, 'app', 'dist', 'index.html');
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
const screens = [
  { name: 'home', path: '/home' },
  { name: 'new', path: '/new' },
  { name: 'search', path: '/search' },
  { name: 'library-playlists', path: '/library/playlists' },
  { name: 'settings', path: '/settings' },
];

try {
  await access(appDist);
} catch {
  throw new Error('Built app not found at app/dist. Run `pnpm build` before `pnpm shots`.');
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
      // Let local React, routing and skeleton/empty states settle without service traffic.
      await delay(2200);
      const path = join(shotsDir, `${screen.name}-${size.width}x${size.height}.png`);
      await page.screenshot({ path, animations: 'disabled', caret: 'hide' });
      console.log(`shots/${screen.name}-${size.width}x${size.height}.png`);
    }
    await page.goto(fixtureUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await delay(900);
    const fixturePath = join(shotsDir, `home-fixture-${size.width}x${size.height}.png`);
    await page.screenshot({ path: fixturePath, animations: 'disabled', caret: 'hide' });
    console.log(`shots/home-fixture-${size.width}x${size.height}.png`);
    await context.close();
  }
} finally {
  await browser?.close();
  server.kill('SIGTERM');
  fixtureServer.kill('SIGTERM');
}
