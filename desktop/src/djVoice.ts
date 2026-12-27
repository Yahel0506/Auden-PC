import { handleVoice } from '../../app/src/auden/dj/voiceProxy';

/** The DJ's voice, asked of the app's own origin: what the web player asks its server, this process answers itself. */
export const DJ_VOICE_PATH = '/api/dj/voice';

/**
 * The key is compiled in, as in the phone's app (scripts/build.mjs). Without one the answer is `no_key` and the DJ goes
 * on with its words on screen. Only the app's own page may spend it.
 */
export async function answerDjVoice(request: Request, key: string, appOrigin: string, send: typeof fetch): Promise<Response> {
  const origin = request.headers.get('origin');
  if (origin && origin !== appOrigin) return new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 });
  // The web's handler wants a same-origin web request; a custom scheme has no origin it can compare.
  const local = 'https://auden.local';
  const asked = new Request(`${local}${DJ_VOICE_PATH}`, {
    method: request.method,
    headers: { origin: local, 'content-type': request.headers.get('content-type') ?? '' },
    body: request.method === 'POST' ? await request.text() : undefined,
  });
  return handleVoice(asked, { FISH_API_KEY: key }, { fetch: send, now: Date.now });
}
