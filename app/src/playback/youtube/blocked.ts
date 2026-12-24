/**
 * YouTube refusing this connection for a while. After too many searches Google answers with its "Sorry…" page (403, or
 * 429) for minutes or hours, slowly, whatever is asked. Asking on only makes it last, so once it is seen the searches
 * fail at once for a time instead of each waiting for the same refusal.
 */
export class YouTubeBlockedError extends Error {
  constructor() {
    super('YouTube is limiting this connection');
    this.name = 'YouTubeBlockedError';
  }
}

const COOLDOWN_MS = 2 * 60_000;
let until = 0;

export const isYouTubeBlocked = (now = Date.now()): boolean => now < until;

const isSearch = (url: URL): boolean => url.pathname.endsWith('/search');

/** Sends an InnerTube call with [send], unless searches are being refused. */
export async function unlessBlocked(url: URL, send: () => Promise<Response>): Promise<Response> {
  if (isSearch(url) && isYouTubeBlocked()) throw new YouTubeBlockedError();
  const response = await send();
  // InnerTube's own refusals are JSON; the page in HTML is Google's front door.
  if ((response.status === 403 || response.status === 429) && /text\/html/i.test(response.headers.get('content-type') ?? '')) {
    until = Date.now() + COOLDOWN_MS;
    throw new YouTubeBlockedError();
  }
  if (isSearch(url) && response.ok) until = 0;
  return response;
}

/** Tests start from a clean slate. */
export function resetYouTubeBlocked(): void {
  until = 0;
}
