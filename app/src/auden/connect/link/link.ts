import type { ConnectDevice, ConnectPlatform, ServerMessage } from '@bitchord/shared/auden-connect';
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
import { linkChannel, newCode, newDeviceKeys, Opener, pairChannel, readCode, seal, sharedSecret, type Channel } from './crypto';
import { aloneNet, cleanName, isHex, joinNets, MAX_DEVICES, memberOf, membersOf, mergeNets, moved, othersOf, parseNet, renamed, roomOwner, sameNet, withMember, withoutMember, withRoom, type Net, type Self } from './network';
import { forgetAll, isLinked, useLink, useLinkStatus } from './store';
import { COLLECTIONS, LIBRARY_RESTORED, librarySync, serverNow, setServerOffset, type Collection, type Index, type Rec, type Recs } from './sync';

/** What this device goes by: its name in the network, or its own until it is in one. */
export const myName = (): string => memberOf(useLink.getState().net, deviceId())?.name ?? deviceName();
const me = (): ConnectDevice => ({ deviceId: deviceId(), name: myName(), platform: platform() });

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

// ---- The network (network.ts) -----------------------------------------------------------------

const self = (): Self => ({ id: deviceId(), plat: platform(), name: deviceName(), pub: useLink.getState().keys!.pub });

let making: Promise<Net> | null = null;
/** The network this device is in: of itself alone until it meets another, or made of the link that Desktop 0.1.0 had. */
export function ready(): Promise<Net> {
  const { net, keys } = useLink.getState();
  if (net && keys) return Promise.resolve(net);
  return (making ??= (async () => {
    if (!keys) {
      const made = await newDeviceKeys();
      useLink.setState({ keys: made });
    }
    const { link } = useLink.getState();
    let mine = aloneNet(self());
    if (link) {
      const { id, name } = link.phone;
      mine = withMember(mine, { ...self(), nt: 1 }, deviceId(), serverNow());
      mine = {
        room: { id: link.room, t: 1, d: id },
        dev: [...mine.dev, { id, plat: 'android', in: true, t: 1, d: '', name: cleanName(name) || 'Auden', nt: 0, nd: '' }],
      };
      useLink.setState((s) => ({ net: mine, secrets: { ...s.secrets, [id]: link.secret }, said: { ...s.said, [id]: name }, link: null }));
    } else useLink.setState({ net: mine });
    return mine;
  })().finally(() => (making = null)));
}

let changing: Promise<unknown> = Promise.resolve();
/**
 * Makes [change] to the network, one at a time, and does what follows from it: who is out is told and has no channel
 * any more, who is new gets one, and the rest hear of it. [from] is the device whose word this is, with what it [said].
 * Returns whether there is still a network.
 */
function update(change: (net: Net) => Net, { from, heard, secrets, said }: { from?: string; heard?: Net; secrets?: Record<string, string>; said?: Record<string, string> } = {}): Promise<boolean> {
  const run = changing.then(async () => {
    const before = await ready();
    const id = deviceId();
    const next = change(before);
    // Taken out by the others, while this one was away.
    if (!memberOf(next, id)?.in) {
      await forget();
      return false;
    }
    const gone = othersOf(before, id).filter((m) => !memberOf(next, m.id)?.in);
    const came = othersOf(next, id).filter((m) => !memberOf(before, m.id)?.in);
    for (const m of gone) if (memberOf(next, m.id)?.d !== m.id) await peers.get(m.id)?.say({ k: 'unlink' });
    // The first others this device meets: nothing that is missing here was ever removed. Later ones, only as to them.
    if (came.length) await (othersOf(before, id).length ? librarySync().joined(came.map((m) => m.id)) : librarySync().forget());
    const kept = { ...useLink.getState().secrets };
    for (const m of next.dev) {
      const pub = memberOf(before, m.id)?.pub;
      // Out, or back as a new device: the secret was with the one it was.
      if (!m.in || (pub && m.pub && pub !== m.pub)) delete kept[m.id];
    }
    useLink.setState((s) => ({ net: next, secrets: { ...kept, ...secrets }, said: { ...s.said, ...said } }));
    if (!sameNet(before, next)) for (const p of peers.values()) if (p.id !== from) void p.tellNet();
    if (from && heard && !sameNet(next, heard)) void peers.get(from)?.tellNet();
    // One from before the network hears of the room in a greeting.
    if (before.room.id !== next.room.id) for (const p of peers.values()) if (!p.speaksNet()) void p.greet();
    for (const m of gone) if (memberOf(next, m.id)?.d === m.id && before.room.id === next.room.id) leaveRoomOf(next);
    return true;
  });
  changing = run.catch((error: unknown) => console.warn('Auden network', error));
  return run;
}

