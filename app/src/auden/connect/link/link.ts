import type { ConnectDevice, ServerMessage } from '@bitchord/shared/auden-connect';
import { parseBackup } from '@/auden/backup/format';
import { restoreBackup } from '@/auden/backup/backup';
import { drawMosaics } from '@/auden/backup/mosaics';
import { subscribeToStores } from '@/auden/db/notify';
import { subscribeToFollowed } from '@/auden/library/followedArtists';
import { usePins } from '@/auden/playlists/pins';
import { config } from '@/config';
import { deviceId } from '@/party/listenTogether';
import { ConnectClient } from '../client';
import { deviceName, platform } from '../session';
import { useConnectSettings } from '../store';
import { linkChannel, newCode, Opener, pairChannel, seal, type Channel } from './crypto';
import { useLink, useLinkStatus, type PhoneLink } from './store';
import { COLLECTIONS, LIBRARY_RESTORED, librarySync, setServerOffset, type Collection, type Index, type Rec, type Recs } from './sync';

const me = (): ConnectDevice => ({ deviceId: deviceId(), name: deviceName(), platform: platform() });
const isHex = (v: unknown, digits: number): v is string => typeof v === 'string' && v.length === digits && /^[0-9a-f]+$/.test(v);

/** A sealed conversation with one device over a room of the Connect server. */
class Conversation {
  private client: ConnectClient;
  private outbox: Promise<unknown> = Promise.resolve();
  private inbox: Promise<unknown> = Promise.resolve();
  private opener: Opener;

  constructor(
    private readonly channel: Channel,
    options: { onServer(message: ServerMessage): void; onMessage(message: Record<string, unknown>, from: string): Promise<void> | void; onStatus?(online: boolean): void; onProgress?(fraction: number): void },
  ) {
    this.opener = new Opener(channel.key, options.onProgress);
    this.client = new ConnectClient({
      url: config.connectUrl,
      room: channel.room,
      device: me(),
      onStatus: (status) => options.onStatus?.(status === 'online'),
      onMessage: (message) => {
        options.onServer(message);
        if (message.type !== 'data' || !message.data) return;
        const { data, from } = message;
        this.inbox = this.inbox
          .then(async () => {
            const opened = await this.opener.take(data);
            if (opened) await options.onMessage(opened, from);
          })
          .catch((error: unknown) => console.warn('Auden link', error));
      },
    });
    this.client.start();
  }

  /** Resolves to whether every part left. */
  send(to: string, message: unknown): Promise<boolean> {
    const sent = this.outbox.then(async () => {
      for (const data of await seal(message, this.channel.key)) if (!this.client.send({ type: 'data', to, data })) return false;
      return true;
    });
    this.outbox = sent.catch(() => undefined);
    return sent;
  }

  /** An empty frame to this device itself: a server that knows `data` gives it back, one that does not says so. */
  probe(): void {
    this.client.send({ type: 'data', to: deviceId(), data: '' });
  }

  stop(): void {
    this.client.stop();
  }
}

// ---- Linking ----------------------------------------------------------------------------------

export type Pairing = { state: 'connecting' } | { state: 'waiting'; code: string } | { state: 'unsupported' } | { state: 'linked'; phone: string };

const CODE_LASTS_MS = 10 * 60_000;

/** Shows [onState] a code until a phone answers it, a new one when it runs out. Returns how to stop. */
export function pair(onState: (state: Pairing) => void): () => void {
  let stopped = false;
  let talk: Conversation | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    talk?.stop();
  };
  const begin = async () => {
    talk?.stop();
    const code = newCode();
    const channel = await pairChannel(code);
    if (stopped) return;
    let unsupported = false;
    talk = new Conversation(channel, {
      onStatus: (online) => {
        if (stopped) return;
        if (!online) return onState({ state: 'connecting' });
        onState({ state: 'waiting', code });
        talk?.probe();
      },
      onServer: (message) => {
        if (message.type === 'error' && message.code === 'bad_message' && !unsupported && !stopped) {
          unsupported = true;
          onState({ state: 'unsupported' });
        }
      },
      onMessage: async (message, from) => {
        const { k, key, room, device } = message as { k?: unknown; key?: unknown; room?: unknown; device?: { id?: unknown; name?: unknown } };
        if (stopped || k !== 'pair' || !isHex(key, 64) || !isHex(room, 32) || device?.id !== from) return;
        const link: PhoneLink = { secret: key, room, phone: { id: from, name: typeof device.name === 'string' && device.name.trim() ? device.name.trim().slice(0, 80) : 'Auden' } };
        const { deviceId: id, name } = me();
        if (!(await talk!.send(from, { k: 'paired', device: { id, name } })) || stopped) return;
        // One phone, one code: whoever comes later finds nobody here.
        stopped = true;
        clearTimeout(timer);
        setTimeout(() => talk?.stop(), 1000);
        await librarySync().forget();
        useConnectSettings.getState().setEnabled(true);
        useLink.setState({ link });
        onState({ state: 'linked', phone: link.phone.name });
      },
    });
    timer = setTimeout(() => void begin(), CODE_LASTS_MS);
  };
  onState({ state: 'connecting' });
  void begin();
  return stop;
}

