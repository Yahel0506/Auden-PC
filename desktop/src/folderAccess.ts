import type { Session, WebFrameMain } from 'electron';

/**
 * Chromium calls some folders sensitive (home, Downloads, Documents, the system's) and asks the app before a page may
 * have one. Unanswered, the page's folder picker never settles: nothing happens, and it cannot be opened again. The
 * listener has just chosen the folder in the system's own dialog, for their music, so our page gets it; no other does.
 */
export function allowPickedFolders(session: Session, pageOrigin: string): void {
  session.on('file-system-access-restricted', (_event, details, callback) => {
    callback(details.isDirectory && samePage(details.origin, pageOrigin) ? 'allow' : 'deny');
  });
}

/** Chromium gives an origin with or without its closing slash. */
export const samePage = (origin: string, pageOrigin: string): boolean => origin.replace(/\/$/, '') === pageOrigin.replace(/\/$/, '');

/**
 * Chromium forgets a page's folders when the app closes and gives them back only from a click. The listener chose these
 * once, and a desktop app that loses their music on every start is broken, so the page asks again with a click's rights:
 * only its own function runs, and it asks only for the folders already in the library.
 */
export async function restorePickedFolders(frame: Pick<WebFrameMain, 'executeJavaScript'>): Promise<void> {
  await frame.executeJavaScript('window.__audenRestoreFolders?.()', true).catch(() => {});
}
