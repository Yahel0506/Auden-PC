import { describe, expect, it, vi } from 'vitest';
import { answerDjVoice } from './djVoice';

const APP = 'app://bitchord';
const ask = (origin?: string) =>
  new Request(`${APP}/api/dj/voice`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: JSON.stringify({ text: 'Hola', language: 'es' }),
  });

describe('the DJ voice in the desktop app', () => {
  it('asks Fish with the built-in key and gives back the audio', async () => {
    const send = vi.fn(async () => new Response(new Uint8Array([1, 2]), { status: 200 }));
    const reply = await answerDjVoice(ask(APP), 'k', APP, send as unknown as typeof fetch);
    expect(reply.status).toBe(200);
    expect((send.mock.calls[0] as unknown as [string, { headers: Record<string, string> }])[1].headers.authorization).toBe('Bearer k');
  });

  it('says it has no key in a build without one', async () => {
    const reply = await answerDjVoice(ask(), '', APP, vi.fn() as unknown as typeof fetch);
    expect(reply.status).toBe(503);
  });

  it('refuses another page', async () => {
    const send = vi.fn();
    const reply = await answerDjVoice(ask('https://example.com'), 'k', APP, send as unknown as typeof fetch);
    expect(reply.status).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });
});