/** Someone left by itself, and knows the room: the first of those here makes another, or any of them if it doesn't. */
function leaveRoomOf(net: Net): void {
  const room = net.room.id;
  const id = deviceId();
  const move = () => void update((now) => (now.room.id === room ? moved(now, id, serverNow()) : now));
  const here = [id, ...othersOf(net, id).filter((m) => useLinkStatus.getState().online.includes(m.id)).map((m) => m.id)];
  if (here.sort()[0] === id) move();
  else setTimeout(move, 10_000);
}

async function forget(): Promise<void> {
  forgetAll();
  await librarySync().forget();
}

/** Names a device of the network, this one or any other. */
export const rename = (id: string, name: string): Promise<boolean> => update((net) => renamed(net, id, name, deviceId(), serverNow()));

/** Takes another device out. What it knows no longer leads here: the rest go on in another room. */
export const remove = (id: string): Promise<boolean> => update((net) => moved(withoutMember(net, id, deviceId(), serverNow()), deviceId(), serverNow()));

/** Takes this device out. The others go on, and each keeps its music. */
export async function leave(): Promise<void> {
  const net = withoutMember(await ready(), deviceId(), deviceId(), serverNow());
  await Promise.all([...peers.values()].map((p) => (p.speaksNet() ? p.say({ k: 'net', v: 1, ...net }) : p.say({ k: 'unlink' }))));
  await forget();
}

// ---- Linking ----------------------------------------------------------------------------------

export type Pairing = { state: 'connecting' } | { state: 'waiting'; code: string } | { state: 'unsupported' } | { state: 'full' } | { state: 'linked'; id: string; name: string };
export type Joining = { state: 'connecting' } | { state: 'failed'; why: 'code' | 'nobody' | 'silent' | 'offline' | 'full' | 'unsupported' } | { state: 'linked'; id: string; name: string };

const CODE_LASTS_MS = 10 * 60_000;
const ANSWER_MS = 15_000;

/** This device's network with itself in it as of now, as it is said when linking: one that had been taken out comes back so. */
const mineNow = (net: Net): Net => withMember(net, { ...self(), name: myName() }, deviceId(), serverNow());

interface Other {
  id: string;
  name: string;
  plat: string;
  /** Its network; null from a version before it. */
  net: Net | null;
}

/** [other] is linked with this device, by [secret]. */
async function met(other: Other, secret: string): Promise<void> {
  const now = serverNow();
  await update(
    (net) => {
      const mine = mineNow(net);
      return other.net ? joinNets(mine, other.net, [deviceId(), other.id], deviceId(), now) : withMember(mine, other, deviceId(), now);
    },
    { secrets: { [other.id]: secret }, ...(!other.net && { said: { [other.id]: other.name } }) },
  );
  useConnectSettings.getState().setEnabled(true);
}

const readDevice = (raw: unknown, from: string): { id: string; name: string } | null => {
  const device = raw as { id?: unknown; name?: unknown } | undefined;
  return device?.id === from ? { id: from, name: cleanName(device.name) || 'Auden' } : null;
};

