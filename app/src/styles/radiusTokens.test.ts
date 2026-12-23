import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const src = fileURLToPath(new URL('..', import.meta.url));

it('every corner radius the app asks for exists: a missing one leaves square corners', () => {
  const css = ['tokens.css', 'global.css'].map((f) => readFileSync(join(src, 'styles', f), 'utf8')).join('\n');
  const known = new Set([...css.matchAll(/(--radius-[\w-]+)\s*:/g)].map((m) => m[1]));
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(tsx?|css)$/.test(f) && !f.includes('.test.'));
  const missing = files.flatMap((f) => [...readFileSync(join(src, f), 'utf8').matchAll(/var\((--radius-[\w-]+)/g)].filter((m) => !known.has(m[1])).map((m) => `${f}: ${m[1]}`));
  expect(missing).toEqual([]);
});
