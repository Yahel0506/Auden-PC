import { afterEach, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getPath: (name: string) => `/base/${name}` } }));

const { appRoot } = await import('./appPaths');
const argv = [...process.argv];

afterEach(() => {
  process.argv = [...argv];
});

it('keeps the app folder in Music for the usual profile', () => {
  expect(appRoot()).toBe('/base/music/BitChord');
});

it('keeps it inside the profile when one was given, so two profiles never share settings', () => {
  process.argv = [...argv, '--user-data-dir=/tmp/other'];
  expect(appRoot()).toBe('/base/userData/BitChord');
});
