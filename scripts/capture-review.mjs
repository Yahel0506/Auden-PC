// Screens for UI review, against the Vite dev server and the isolated fixtures (no network):
//   node scripts/capture-review.mjs [name ...]   → shots/review/<name>-<size>.png (all screens with no names)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = 4191;
const base = `http://127.0.0.1:${port}`;
const only = process.argv.slice(2);
const wanted = (name) => !only.length || only.includes(name);
mkdirSync('shots/review', { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: 'app', stdio: 'ignore' });
for (let i = 0; i < 80; i++) {
  try {
    if ((await fetch(`${base}/shots-replay.html`)).ok) break;
  } catch { /* still starting */ }
  await delay(250);
}
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/** Test covers drawn in the page (no files, no network), put on the queue and on what is playing. */
const dressPlayer = () => {
  const cover = (a, b) => {
    const c = document.createElement('canvas');
    c.width = c.height = 600;
    const g = c.getContext('2d');
    const fill = g.createLinearGradient(0, 0, 600, 600);
    fill.addColorStop(0, a);
    fill.addColorStop(1, b);
    g.fillStyle = fill;
    g.fillRect(0, 0, 600, 600);
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.beginPath();
    g.arc(390, 220, 130, 0, Math.PI * 2);
    g.fill();
    return c.toDataURL('image/png');
  };
  const player = window.__bcPlayer;
  const state = player.getState();
  const covers = [cover('#e0567a', '#3a2a7a'), cover('#2a8f9d', '#123047'), cover('#f2a33a', '#7a2a2a'), cover('#5b7cfa', '#1b1b3a'), cover('#54b86a', '#10321f')];
  const names = [['Midnight Drive', 'Nova Lane'], ['Glass Horizon', 'Mira Vale'], ['Low Tide Blues', 'The Tidewater Club'], ['Afterglow', 'Lio Park'], ['Quiet Machine', 'Ada Reyes']];
  const base = state.nowPlaying ?? { videoId: 'fx001Abxxxx', durationSec: 200, album: null };
  const queue = names.map(([title, artist], i) => ({
    ...base,
    videoId: i === 0 ? base.videoId : `fx00${i + 1}Abxxxx`,
    title: i === 0 && state.nowPlaying ? state.nowPlaying.title : title,
    artist: i === 0 && state.nowPlaying ? state.nowPlaying.artist : artist,
    artists: [{ name: artist }],
    artworkUrl: covers[i],
    thumbnail: covers[i],
  }));
  player.setState({ queue: queue.map((track, i) => ({ entryId: state.queue[0]?.entryId && i === 0 ? state.queue[0].entryId : `q${i}`, track })), index: 0, nowPlaying: queue[0] });
};

try {
  for (const size of [{ width: 1440, height: 900 }, { width: 1100, height: 720 }]) {
    const context = await browser.newContext({ viewport: size, locale: 'es-ES', colorScheme: 'dark' });
    await context.route('**/*', (r) => (new URL(r.request().url()).origin === base || r.request().url().startsWith('data:') ? r.continue() : r.abort('blockedbyclient')));
    await context.addInitScript(() => {
      if (location.search.includes('onboarding')) localStorage.removeItem('auden:onboarded');
      else localStorage.setItem('auden:onboarded', '1');
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('pageerror', e.message));
    // The capture machine may have no internet: the offline probe is answered here.
    await page.route('https://www.gstatic.com/generate_204', (r) => r.fulfill({ status: 204 }));
    const open = async (route) => {
      await page.goto(`${base}/shots-replay.html?route=${encodeURIComponent(route)}`);
      await page.waitForFunction(() => window.__replayShotFixture?.ready, null, { timeout: 30000 });
      await delay(1500);
    };
    const shot = async (name) => {
      await delay(1000);
      await page.screenshot({ path: `shots/review/${name}-${size.width}x${size.height}.png` });
      console.log(`shots/review/${name}-${size.width}x${size.height}.png`);
    };
    for (const [name, route] of [['home', '/home'], ['settings', '/settings'], ['appearance', '/settings/appearance'], ['playback', '/settings/playback'], ['dj-settings', '/settings/dj'], ['offline', '/settings/offline'], ['audio', '/settings/audio']]) {
      if (!wanted(name)) continue;
      await open(route);
      await shot(name);
    }
    if (wanted('dj-shelves')) {
      // The sets need songs that can play: the fixture's listening year, with the extension said to be there.
      await open('/replay');
      await page.evaluate(() => {
        window.__bcQuery.setQueryData(['extension', 'detect'], { info: { capabilities: ['yt'], version: '1.0' }, send: async () => null });
        return window.__bcRouter.navigate('/dj');
      });
      await delay(1500);
      await shot('dj-shelves');
    }
    if (wanted('profile')) {
      await open('/home');
      await page.locator('button[aria-haspopup="dialog"]').last().click();
      await delay(700);
      await shot('profile');
    }
    if (wanted('player') || wanted('queue')) {
      await open('/home');
      await page.evaluate(dressPlayer);
      await page.evaluate(() => window.__bcUi.getState().setFullScreen(true));
      await delay(1500);
      if (wanted('player')) await shot('player');
      await page.evaluate(() => window.__bcUi.getState().setFullScreenPanel('queue'));
      if (wanted('queue')) await shot('queue');
      await page.evaluate(() => window.__bcUi.getState().setFullScreenPanel(null));
    }
    if (wanted('onboarding')) {
      await open('/home?onboarding');
      await delay(600);
      await shot('onboarding');
    }
    if (wanted('dj-screen')) {
      await open('/home');
      await page.evaluate(() => {
        window.__bcDj.setState({ phase: 'starting', pending: true });
        window.__bcUi.getState().setFullScreen(true);
      });
      await delay(1500);
      await shot('dj-screen');
    }
    if (wanted('lyrics')) {
      await page.goto(`${base}/shots-lyrics.html`);
      await page.waitForFunction(() => window.__lyricsShotFixture && window.__bcUi, null, { timeout: 30000 });
      await page.evaluate(() => window.__lyricsShotFixture.apply({ positionSec: window.__lyricsShotFixture.lineStartSec(5) + 1.2 }));
      await delay(800);
      await page.evaluate(dressPlayer);
      await page.evaluate(() => {
        window.__bcUi.getState().setFullScreen(true);
        window.__bcUi.getState().setFullScreenPanel('lyrics');
      });
      await delay(2000);
      await shot('lyrics');
      const share = page.getByRole('button', { name: 'Compartir letra' }).first();
      await share.click({ force: true });
      for (const n of [1, 2, 4]) await page.locator('[role="dialog"] li button').nth(n).click();
      await delay(600);
      await shot('lyrics-share');
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.kill();
}