// ---- Linked -----------------------------------------------------------------------------------

/** Edits come in bursts: one look for all of them. */
const LOOK_MS = 2_500;
/** The listening changes with every song, and a month of it is told whole. */
const PLAYS_MS = 5 * 60_000;
const RECORDS = 400;
const SETUP_STALL_MS = 60_000;

/** How the library is told. One that tells it in another way would undo names, pins and orders: nothing is synced with it. */
const SYNC_VERSION = 2;

const settingUp = (): boolean => {
  const setup = useLinkStatus.getState().setup;
  return !!setup && setup.state !== 'done' && setup.state !== 'failed';
};

/** Tells the phone what changed, while there is a conversation with it. */
let spread: ((changed: Recs) => Promise<void>) | null = null;
let playsAt = 0;

/**
 * Notes each change to the library as it is made, until the returned function is called: with the phone away, Connect
 * off or syncing off too, so that a change never passes for one made when they meet again.
 */
export function recordChanges(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const look = async () => {
    if (stopped || settingUp() || !useLink.getState().link) return;
    const plays = Date.now() - playsAt > PLAYS_MS;
    if (plays) playsAt = Date.now();
    const changed = await librarySync().exchange({}, { plays });
    await spread?.(changed);
  };
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void look().catch((error: unknown) => console.warn('Auden sync', error)), LOOK_MS);
  };
  const offs = [
    subscribeToStores((stores) => stores.some((s) => s === 'playlist' || s === 'playlist_entry' || s === 'track' || s === 'listening') && soon()),
    subscribeToFollowed(soon),
    usePins.subscribe(soon),
  ];
  // What changed just before the app was closed.
  soon();
  return () => {
    stopped = true;
    clearTimeout(timer);
    offs.forEach((off) => off());
  };
}

let current: { unlink(): Promise<void>; setUp(): void } | null = null;

