/**
 * The network of devices (docs/CONNECT_NETWORK.md, AUD-79): up to eight equal devices, each holding the same
 * list of who is in and what each is called, and the room they play in. Nobody is in charge: any of them adds, renames
 * and removes any other, and what one says reaches the rest, later too. All here is about the list; link.ts says it.
 */

export const MAX_DEVICES = 8;
/** Devices taken out that are still remembered, so that one who missed it hears of it. */
const MAX_GONE = 64;
const MAX_NAME = 80;

/** A device of the network. Whether it is in, and its name, change apart: renaming one that left does not bring it back. */
export interface Member {
  id: string;
  plat: string;
  in: boolean;
  t: number;
  d: string;
  /** Its public key: none from a version before the network. */
  pub?: string;
  name: string;
  nt: number;
  nd: string;
}

export interface Net {
  room: { id: string; t: number; d: string };
  dev: Member[];
}

export interface Self {
  id: string;
  plat: string;
  name: string;
  pub: string;
}

const later = (t: number, d: string, than: number, d2: string): boolean => t > than || (t === than && d > d2);
export const isHex = (v: unknown, digits: number): v is string => typeof v === 'string' && v.length === digits && /^[0-9a-f]+$/.test(v);
export const cleanName = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, MAX_NAME).trim() : '');
export const newRoom = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export const membersOf = (net: Net | null): Member[] => net?.dev.filter((m) => m.in) ?? [];
export const othersOf = (net: Net | null, me: string): Member[] => membersOf(net).filter((m) => m.id !== me);
export const memberOf = (net: Net | null, id: string): Member | undefined => net?.dev.find((m) => m.id === id);

/** A device alone, before it has met any other. */
export const aloneNet = (me: Self): Net => ({
  room: { id: newRoom(), t: 1, d: me.id },
  dev: [{ id: me.id, plat: me.plat, in: true, t: 1, d: me.id, pub: me.pub, name: me.name, nt: 1, nd: me.id }],
});

function tidy(net: Net): Net {
  const dev = [...net.dev].sort((a, b) => (a.id < b.id ? -1 : 1));
  const gone = dev.filter((m) => !m.in).sort((a, b) => b.t - a.t || (a.id < b.id ? -1 : 1));
  const forgotten = new Set(gone.slice(MAX_GONE).map((m) => m.id));
  return { room: net.room, dev: dev.filter((m) => !forgotten.has(m.id)) };
}

/** What both say, the later word on each thing. */
export function mergeNets(a: Net, b: Net): Net {
  const dev = new Map(a.dev.map((m) => [m.id, m]));
  for (const theirs of b.dev) {
    const mine = dev.get(theirs.id);
    if (!mine) {
      dev.set(theirs.id, theirs);
      continue;
    }
    const being = later(theirs.t, theirs.d, mine.t, mine.d) ? theirs : mine;
    const called = later(theirs.nt, theirs.nd, mine.nt, mine.nd) ? theirs : mine;
    const { pub: _pub, ...rest } = being;
    void _pub;
    dev.set(theirs.id, { ...rest, ...(being.pub && { pub: being.pub }), name: called.name, nt: called.nt, nd: called.nd });
  }
  return tidy({ room: later(b.room.t, b.room.d, a.room.t, a.room.d) ? b.room : a.room, dev: [...dev.values()] });
}

const said = (net: Net): string => {
  const { room, dev } = tidy(net);
  return JSON.stringify([room.id, room.t, room.d, dev.map((m) => [m.id, m.plat, m.in, m.t, m.d, m.pub ?? '', m.name, m.nt, m.nd])]);
};
export const sameNet = (a: Net, b: Net): boolean => said(a) === said(b);

