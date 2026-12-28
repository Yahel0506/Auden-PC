// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePins } from '@/auden/playlists/pins';
import { createPlaylist } from '@/auden/playlists/store';
import { linkChannel, seal } from './crypto';
import { ready, recordChanges, startLinks } from './link';
import { useLink, type PhoneLink } from './store';
import { librarySync, type Index } from './sync';

const wire = vi.hoisted(() => ({ hear: null as ((message: unknown) => void) | null }));
vi.mock('../client', () => ({
  ConnectClient: class {
    constructor(options: { onMessage(message: unknown): void }) {
      wire.hear = options.onMessage;
    }
    start() {}
    stop() {}
    send() {
      return true;
    }
  },
}));

const link: PhoneLink = { secret: 'ab'.repeat(32), room: 'c'.repeat(32), phone: { id: 'phone', name: 'Phone' } } as PhoneLink;
const HOUR = 3_600_000;
const START = Date.UTC(2026, 11, 1);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: START });
  useLink.setState({ net: null, keys: null, secrets: {}, said: {}, link, sync: true });
});
afterEach(() => {
  vi.useRealTimers();
});

it('dates a change when it is made, with the conversation stopped and syncing off', async () => {
  useLink.setState({ sync: false });
  const stop = recordChanges();
  await vi.advanceTimersByTimeAsync(10_000);
  await librarySync().indexOf('list');
  const { id } = await createPlaylist('Trip');
  await vi.advanceTimersByTimeAsync(10_000);
  await librarySync().indexOf('list');
  vi.setSystemTime(START + HOUR);
  usePins.setState({ pinned: [id] });
  await vi.advanceTimersByTimeAsync(10_000);
  await librarySync().indexOf('list');
  vi.setSystemTime(START + 5 * HOUR);
  await librarySync().exchange();
  const pinned = (await librarySync().indexOf('detail')).find(([x]) => x.endsWith('\npinned'))!;
  expect(pinned[1]).toBeGreaterThanOrEqual(START + HOUR);
  expect(pinned[1]).toBeLessThan(START + 2 * HOUR);
  stop();
});

it('takes no word of what the phone has from one of another version', async () => {
  const told = vi.spyOn(librarySync(), 'told');
  await ready();
  const stop = startLinks();
  const { key } = await linkChannel(link.secret);
  await vi.waitFor(() => expect(wire.hear).not.toBeNull());
  const say = async (message: unknown) => {
    for (const data of await seal(message, key)) wire.hear!({ type: 'data', from: 'phone', data });
  };
  wire.hear!({ type: 'welcome', serverMs: Date.now(), devices: [{ deviceId: 'phone', online: true }] });
  const r: Index = [['x', 1, 'me']];
  await say({ k: 'hi', v: 1, sync: true });
  await say({ k: 'ack', c: 'item', r });
  await say({ k: 'hi', v: 2, sync: true });
  await say({ k: 'ack', c: 'artist', r });
  await vi.waitFor(() => expect(told).toHaveBeenCalledWith('phone', 'artist', r));
  expect(told).toHaveBeenCalledTimes(1);
  stop();
});