/** Talks to the linked phone until the returned function is called. */
export function startLink(link: PhoneLink): () => void {
  let stopped = false;
  let talk: Conversation | null = null;
  let online = false;
  let theySync = false;
  const phone = link.phone.id;
  const status = useLinkStatus.setState;
  // A phone that goes quiet half way leaves a way to try again.
  let stall: ReturnType<typeof setTimeout> | undefined;
  const stillComing = () => {
    clearTimeout(stall);
    stall = setTimeout(() => settingUp() && useLinkStatus.getState().setup?.state !== 'restoring' && status({ setup: { state: 'failed' } }), SETUP_STALL_MS);
  };
  const say = (message: Record<string, unknown>) => (online && talk ? talk.send(phone, message) : Promise.resolve(false));
  const syncing = () => useLink.getState().sync && theySync && !settingUp();

  const greet = () => say({ k: 'hi', v: SYNC_VERSION, name: me().name, sync: useLink.getState().sync });
  const tell = async (recs: Recs) => {
    for (const c of COLLECTIONS) {
      const all = recs[c] ?? [];
      const step = c === 'play' ? 4 : RECORDS;
      for (let i = 0; i < all.length; i += step) await say({ k: 'put', c, r: all.slice(i, i + step) });
    }
  };
  const compare = async () => {
    if (!syncing()) return;
    playsAt = Date.now();
    await librarySync().exchange({}, { plays: true });
    await say({ k: 'digest', c: await librarySync().digest() });
  };
  const onMessage = async (message: Record<string, unknown>, from: string): Promise<void> => {
    if (from !== phone || stopped) return;
    const c = COLLECTIONS.find((x) => x === message.c) as Collection | undefined;
    const r = Array.isArray(message.r) ? (message.r as unknown[]).filter((x) => Array.isArray(x) && typeof x[0] === 'string' && Number.isFinite(x[1]) && typeof x[2] === 'string') : [];
    switch (message.k) {
      case 'hi': {
        theySync = message.sync === true && message.v === SYNC_VERSION;
        if (message.v !== SYNC_VERSION) console.warn('Auden sync: the phone has another version', message.v);
        const name = typeof message.name === 'string' && message.name.trim() ? message.name.trim().slice(0, 80) : link.phone.name;
        const now = useLink.getState().link;
        const room = isHex(message.room, 32) ? message.room : now?.room;
        if (now && room && (now.room !== room || now.phone.name !== name)) useLink.setState({ link: { ...now, room, phone: { id: phone, name } } });
        if (settingUp()) await say({ k: 'setup.get' });
        else await compare();
        return;
      }
      case 'unlink':
        return forget();
      case 'digest': {
        if (!syncing() || !message.c || typeof message.c !== 'object') return;
        const mine = await librarySync().digest();
        for (const x of COLLECTIONS) {
          if ((message.c as Record<string, unknown>)[x] === mine[x]) await librarySync().told(x);
          else await say({ k: 'index', c: x, r: await librarySync().indexOf(x) });
        }
        return;
      }
      case 'index':
        if (!syncing() || !c) return;
        await librarySync().told(c, r as Index);
        // They may have what this device lacks: they only know once told what it has. An answer is not answered.
        if (message.re !== true && (await librarySync().lacks(c, r as Index))) await say({ k: 'index', c, re: true, r: await librarySync().indexOf(c) });
        await tell({ [c]: await librarySync().newerThan(c, r as Index) });
        return;
      case 'put': {
        if (!syncing() || !c) return;
        const changed = await librarySync().exchange({ [c]: r as Rec[] });
        // Said before anything removed here later is: what they are told this device has, it had.
        if (c !== 'play') await say({ k: 'ack', c, r: await librarySync().has(c, r as Rec[]) });
        await tell(changed);
        if (c === 'list' || c === 'detail' || c === 'item') covers();
        return;
      }
      case 'ack':
        if (c && syncing()) await librarySync().told(c, r as Index);
        return;
      case 'setup':
        if (settingUp()) await setUpFrom(message.file);
        return;
      case 'setup.no':
        if (settingUp()) status({ setup: { state: 'failed' } });
    }
  };

  const setUpFrom = async (raw: unknown) => {
    status({ setup: { state: 'restoring' } });
    try {
      const file = parseBackup(JSON.stringify(raw));
      await restoreBackup(file);
      // What the phone had heard is in the library now: known as its own, or its share would be counted twice.
      await librarySync().forget({ heard: { device: phone, months: file.listening } });
      useConnectSettings.getState().setEnabled(true);
      status({ setup: { state: 'done' } });
      await compare();
    } catch (error) {
      console.warn('Auden setup', error);
      status({ setup: { state: 'failed' } });
    }
  };

  let drawing: ReturnType<typeof setTimeout> | undefined;
  const covers = () => {
    clearTimeout(drawing);
    drawing = setTimeout(() => void drawMosaics(), 4_000);
  };

  const forget = async () => {
    useLink.setState({ link: null });
    await librarySync().forget();
  };

  void linkChannel(link.secret).then((channel) => {
    if (stopped) return;
    talk = new Conversation(channel, {
      onProgress: (fraction) => {
        if (!settingUp() || useLinkStatus.getState().setup?.state === 'restoring') return;
        stillComing();
        status({ setup: { state: 'receiving', fraction } });
      },
      onStatus: (up) => {
        if (up) return;
        online = theySync = false;
        status({ phoneOnline: false });
      },
      onServer: (message) => {
        if (message.type === 'welcome') setServerOffset(message.serverMs - Date.now());
        if (message.type !== 'welcome' && message.type !== 'devices') return;
        const here = message.devices.some((d) => d.deviceId === phone && d.online);
        const came = here && !online;
        online = here;
        if (!here) theySync = false;
        status({ phoneOnline: here });
        if (came) void greet();
      },
      onMessage,
    });
  });

  const pass = async (changed: Recs) => void (syncing() && (await tell(changed)));
  spread = pass;
  const onRestored = () => void compare();
  window.addEventListener(LIBRARY_RESTORED, onRestored);
  const offs = [
    () => window.removeEventListener(LIBRARY_RESTORED, onRestored),
    // Turning it on or off is told, and answered with a comparison.
    useLink.subscribe((s, before) => {
      if (s.sync !== before.sync) void greet().then(() => (s.sync ? compare() : undefined));
    }),
  ];
  const mine = {
    unlink: async () => {
      await say({ k: 'unlink' });
      await forget();
    },
    setUp: () => {
      status({ setup: { state: 'waiting' } });
      stillComing();
      if (online) void say({ k: 'setup.get' });
    },
  };
  current = mine;
  // Linked to be set up from: the wait began before this conversation did.
  if (settingUp()) stillComing();

  return () => {
    stopped = true;
    if (current === mine) current = null;
    if (spread === pass) spread = null;
    clearTimeout(drawing);
    clearTimeout(stall);
    offs.forEach((off) => off());
    talk?.stop();
    status({ phoneOnline: false });
  };
}

/** Undoes the link on both sides; the phone hears of it when it is there, and else finds nobody. */
export async function unlink(): Promise<void> {
  if (current) await current.unlink();
  else {
    useLink.setState({ link: null });
    await librarySync().forget();
  }
}

/** Asks the phone for all it has, for a computer that has nothing yet. The library here is replaced. */
export function setUpFromPhone(): void {
  useLinkStatus.setState({ setup: { state: 'waiting' } });
  current?.setUp();
}