/** [raw] as a network; what is malformed in it is left out, null when nothing is left of it. */
export function parseNet(raw: unknown): Net | null {
  const o = raw as { room?: { id?: unknown; t?: unknown; d?: unknown }; dev?: unknown } | null;
  const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;
  if (!o || typeof o !== 'object' || !isHex(o.room?.id, 32) || !isTime(o.room.t) || typeof o.room.d !== 'string' || !Array.isArray(o.dev)) return null;
  const dev = new Map<string, Member>();
  for (const m of o.dev as Partial<Record<keyof Member, unknown>>[]) {
    if (!m || !isId(m.id) || typeof m.in !== 'boolean' || !isTime(m.t) || typeof m.d !== 'string' || dev.has(m.id)) continue;
    const name = cleanName(m.name);
    const named = name && isTime(m.nt) && typeof m.nd === 'string';
    dev.set(m.id, {
      id: m.id,
      plat: typeof m.plat === 'string' ? m.plat.slice(0, 16) : '',
      in: m.in,
      t: m.t,
      d: m.d,
      ...(isHex(m.pub, 130) && m.pub.startsWith('04') && { pub: m.pub }),
      // A name that isn't one is older than any other.
      name: named ? name : 'Auden',
      nt: named ? (m.nt as number) : 0,
      nd: named ? (m.nd as string) : '',
    });
  }
  if (dev.size > MAX_DEVICES + MAX_GONE) return null;
  return { room: { id: o.room.id, t: o.room.t, d: o.room.d }, dev: [...dev.values()] };
}

// ---- What a device says of the network. [now] is the server's time -----------------------------

const change = (net: Net, id: string, by: (m: Member) => Member): Net => ({ ...net, dev: net.dev.map((m) => (m.id === id ? by(m) : m)) });

/** [net] with [who] in it as of [now]; one that was there keeps its name. */
export function withMember(net: Net, who: { id: string; plat: string; name: string; pub?: string; nt?: number }, by: string, now: number): Net {
  const had = memberOf(net, who.id);
  const being = { id: who.id, plat: who.plat || had?.plat || '', in: true, t: Math.max(now, (had?.t ?? 0) + 1), d: by, ...(who.pub && { pub: who.pub }) };
  const member: Member = { ...being, ...(had ? { name: had.name, nt: had.nt, nd: had.nd } : { name: cleanName(who.name) || 'Auden', nt: who.nt ?? 1, nd: who.id }) };
  return tidy({ ...net, dev: [...net.dev.filter((m) => m.id !== who.id), member] });
}

export function renamed(net: Net, id: string, name: string, by: string, now: number): Net {
  const clean = cleanName(name);
  if (!clean || clean === memberOf(net, id)?.name) return net;
  return change(net, id, (m) => ({ ...m, name: clean, nt: Math.max(now, m.nt + 1), nd: by }));
}

export const withRoom = (net: Net, room: string, by: string, now: number): Net => ({ ...net, room: { id: room, t: Math.max(now, net.room.t + 1), d: by } });

export const withoutMember = (net: Net, id: string, by: string, now: number): Net => change(net, id, (m) => ({ ...m, in: false, t: Math.max(now, m.t + 1), d: by }));

/** [mine] and [theirs] as one, when two devices have just linked: both are in it, though a clock that is behind says one of them left later. */
export function joinNets(mine: Net, theirs: Net, both: readonly string[], by: string, now: number): Net {
  let net = mergeNets(mine, theirs);
  for (const id of both) net = change(net, id, (m) => (m.in ? m : { ...m, in: true, t: Math.max(now, m.t + 1), d: by }));
  return net;
}

/** A phone from before the network chooses the room itself and takes no other: while one is in, the room is its own. */
export const roomOwner = (net: Net): Member | undefined => {
  const old = membersOf(net).filter((m) => !m.pub && m.plat === 'android');
  return old.find((m) => m.id === net.room.d) ?? old[0];
};

/** [net] after someone left, in a room the one who left doesn't know. */
export const moved = (net: Net, by: string, now: number): Net => (roomOwner(net) ? net : withRoom(net, newRoom(), by, now));