/** The kind of each device of a room, as the server last said. */
class Room {
  private kinds = new Map<string, ConnectPlatform>();
  /** Someone else who is there. */
  other: string | null = null;
  hear(message: ServerMessage): void {
    if (message.type !== 'welcome' && message.type !== 'devices') return;
    if (message.type === 'welcome') setServerOffset(message.serverMs - Date.now());
    for (const d of message.devices) this.kinds.set(d.deviceId, d.platform);
    this.other = message.devices.find((d) => d.online && d.deviceId !== deviceId())?.deviceId ?? null;
  }
  kindOf(id: string): string {
    return this.kinds.get(id) ?? '';
  }
}

/** Shows [onState] a code until a device answers it, a new one when it runs out. Returns how to stop. */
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
    await ready();
    if (stopped) return;
    let unsupported = false;
    const room = new Room();
    talk = new Conversation(channel, {
      onStatus: (online) => {
        if (stopped) return;
        if (!online) return onState({ state: 'connecting' });
        onState({ state: 'waiting', code });
        talk?.probe();
      },
      onServer: (message) => {
        room.hear(message);
        if (message.type === 'error' && message.code === 'bad_message' && !unsupported && !stopped) {
          unsupported = true;
          onState({ state: 'unsupported' });
        }
      },
      onMessage: async (message, from) => {
        const device = readDevice(message.device, from);
        if (stopped || message.k !== 'pair' || !isHex(message.key, 64) || !device) return;
        const theirs = parseNet(message.net);
        const mine = mineNow(await ready());
        const both = theirs ? joinNets(mine, theirs, [deviceId(), from], deviceId(), serverNow()) : withMember(mine, { ...device, plat: room.kindOf(from) }, deviceId(), serverNow());
        if (membersOf(both).length > MAX_DEVICES) {
          await talk!.send(from, { k: 'pair.no', why: 'full' });
          return onState({ state: 'full' });
        }
        const { deviceId: id, name } = me();
        if (!(await talk!.send(from, { k: 'paired', device: { id, name }, ...(theirs && { net: both }) })) || stopped) return;
        // One device, one code: whoever comes later finds nobody here.
        stopped = true;
        clearTimeout(timer);
        setTimeout(() => talk?.stop(), 1000);
        await met({ ...device, plat: room.kindOf(from), net: theirs }, message.key);
        onState({ state: 'linked', id: from, name: memberOf(useLink.getState().net, from)?.name ?? device.name });
      },
    });
    timer = setTimeout(() => void begin(), CODE_LASTS_MS);
  };
  onState({ state: 'connecting' });
  void begin();
  return stop;
}

/** Links with the device that shows the code [typed]. Returns how to stop. */
export function join(typed: string, onState: (state: Joining) => void): () => void {
  let stopped = false;
  let talk: Conversation | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    talk?.stop();
  };
  const end = (state: Joining) => {
    if (stopped) return;
    stop();
    onState(state);
  };
  const wait = (why: 'offline' | 'silent') => {
    clearTimeout(timer);
    timer = setTimeout(() => end({ state: 'failed', why }), ANSWER_MS);
  };
  const code = readCode(typed);
  if (!code) {
    onState({ state: 'failed', why: 'code' });
    return stop;
  }
  onState({ state: 'connecting' });
  wait('offline');
  void (async () => {
    const [channel] = await Promise.all([pairChannel(code), ready()]);
    if (stopped) return;
    const room = new Room();
    const secret = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
    let asked: string | null = null;
    talk = new Conversation(channel, {
      onServer: (message) => {
        room.hear(message);
        if (message.type === 'error' && message.code === 'bad_message') return end({ state: 'failed', why: 'unsupported' });
        if (message.type !== 'welcome' || asked || stopped) return;
        if (!room.other) return end({ state: 'failed', why: 'nobody' });
        asked = room.other;
        wait('silent');
        void ready().then((now) => {
          const net = mineNow(now);
          const { deviceId: id, name } = me();
          return talk!.send(asked!, { k: 'pair', key: secret, room: net.room.id, device: { id, name }, net });
        });
      },
      onMessage: async (message, from) => {
        if (stopped || from !== asked) return;
        if (message.k === 'pair.no') return end({ state: 'failed', why: message.why === 'full' ? 'full' : 'silent' });
        const device = readDevice(message.device, from);
        if (message.k !== 'paired' || !device) return;
        clearTimeout(timer);
        await met({ ...device, plat: room.kindOf(from), net: parseNet(message.net) }, secret);
        end({ state: 'linked', id: from, name: memberOf(useLink.getState().net, from)?.name ?? device.name });
      },
    });
  })();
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

