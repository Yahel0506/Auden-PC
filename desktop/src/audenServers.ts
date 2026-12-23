/**
 * The page's requests to Auden's own servers, told by their path as the user can pick the server: Listen Together and
 * presence, and Connect's rooms (`/ws/<room>`, `/ws/local/<room>`). Both take the browser origins they list and native
 * clients, which send no Origin.
 */
const PATHS = [/^\/(api\/(time|parties|presence|stats\/live)|ws\/parties)(\/|$)/, /^\/ws\/(local\/)?[0-9a-f]{32}$/];

export function isAudenServerUrl(url: string): boolean {
  try {
    const { pathname } = new URL(url);
    return PATHS.some((path) => path.test(pathname));
  } catch {
    return false;
  }
}
