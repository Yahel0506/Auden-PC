import { beforeEach, expect, it, vi } from 'vitest';
import { isYouTubeBlocked, resetYouTubeBlocked, unlessBlocked, YouTubeBlockedError } from './blocked';

const search = new URL('https://music.youtube.com/youtubei/v1/search');
const sorry = () => new Response('<html>Sorry...', { status: 403, headers: { 'content-type': 'text/html; charset=UTF-8' } });
beforeEach(() => resetYouTubeBlocked());

it('stops asking once Google refuses the connection, and says why', async () => {
  const send = vi.fn(async () => sorry());
  await expect(unlessBlocked(search, send)).rejects.toBeInstanceOf(YouTubeBlockedError);
  await expect(unlessBlocked(search, send)).rejects.toBeInstanceOf(YouTubeBlockedError);
  expect(send).toHaveBeenCalledTimes(1);
  expect(isYouTubeBlocked()).toBe(true);
  // A song's own requests are still tried.
  await expect(unlessBlocked(new URL('https://music.youtube.com/youtubei/v1/player'), async () => new Response('{}'))).resolves.toBeTruthy();
});

it("leaves InnerTube's own refusals to whoever asked", async () => {
  const refusal = new Response('{"error":{}}', { status: 403, headers: { 'content-type': 'application/json' } });
  expect(await unlessBlocked(search, async () => refusal)).toBe(refusal);
  expect(isYouTubeBlocked()).toBe(false);
});