const status = useLinkStatus.setState;
/** The device this one is being set up from. */
let source: string | null = null;
const settingUp = (): boolean => {
  const setup = useLinkStatus.getState().setup;
  return !!setup && setup.state !== 'done' && setup.state !== 'failed';
};
// A device that goes quiet half way leaves a way to try again.
let stall: ReturnType<typeof setTimeout> | undefined;
const stillComing = () => {
  clearTimeout(stall);
  stall = setTimeout(() => settingUp() && useLinkStatus.getState().setup?.state !== 'restoring' && status({ setup: { state: 'failed' } }), SETUP_STALL_MS);
};

let drawing: ReturnType<typeof setTimeout> | undefined;
const covers = () => {
  clearTimeout(drawing);
  drawing = setTimeout(() => void drawMosaics(), 4_000);
};

let playsAt = 0;
const peers = new Map<string, Peer>();
/** Tells what changed in the library to every device there but [except]. */
const spread = async (recs: Recs, except?: string) => void (await Promise.all([...peers.values()].map((p) => p.id !== except && p.tell(recs))));

/**
 * Notes each change to the library as it is made, until the returned function is called: with the others away, Connect
 * off or syncing off too, so that a change never passes for one made when they meet again.
 */
export function recordChanges(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const look = async () => {
    if (stopped || settingUp() || !isLinked()) return;
    const plays = Date.now() - playsAt > PLAYS_MS;
    if (plays) playsAt = Date.now();
    await spread(await librarySync().exchange({ plays }));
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

/** One device of the network, and the conversation with it. */
class Peer {
  private stopped = false;
  private talk: Conversation | null = null;
  private online = false;
  private theySync = false;
  private net = false;

  constructor(
    readonly id: string,
    /** What the channel is made of: another one means another channel. */
    readonly origin: string,
    secret: Promise<string>,
  ) {
    void secret.then(linkChannel).then((channel) => this.open(channel), (error: unknown) => console.warn('Auden link', error));
  }

  private open(channel: Channel): void {
    if (this.stopped) return;
    this.talk = new Conversation(channel, {
      onProgress: (fraction) => {
        if (this.id !== source || !settingUp() || useLinkStatus.getState().setup?.state === 'restoring') return;
        stillComing();
        status({ setup: { state: 'receiving', fraction } });
      },
      onStatus: (up) => void (!up && this.seen(false)),
      onServer: (message) => {
        if (message.type === 'welcome') setServerOffset(message.serverMs - Date.now());
        if (message.type !== 'welcome' && message.type !== 'devices') return;
        const there = message.devices.find((d) => d.deviceId === this.id && d.online);
        const came = !!there && !this.online;
        this.seen(!!there);
        if (came) void this.greet();
      },
      onMessage: (message, from) => (from === this.id && !this.stopped ? this.hear(message) : undefined),
    });
  }

  private seen(online: boolean): void {
    if (!online) this.theySync = this.net = false;
    if (this.online === online) return;
    this.online = online;
    status((s) => ({ online: online ? [...s.online, this.id] : s.online.filter((x) => x !== this.id) }));
  }

  stop(): void {
    this.stopped = true;
    this.seen(false);
    this.talk?.stop();
  }

  say(message: Record<string, unknown>): Promise<boolean> {
    return this.online && this.talk ? this.talk.send(this.id, message) : Promise.resolve(false);
  }

  /** Whether it has said that it knows of networks, now or before. */
  speaksNet(): boolean {
    return this.net || !!memberOf(useLink.getState().net, this.id)?.pub;
  }

  greet(): Promise<boolean> {
    const { net, sync } = useLink.getState();
    return this.say({ k: 'hi', v: SYNC_VERSION, name: myName(), sync, ...(net && { room: net.room.id }), net: 1 });
  }

  /** Only to one that has greeted: what is said before is not heard as an answer to anything. */
  tellNet(): Promise<boolean> {
    const { net } = useLink.getState();
    return this.net && net ? this.say({ k: 'net', v: 1, ...net }) : Promise.resolve(false);
  }

  private syncing(): boolean {
    return useLink.getState().sync && this.theySync && !settingUp();
  }

  async tell(recs: Recs): Promise<void> {
    if (!this.syncing()) return;
    for (const c of COLLECTIONS) {
      const all = recs[c] ?? [];
      const step = c === 'play' ? 4 : RECORDS;
      for (let i = 0; i < all.length; i += step) await this.say({ k: 'put', c, r: all.slice(i, i + step) });
    }
  }

  async compare(): Promise<void> {
    if (!this.syncing()) return;
    playsAt = Date.now();
    await librarySync().exchange({ plays: true });
    await this.say({ k: 'digest', c: await librarySync().digest() });
  }

  setUp(): void {
    void this.say({ k: 'setup.get' });
  }

  private async hear(message: Record<string, unknown>): Promise<void> {
    const c = COLLECTIONS.find((x) => x === message.c) as Collection | undefined;
    const r = Array.isArray(message.r) ? (message.r as unknown[]).filter((x) => Array.isArray(x) && typeof x[0] === 'string' && Number.isFinite(x[1]) && typeof x[2] === 'string') : [];
    switch (message.k) {
      case 'hi': {
        this.theySync = message.sync === true && message.v === SYNC_VERSION;
        if (message.v !== SYNC_VERSION) console.warn('Auden sync: a device has another version', message.v);
        this.net = message.net === 1;
        if (this.net) await this.tellNet();
        else await this.fromBefore(message);
        if (this.id === source && settingUp()) await this.say({ k: 'setup.get' });
        else await this.compare();
        return;
      }
      case 'net': {
        const heard = parseNet(message);
        if (heard) await update((net) => mergeNets(net, heard), { from: this.id, heard });
        return;
      }
      case 'unlink':
        // From one of the network, this device was taken out of it. One from before it can only take itself out.
        if (this.speaksNet()) await forget();
        else await update((net) => moved(withoutMember(net, this.id, deviceId(), serverNow()), deviceId(), serverNow()));
        return;
      case 'digest': {
        if (!this.syncing() || !message.c || typeof message.c !== 'object') return;
        const mine = await librarySync().digest();
        for (const x of COLLECTIONS) {
          if ((message.c as Record<string, unknown>)[x] === mine[x]) await librarySync().told(this.id, x);
          else await this.say({ k: 'index', c: x, r: await librarySync().indexOf(x) });
        }
        return;
      }
      case 'index':
        if (!this.syncing() || !c) return;
        await librarySync().told(this.id, c, r as Index);
        // They may have what this device lacks: they only know once told what it has. An answer is not answered.
        if (message.re !== true && (await librarySync().lacks(c, r as Index))) await this.say({ k: 'index', c, re: true, r: await librarySync().indexOf(c) });
        await this.tell({ [c]: await librarySync().newerThan(c, r as Index) });
        return;
      case 'put': {
        if (!this.syncing() || !c) return;
        const { changed, taken } = await librarySync().take(this.id, { [c]: r as Rec[] });
        // Said before anything removed here later is: what they are told this device has, it had.
        if (c !== 'play') await this.say({ k: 'ack', c, r: await librarySync().has(c, r as Rec[]) });
        await spread(changed);
        // The rest may not have a channel with the one who said it, or not yet. What they had they do not pass on.
        await spread(taken, this.id);
        if (c === 'list' || c === 'detail' || c === 'item') covers();
        return;
      }
      case 'ack':
        if (c && this.syncing()) await librarySync().told(this.id, c, r as Index);
        return;
      case 'setup.get':
        // A computer has no backup of a phone to give.
        await this.say({ k: 'setup.no' });
        return;
      case 'setup':
        if (this.id === source && settingUp()) await this.setUpFrom(message.file);
        return;
      case 'setup.no':
        if (this.id === source && settingUp()) status({ setup: { state: 'failed' } });
    }
  }

  /** The greeting of a version before the network: its name counts when it is another one, and a phone's room is the room. */
  private async fromBefore(message: Record<string, unknown>): Promise<void> {
    const { net, said } = useLink.getState();
    const name = cleanName(message.name);
    const known = memberOf(net, this.id);
    if (!net || !known) return;
    const owner = roomOwner(net);
    const room = known.plat === 'android' && isHex(message.room, 32) && message.room !== net.room.id && (!owner || owner.id === this.id) ? message.room : null;
    // The first one it gives, for one already named here by hand, is only noted.
    const newName = name && name !== said[this.id] ? name : null;
    if (!room && !newName) return;
    await update(
      (now) => {
        const named = newName && (said[this.id] !== undefined || known.nt === 0) ? renamed(now, this.id, newName, this.id, said[this.id] === undefined ? 1 : serverNow()) : now;
        return room ? withRoom(named, room, this.id, serverNow()) : named;
      },
      newName ? { said: { [this.id]: newName } } : {},
    );
  }

  private async setUpFrom(raw: unknown): Promise<void> {
    status({ setup: { state: 'restoring' } });
    try {
      const file = parseBackup(JSON.stringify(raw));
      await restoreBackup(file);
      // What the phone had heard is in the library now: known as its own, or its share would be counted twice.
      await librarySync().forget({ heard: { device: this.id, months: file.listening } });
      useConnectSettings.getState().setEnabled(true);
      status({ setup: { state: 'done' } });
      for (const p of peers.values()) await p.compare();
    } catch (error) {
      console.warn('Auden setup', error);
      status({ setup: { state: 'failed' } });
    }
  }
}

/** Talks to every device of the network until the returned function is called. */
export function startLinks(): () => void {
  let stopped = false;
  const id = deviceId();
  const meet = () => {
    if (stopped) return;
    const { net, keys, secrets } = useLink.getState();
    const wanted = new Map<string, { origin: string; secret: () => Promise<string> }>();
    for (const m of othersOf(net, id)) {
      const known = secrets[m.id];
      if (known) wanted.set(m.id, { origin: known, secret: () => Promise.resolve(known) });
      else if (m.pub && keys) wanted.set(m.id, { origin: m.pub, secret: () => sharedSecret(keys, m.pub!) });
    }
    for (const p of [...peers.values()]) {
      if (wanted.get(p.id)?.origin === p.origin) continue;
      p.stop();
      peers.delete(p.id);
    }
    for (const [other, { origin, secret }] of wanted) if (!peers.has(other)) peers.set(other, new Peer(other, origin, secret()));
  };
  const onRestored = () => void (async () => {
    for (const p of peers.values()) await p.compare();
  })();
  window.addEventListener(LIBRARY_RESTORED, onRestored);
  const off = useLink.subscribe((s, before) => {
    if (s.net !== before.net || s.secrets !== before.secrets || s.keys !== before.keys) meet();
    // Turning it on or off is told, and answered with a comparison.
    if (s.sync !== before.sync) for (const p of peers.values()) void p.greet().then(() => (s.sync ? p.compare() : undefined));
  });
  void ready().then(meet);
  // Linked to be set up from: the wait began before this conversation did.
  if (settingUp()) stillComing();
  return () => {
    stopped = true;
    off();
    window.removeEventListener(LIBRARY_RESTORED, onRestored);
    clearTimeout(drawing);
    clearTimeout(stall);
    for (const p of peers.values()) p.stop();
    peers.clear();
  };
}

/** Asks [id] (or the one asked before) for all it has, for a computer that has nothing yet. The library here is replaced. */
export function setUpFrom(id: string | null = source): void {
  source = id;
  status({ setup: { state: 'waiting' } });
  if (!peers.size) return;
  stillComing();
  if (id) peers.get(id)?.setUp();
}
