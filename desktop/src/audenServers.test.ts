import { expect, it } from 'vitest';
import { isAudenServerUrl } from './audenServers';

const room = '0123456789abcdef'.repeat(2);

it('knows the requests that go out as a native client\'s', () => {
  for (const url of ['https://a.example/api/parties', 'wss://a.example/ws/parties/ABC', `wss://c.example/ws/${room}`, `wss://c.example/ws/local/${room}`]) expect(isAudenServerUrl(url), url).toBe(true);
  for (const url of ['https://a.example/api/other', 'wss://c.example/ws/lobby', `wss://c.example/x/ws/${room}`, 'nonsense']) expect(isAudenServerUrl(url), url).toBe(false);
});
