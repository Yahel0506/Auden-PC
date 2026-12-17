// Copies Auden's supplied logo for the desktop app icon and renders the tray
// icon from Auden Web's supplied favicon. The PNGs are committed; run this again only
// when the logo changes:
//
//   corepack pnpm --dir desktop icon

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const source = readFileSync(new URL('../build/auden-favicon.svg', import.meta.url), 'utf8');
mkdirSync(new URL('../build/', import.meta.url), { recursive: true });
copyFileSync(new URL('../build/auden-logo.png', import.meta.url), new URL('../build/icon.png', import.meta.url));
console.log('build/icon.png');

for (const [scale, suffix] of [[1, ''], [2, '@2x'], [3, '@3x']]) {
  const tray = new Resvg(source, { fitTo: { mode: 'width', value: 16 * scale } }).render().asPng();
  writeFileSync(new URL(`../build/tray${suffix}.png`, import.meta.url), tray);
  console.log(`build/tray${suffix}.png`);
}
