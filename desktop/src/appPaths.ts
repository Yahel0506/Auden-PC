import { app } from 'electron';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Dev builds (launched with --dev) get their own folder, so they never clobber a release install's data. */
export const DEV = process.argv.includes('--dev');

/**
 * The app's own folder: in the user's Music directory, or inside the profile when the app was opened with
 * `--user-data-dir`. Settings, the last song and the downloads are kept there, so a second profile sharing the
 * Music folder would overwrite the first one's.
 */
export function appRoot(): string {
  const name = DEV ? 'BitChord-Dev' : 'BitChord';
  const ownProfile = process.argv.some((a) => a.startsWith('--user-data-dir='));
  return join(app.getPath(ownProfile ? 'userData' : 'music'), name);
}

/** The subfolders created inside it on first run. */
export const APP_SUBFOLDERS = ['cache', 'config', 'thumbnails', 'songs', 'lyrics'] as const;

/** Creates the app folder and its subfolders. Returns the root path. */
export function ensureAppFolders(): string {
  const root = appRoot();
  mkdirSync(root, { recursive: true });
  for (const name of APP_SUBFOLDERS) mkdirSync(join(root, name), { recursive: true });
  return root;
}