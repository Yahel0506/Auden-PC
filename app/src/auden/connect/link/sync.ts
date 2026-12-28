import { openDB, type IDBPDatabase } from 'idb';
import { homePlaylistId, phonePlaylistId } from '@/auden/backup/ids';
import type { FollowedArtist } from '@/auden/backup/format';
import { newTrack } from '@/auden/db/dao';
import { notifyStores } from '@/auden/db/notify';
import { openAudenDb, type PlaylistEntryRow, type PlaylistRow, type StoredBucket, type TrackRow } from '@/auden/db/schema';
import { followedArtists, setFollowedArtists } from '@/auden/library/followedArtists';
import { kindOf } from '@/auden/library/listKind';
import { deviceId } from '@/party/listenTogether';
import { MAX_PINNED, usePins } from '@/auden/playlists/pins';
import { LIKED_PLAYLIST_ID } from '@/auden/playlists/store';
import { isSilent, portableShare, webArt, withoutShare, withShare } from './listening';

/**
 * The library, kept the same on every linked device (docs/CONNECT_LINK.md). It is seen as records, each with a version:
 * the time it last changed and the device that changed it. The later version of a record wins on both sides. What a list
 * is made of (its name, its cover, each song) are records of their own, so changes made apart to different things all
 * stay; and a list removed on one side with something in it that side never saw is kept, whole. Nothing
 * in the app has to say what it changed: a look at the library against what it was at the last one (the shadow) does.
 */

export const COLLECTIONS = ['list', 'detail', 'item', 'artist', 'play'] as const;
export type Collection = (typeof COLLECTIONS)[number];
/** `[id, time, device, value]`; a null value says the record was removed. */
export type Rec = [id: string, t: number, d: string, value: unknown];
export type Recs = Partial<Record<Collection, Rec[]>>;
/** `[id, time, device]` of every record of a collection. */
export type Index = [id: string, t: number, d: string][];

interface Song {
  videoId: string | null;
  spotifyId: string | null;
  isrc: string | null;
  title: string;
  artist: string;
  artistId: string | null;
  album: string | null;
  albumId: string | null;
  thumbnailUrl: string | null;
  durationMs: number | null;
  isVideo: boolean;
}
/** That a list is there; the title is only for one that has to be made, its name is a detail. */
interface ListValue {
  title: string;
  createdAt: number;
  sourceId: string | null;
  kind: string;
}
/** What can be told of a list, each a record `<list>\n<field>`. One that is not there is as a new list has it. */
const FIELDS = ['title', 'pinned', 'cover', 'note', 'order'] as const;
type Field = (typeof FIELDS)[number];
interface ItemValue {
  song: Song;
  addedAt: number;
}

interface Shadow {
  /** `<collection>\n<id>` */
  k: string;
  t: number;
  d: string;
  /** The record as this library shows it, hashed; null when it does not (removed, or not something it can hold). */
  l: string | null;
  gone?: true;
  /**
   * Was here when these devices were linked and they have not been told: a removal they made before is not of this. True
   * for every device, until it says it has it: how a first look leaves it.
   */
  fresh?: true | string[];
  /** The devices that have said they have this version, or it came from. */
  at?: string[];
  /** How that was kept while there was only one other device: changed here, and not told. With neither, it has it. */
  untold?: true;
  /** Pinned on the other device, with no place left for it here: still told as pinned, or it would be unpinned there. */
  full?: true;
  /** What the library itself cannot answer: another device's listening, the order another device gave a list. */
  v?: unknown;
}

/** What Liked goes by between devices: each keeps it in its own way. */
const LIKED = 'liked';
const wireId = (id: string): string => (id === LIKED_PLAYLIST_ID ? LIKED : phonePlaylistId(id));
const homeId = (id: string): string => (id === LIKED ? LIKED_PLAYLIST_ID : homePlaylistId(id));
const keyOf = (c: Collection, id: string): string => `${c}\n${id}`;
const collectionOf = (k: string): Collection => k.slice(0, k.indexOf('\n')) as Collection;
const idOf = (k: string): string => k.slice(k.indexOf('\n') + 1);
/** A song or a detail is of a list: `<list>\n<song or field>`. */
const isPart = (c: Collection): boolean => c === 'item' || c === 'detail';
const listOf = (id: string): string => id.slice(0, id.indexOf('\n'));
const partOf = (id: string): string => id.slice(id.indexOf('\n') + 1);

/** What a song goes by on every device; null for one that is only a file here. */
const songKey = (row: Pick<TrackRow, 'videoId' | 'spotifyId'>): string | null => (row.videoId ? `v:${row.videoId}` : row.spotifyId ? `s:${row.spotifyId}` : null);

const newer = (a: { t: number; d: string }, b: { t: number; d: string } | undefined): boolean => !b || a.t > b.t || (a.t === b.t && a.d > b.d);

/** cyrb53: tells a changed record from an unchanged one, on this computer only. */
function hash(value: unknown): string {
  const text = JSON.stringify(value);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Pins a list, at the end; false when there is no place for it. As the pins are now, and in [rows] as they were read. */
function pin(rows: Rows, id: string): boolean {
  const now = usePins.getState().pinned;
  if (!now.includes(id)) {
    if (now.length >= MAX_PINNED) return false;
    usePins.setState({ pinned: [...now, id] });
  }
  if (!rows.pins.includes(id)) rows.pins.push(id);
  return true;
}
function unpin(rows: Rows, id: string): void {
  usePins.getState().unpin(id);
  rows.pins = rows.pins.filter((p) => p !== id);
}

/** What tells that a record changed. A song in a list is there or not: its details fill in on each device by themselves. */
function print(k: string, value: unknown): string {
  const c = collectionOf(k);
  if (c === 'item') return '1';
  return hash(c === 'list' ? { ...(value as ListValue), title: '' } : value);
}

type TrackAt = TrackRow & { id: number };
type EntryAt = PlaylistEntryRow & { entryId: number };
interface Rows {
  tracks: Map<number, TrackAt>;
  playlists: Map<string, PlaylistRow>;
  entries: Map<string, EntryAt[]>;
  listening: Map<string, StoredBucket>;
  artists: FollowedArtist[];
  /** Pinned lists, by their id here. */
  pins: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function readList(v: unknown): ListValue | null {
  if (!isObject(v) || typeof v.title !== 'string') return null;
  const sourceId = str(v.sourceId);
  return { title: v.title, createdAt: num(v.createdAt) ?? 0, sourceId, kind: v.kind === 'ALBUM' || v.kind === 'PLAYLIST' ? v.kind : kindOf(sourceId) };
}

const readOrder = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : undefined);

/** [row] with a detail as the other device has it; null for how a new list has it. */
function withDetail(row: PlaylistRow, field: Field, value: unknown): PlaylistRow {
  const next = { ...row };
  if (field === 'title') next.title = str(value) ?? row.title;
  // A cover made here is a picture of this computer: only another picture takes its place.
  else if (field === 'cover') next.coverUrl = webArt(str(value)) ?? (row.coverUrl && !webArt(row.coverUrl) ? row.coverUrl : null);
  else if (field === 'note') {
    if (str(value)) next.note = str(value)!;
    else delete next.note;
  }
  return next;
}

function readItem(v: unknown): ItemValue | null {
  if (!isObject(v) || !isObject(v.song) || typeof v.song.title !== 'string' || typeof v.song.artist !== 'string') return null;
  const s = v.song;
  return {
    song: {
      videoId: str(s.videoId),
      spotifyId: str(s.spotifyId),
      isrc: str(s.isrc),
      title: s.title as string,
      artist: s.artist as string,
      artistId: str(s.artistId),
      album: str(s.album),
      albumId: str(s.albumId),
      thumbnailUrl: webArt(str(s.thumbnailUrl)),
      durationMs: num(s.durationMs),
      isVideo: s.isVideo === true,
    },
    addedAt: num(v.addedAt) ?? 0,
  };
}

function readArtist(id: string, v: unknown): FollowedArtist | null {
  if (!isObject(v) || typeof v.name !== 'string') return null;
  return { id, name: v.name, thumb: str(v.thumb), originService: str(v.originService), originId: str(v.originId), addedAt: num(v.addedAt) ?? 0 };
}

const isShare = (v: unknown): v is StoredBucket =>
  isObject(v) && typeof v.month === 'string' && [v.tracks, v.artists, v.albums, v.hours].every(Array.isArray) && isObject(v.days);

const hasIt = (s: Shadow, device: string): boolean => (s.at ? s.at.includes(device) : !s.untold);
const isFreshFor = (s: Shadow, device: string): boolean => (s.fresh === true ? !s.at?.includes(device) : !!s.fresh?.includes(device));
/** Something of a list that would go with it unseen by those who removed it; the order alone is not worth a list that was removed. */
const wouldBeLost = (s: Shadow, by: readonly string[]): boolean =>
  !s.gone && (by.every((d) => isFreshFor(s, d)) || !by.some((d) => hasIt(s, d))) && !(collectionOf(s.k) === 'detail' && partOf(idOf(s.k)) === 'order');

const DB = 'auden-sync';
const openShadow = (): Promise<IDBPDatabase> => openDB(DB, 1, { upgrade: (db) => void db.createObjectStore('rec', { keyPath: 'k' }) });

export class LibrarySync {
  private shadow: Map<string, Shadow> | null = null;
  /** The records as they were at the last look. */
  private values = new Map<string, unknown>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly me: string,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Looks at the library and returns what had changed here since the last look.
   * [plays] looks at the listening too, which changes with every song. A first look finds everything new: as old as
   * [firstAt] says, so what the phone has already wins.
   */
  exchange({ plays = false, firstAt = 1 }: { plays?: boolean; firstAt?: number } = {}): Promise<Recs> {
    return this.alone(async () => (await this.look({}, '', plays, firstAt)).changed);
  }

  /**
   * Takes in what is newer in what [from] sent. What was [taken] is for the other devices to be told; [changed] is what
   * had changed here since the last look, and what is kept though it was removed there: for all of them.
   */
  take(from: string, incoming: Recs, { plays = !!incoming.play, firstAt = 1 }: { plays?: boolean; firstAt?: number } = {}): Promise<{ changed: Recs; taken: Recs }> {
    return this.alone(() => this.look(incoming, from, plays, firstAt));
  }

  /** [devices] are new here: nothing of this library was theirs, so none of it can they have removed. */
  joined(devices: readonly string[]): Promise<void> {
    return this.alone(async () => {
      const dirty = new Set<string>();
      for (const s of this.shadow!.values()) {
        if (s.gone || collectionOf(s.k) === 'play') continue;
        if (s.at) s.at = s.at.filter((d) => !devices.includes(d));
        if (s.fresh !== true) s.fresh = [...new Set([...(s.fresh ?? []), ...devices])];
        dirty.add(s.k);
      }
      await this.save(dirty);
    });
  }

  /** A sum of each collection: two devices with the same ones have nothing to tell each other. */
  digest(): Promise<Record<Collection, string>> {
    return this.alone(async () => {
      const out = {} as Record<Collection, string>;
      for (const c of COLLECTIONS) {
        const lines = this.index(c).map((r) => r.join('|')).sort();
        const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(lines.join('\u0000'))));
        out[c] = [...sum].map((b) => b.toString(16).padStart(2, '0')).join('');
      }
      return out;
    });
  }

  indexOf(c: Collection): Promise<Index> {
    return this.alone(async () => this.index(c));
  }

  /** What is newer here than in the other device's [index], or not in it. */
  newerThan(c: Collection, index: Index): Promise<Rec[]> {
    return this.alone(async () => {
      const theirs = new Map(index.map(([id, t, d]) => [id, { t, d }]));
      return this.index(c).flatMap(([id, t, d]) => (newer({ t, d }, theirs.get(id)) ? this.record(keyOf(c, id)) : []));
    });
  }

  /** [device] has these versions, or with no [index] all there are here. */
  told(device: string, c: Collection, index?: Index): Promise<void> {
    return this.alone(async () => {
      const dirty = new Set<string>();
      for (const [id, t, d] of index ?? this.index(c)) {
        const s = this.shadow!.get(keyOf(c, id));
        if (!s || s.t !== t || s.d !== d || (hasIt(s, device) && !isFreshFor(s, device))) continue;
        if (!hasIt(s, device) || s.fresh === true) s.at = [...(s.at ?? []), device];
        delete s.untold;
        if (Array.isArray(s.fresh)) s.fresh = s.fresh.filter((x) => x !== device);
        if (!s.fresh || (Array.isArray(s.fresh) && !s.fresh.length)) delete s.fresh;
        dirty.add(s.k);
      }
      await this.save(dirty);
    });
  }

  /** Of the records that came, those to say this device has: not what is of a list removed here, which it did not take. */
  has(c: Collection, recs: Rec[]): Promise<Index> {
    return this.alone(async () => recs.filter(([id]) => !isPart(c) || !this.shadow!.get(keyOf('list', listOf(id)))?.gone).map(([id, t, d]) => [id, t, d]));
  }

  /** Whether the other device's [index] has something newer than here, or not here. */
  lacks(c: Collection, index: Index): Promise<boolean> {
    return this.alone(async () => index.some(([id, t, d]) => !(c === 'play' && id.startsWith(`${this.me}|`)) && newer({ t, d }, this.shadow!.get(keyOf(c, id)))));
  }

  /**
   * Forgets what is known of the other devices, so nothing that is missing here is taken for removed; their listening
   * stays known, or it would be counted again. With [now], the library is this device's word on everything (a restore).
   */
  forget({ asOfNow = false, heard }: { asOfNow?: boolean; heard?: { device: string; months: StoredBucket[] } } = {}): Promise<void> {
    return this.alone(async () => {
      const shadow = await this.load();
      const kept = [...shadow.values()].filter((s) => collectionOf(s.k) === 'play' && s.v !== undefined);
      for (const m of heard?.months ?? []) kept.push({ k: keyOf('play', `${heard!.device}|${m.month}`), t: 0, d: heard!.device, l: null, v: m });
      this.shadow = new Map(kept.map((s) => [s.k, s]));
      const db = await openShadow();
      const tx = db.transaction('rec', 'readwrite');
      void tx.store.clear();
      for (const s of this.shadow.values()) void tx.store.put(s);
      await tx.done;
      db.close();
      if (asOfNow) await this.look({}, '', true, this.now());
    });
  }

  private alone<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(() => this.load()).then(job);
    this.queue = run.catch(() => {
      // Nothing was written: what is known goes back to what was saved.
      this.shadow = null;
    });
    return run;
  }

  private async load(): Promise<Map<string, Shadow>> {
    if (!this.shadow) {
      const db = await openShadow();
      this.shadow = new Map(((await db.getAll('rec')) as Shadow[]).map((s) => [s.k, s]));
      db.close();
    }
    return this.shadow;
  }

  private index(c: Collection): Index {
    const out: Index = [];
    for (const s of this.shadow!.values()) if (collectionOf(s.k) === c) out.push([idOf(s.k), s.t, s.d]);
    return out;
  }

  private record(k: string): Rec[] {
    const s = this.shadow!.get(k);
    // It went with its list.
    if (!s) return [];
    const value = s.gone ? null : collectionOf(k) === 'play' && s.d !== this.me ? s.v : this.values.get(k);
    // Something this library could not hold: it has nothing to say of it.
    return value === undefined ? [] : [[idOf(k), s.t, s.d, value]];
  }

  private async look(incoming: Recs, from: string, plays: boolean, firstAt: number): Promise<{ changed: Recs; taken: Recs }> {
    const shadow = this.shadow!;
    const db = await openAudenDb();
    const tx = db.transaction(['track', 'playlist', 'playlist_entry', 'listening'], 'readwrite');
    const [tracks, playlists, entries, listening] = await Promise.all([
      tx.objectStore('track').getAll(),
      tx.objectStore('playlist').getAll(),
      tx.objectStore('playlist_entry').getAll(),
      tx.objectStore('listening').getAll(),
    ]);
    const rows: Rows = {
      tracks: new Map(tracks.map((t) => [t.id!, t as TrackAt])),
      playlists: new Map(playlists.map((p) => [p.id, p])),
      entries: new Map(),
      listening: new Map(listening.map((b) => [b.month, b])),
      artists: followedArtists(),
      pins: [...usePins.getState().pinned],
    };
    for (const e of entries as EntryAt[]) {
      const list = rows.entries.get(e.playlistId);
      if (list) list.push(e);
      else rows.entries.set(e.playlistId, [e]);
    }
    for (const list of rows.entries.values()) list.sort((a, b) => a.position - b.position || a.entryId - b.entryId);

    const dirty = new Set<string>();
    // One there was no place for, pinned here since: a pin like any other.
    for (const id of rows.pins) {
      const s = shadow.get(keyOf('detail', `${wireId(id)}\npinned`));
      if (!s?.full) continue;
      delete s.full;
      dirty.add(s.k);
    }
    const before = this.project(rows, plays);
    const changed = this.compare(before, firstAt, dirty);

    const taken: [string, Rec][] = [];
    const listThere = new Map<string, boolean>();
    for (const c of COLLECTIONS) {
      for (const rec of incoming[c] ?? []) {
        const [id, t, d, value] = rec;
        // Of a list removed here: the other device keeps it, whole, when it hears that and this was not known here.
        if (isPart(c) && !(listThere.get(listOf(id)) ?? !shadow.get(keyOf('list', listOf(id)))?.gone)) continue;
        const k = keyOf(c, id);
        const mine = c === 'play' && id.startsWith(`${this.me}|`);
        const here = shadow.get(k);
        if (mine || !newer({ t, d }, here)) continue;
        const parts = c === 'list' && value === null && here && !here.gone ? this.partsOf(id) : [];
        const by = [from, d];
        if (value === null && here && (by.every((x) => isFreshFor(here, x)) || (c === 'list' && [here, ...parts].some((s) => wouldBeLost(s, by))))) {
          shadow.set(k, { k, t: t + 1, d: this.me, l: here.l, at: [] });
          dirty.add(k);
          changed.push(k, ...parts.map((s) => s.k));
          continue;
        }
        if (c === 'list') listThere.set(id, value !== null);
        taken.push([k, rec]);
      }
    }
    const touched = new Set<'track' | 'playlist' | 'playlist_entry' | 'listening'>();
    if (taken.length) {
      const lists = new Set<string>();
      for (const [k, [id, t, d, value]] of taken) {
        const c = collectionOf(k);
        const next: Shadow = { k, t, d, l: null, at: [...new Set([from, d])], ...(value === null && { gone: true as const }) };
        if (c === 'list') {
          lists.add(id);
          if (value === null) {
            touched.add('playlist').add('playlist_entry');
            for (const s of this.partsOf(id)) {
              shadow.delete(s.k);
              dirty.add(s.k);
            }
            for (const e of rows.entries.get(homeId(id)) ?? []) void tx.objectStore('playlist_entry').delete(e.entryId);
            rows.entries.delete(homeId(id));
            rows.playlists.delete(homeId(id));
            void tx.objectStore('playlist').delete(homeId(id));
            unpin(rows, homeId(id));
          } else {
            const v = readList(value);
            if (v) {
              const old = rows.playlists.get(homeId(id));
              const { title, ...rest } = v;
              const row: PlaylistRow = { title, coverUrl: null, pinned: false, ...old, ...rest, id: homeId(id), updatedAt: t };
              rows.playlists.set(row.id, row);
              void tx.objectStore('playlist').put(row);
              touched.add('playlist');
            }
          }
        } else if (c === 'detail') {
          const field = FIELDS.find((f) => f === partOf(id));
          const row = rows.playlists.get(homeId(listOf(id)));
          if (field === 'order') {
            // Its songs may come later: the order they go in has to outlive this message.
            next.v = readOrder(value);
            lists.add(listOf(id));
            touched.add('playlist_entry');
          } else if (field === 'pinned') {
            if (value !== true) unpin(rows, homeId(listOf(id)));
            else if (row && !pin(rows, row.id)) next.full = true;
          } else if (field && row && !(field === 'title' && listOf(id) === LIKED)) {
            const changedRow = { ...withDetail(row, field, value), updatedAt: Math.max(row.updatedAt, t) };
            rows.playlists.set(row.id, changedRow);
            void tx.objectStore('playlist').put(changedRow);
            touched.add('playlist');
          }
        } else if (c === 'item') {
          const list = rows.entries.get(homeId(listOf(id))) ?? [];
          const at = list.findIndex((e) => songKey(rows.tracks.get(e.trackId) ?? { videoId: null, spotifyId: null }) === partOf(id));
          const v = value === null ? null : readItem(value);
          if (value === null && at >= 0) {
            void tx.objectStore('playlist_entry').delete(list[at]!.entryId);
            list.splice(at, 1);
            lists.add(listOf(id));
          } else if (v && songKey(v.song) === partOf(id) && rows.playlists.has(homeId(listOf(id)))) {
            let track = this.trackOf(rows, partOf(id));
            if (!track) {
              const { id: _none, ...row } = newTrack({ ...v.song, addedAt: v.addedAt || t });
              void _none;
              track = { ...row, id: await tx.objectStore('track').add(row as TrackRow) };
              rows.tracks.set(track.id, track);
              this.byKey?.set(partOf(id), track);
              touched.add('track');
            }
            if (at < 0) {
              const entry = { playlistId: homeId(listOf(id)), trackId: track.id, position: list.length, ...(v.addedAt && { addedAt: v.addedAt }) };
              const entryId = (await tx.objectStore('playlist_entry').add(entry)) as number;
              list.push({ ...entry, entryId });
              rows.entries.set(entry.playlistId, list);
              lists.add(listOf(id));
            }
          }
          touched.add('playlist_entry');
        } else if (c === 'artist') {
          const artist = value === null ? null : readArtist(id, value);
          rows.artists = [...rows.artists.filter((a) => a.id !== id), ...(artist ? [artist] : [])];
        } else if (value !== null && isShare(value)) {
          const had = shadow.get(k)?.v as StoredBucket | undefined;
          const month = rows.listening.get(value.month);
          const sum = withShare(had && month ? withoutShare(month, had) : month, value);
          rows.listening.set(value.month, sum);
          void tx.objectStore('listening').put(sum);
          touched.add('listening');
          next.v = value;
        }
        shadow.set(k, next);
        dirty.add(k);
      }
      for (const id of lists) {
        const list = rows.entries.get(homeId(id));
        if (!list) continue;
        const order = (shadow.get(keyOf('detail', `${id}\norder`))?.v ?? before.get(keyOf('detail', `${id}\norder`)) ?? []) as string[];
        arrange(list, (e) => songKey(rows.tracks.get(e.trackId) ?? { videoId: null, spotifyId: null }), order, id === LIKED).forEach((e, position) => {
          if (e.position !== position) void tx.objectStore('playlist_entry').put(Object.assign(e, { position }));
        });
        list.sort((a, b) => a.position - b.position);
      }
      if (taken.some(([k]) => collectionOf(k) === 'artist')) setFollowedArtists(rows.artists);

      // What the library shows now is what was agreed on, not a change to tell: also where taking it in moved something else.
      const after = this.project(rows, plays);
      // A list just made has a name and an order until its own come: older than any, or they would pass for a change made here.
      for (const [k, value] of after) {
        if (collectionOf(k) !== 'detail' || shadow.has(k)) continue;
        shadow.set(k, { k, t: 0, d: '', l: print(k, value) });
        dirty.add(k);
      }
      for (const [k, s] of shadow) {
        const c = collectionOf(k);
        if (c === 'play' && (!plays || s.d !== this.me)) continue;
        const value = after.get(k);
        const l = value === undefined ? null : print(k, value);
        if (l !== s.l && !(s.gone && l === null)) {
          s.l = l;
          dirty.add(k);
        }
      }
    }
    await tx.done;
    await this.save(dirty);
    if (touched.size) notifyStores(...touched);

    const out: Recs = {};
    for (const k of new Set(changed)) {
      // What the other device changed later than this one is settled already.
      if (taken.some(([other]) => other === k)) continue;
      const rec = this.record(k);
      if (rec.length) (out[collectionOf(k)] ??= []).push(...rec);
    }
    const passed: Recs = {};
    for (const [k, rec] of taken) (passed[collectionOf(k)] ??= []).push(rec);
    return { changed: out, taken: passed };
  }

  /** Marks in the shadow what is not as it was, as of now; returns the keys. */
  private compare(values: Map<string, unknown>, firstAt: number, dirty: Set<string>): string[] {
    const shadow = this.shadow!;
    const first = ![...shadow.values()].some((s) => collectionOf(s.k) !== 'play');
    const now = this.now();
    const changed: string[] = [];
    const mark = (k: string, l: string | null) => {
      const old = shadow.get(k);
      shadow.set(k, { k, t: old ? Math.max(now, old.t + 1) : first ? firstAt : now, d: this.me, l, ...(l === null ? { gone: true as const } : { at: [] }), ...(!old && first && firstAt < now && { fresh: true as const }) });
      dirty.add(k);
      changed.push(k);
    };
    for (const [k, value] of values) {
      const l = print(k, value);
      if (shadow.get(k)?.l !== l) mark(k, l);
    }
    // A list goes with all that was in it: one record says it.
    for (const s of [...shadow.values()]) {
      if (collectionOf(s.k) !== 'list' || s.l === null || values.has(s.k)) continue;
      mark(s.k, null);
      for (const part of this.partsOf(idOf(s.k))) {
        shadow.delete(part.k);
        dirty.add(part.k);
      }
    }
    for (const s of [...shadow.values()]) {
      const c = collectionOf(s.k);
      if (s.l === null || values.has(s.k) || c === 'play') continue;
      mark(s.k, null);
    }
    return changed;
  }

  private partsOf(list: string): Shadow[] {
    return [...this.shadow!.values()].filter((s) => isPart(collectionOf(s.k)) && listOf(idOf(s.k)) === list);
  }

  private byKey: Map<string, TrackAt> | null = null;
  private trackOf(rows: Rows, key: string): TrackAt | undefined {
    if (!this.byKey) {
      this.byKey = new Map();
      for (const t of rows.tracks.values()) {
        for (const k of [t.videoId && `v:${t.videoId}`, !t.videoId && t.spotifyId && `s:${t.spotifyId}`]) if (k && !this.byKey.has(k)) this.byKey.set(k, t);
      }
    }
    return this.byKey.get(key);
  }

  /** The library as records. */
  private project(rows: Rows, plays: boolean): Map<string, unknown> {
    this.byKey = null;
    const out = new Map<string, unknown>();
    for (const p of rows.playlists.values()) {
      const id = wireId(p.id);
      const order: string[] = [];
      const seen = new Set<string>();
      for (const e of rows.entries.get(p.id) ?? []) {
        const t = rows.tracks.get(e.trackId);
        const key = t && songKey(t);
        if (!t || !key || seen.has(key)) continue;
        seen.add(key);
        order.push(key);
        out.set(keyOf('item', `${id}\n${key}`), {
          song: {
            videoId: t.videoId,
            spotifyId: t.spotifyId ?? null,
            isrc: t.isrc ?? null,
            title: t.title,
            artist: t.artist,
            artistId: t.artistId ?? null,
            album: t.album ?? null,
            albumId: t.albumId ?? null,
            thumbnailUrl: webArt(t.thumbnailUrl),
            durationMs: t.durationMs === null || t.durationMs === undefined ? null : Math.round(t.durationMs),
            isVideo: t.isVideo === true,
          },
          addedAt: Math.round(e.addedAt ?? 0),
        } satisfies ItemValue);
      }
      out.set(keyOf('list', id), { title: p.title, createdAt: Math.round(p.createdAt), sourceId: p.sourceId ?? null, kind: p.kind ?? kindOf(p.sourceId) } satisfies ListValue);
      const details: Record<Field, unknown> = { title: id === LIKED ? null : p.title, pinned: rows.pins.includes(p.id) || !!this.shadow!.get(keyOf('detail', `${id}\npinned`))?.full || null, cover: webArt(p.coverUrl), note: p.note || null, order };
      for (const f of FIELDS) if (details[f] !== null) out.set(keyOf('detail', `${id}\n${f}`), details[f]);
    }
    for (const a of rows.artists) out.set(keyOf('artist', a.id), { name: a.name, thumb: webArt(a.thumb), originService: a.originService ?? null, originId: a.originId ?? null, addedAt: a.addedAt });
    if (plays) {
      for (const month of rows.listening.values()) {
        let own = month;
        for (const s of this.shadow!.values()) if (s.v && s.d !== this.me && collectionOf(s.k) === 'play' && s.k.endsWith(`|${month.month}`)) own = withoutShare(own, s.v as StoredBucket);
        const share = portableShare(own);
        if (!isSilent(share)) out.set(keyOf('play', `${this.me}|${month.month}`), share);
      }
    } else {
      // Not looked at now: as they were.
      for (const [k, v] of this.values) if (collectionOf(k) === 'play') out.set(k, v);
    }
    this.values = out;
    return out;
  }

  private async save(keys: ReadonlySet<string>): Promise<void> {
    if (!keys.size) return;
    const db = await openShadow();
    const tx = db.transaction('rec', 'readwrite');
    for (const k of keys) {
      const s = this.shadow!.get(k);
      void (s ? tx.store.put(s) : tx.store.delete(k));
    }
    await tx.done;
    db.close();
  }
}

/**
 * [list] in [order]. Songs the order does not name (added on the other side at the same time) go by when they were
 * added, at the end, or first in Liked, which is newest first. A song only this computer has stays after the one it was after.
 */
export function arrange<T extends { addedAt?: number }>(list: readonly T[], keyOfEntry: (e: T) => string | null, order: readonly string[], newestFirst: boolean): T[] {
  const named = new Map<string, T>();
  const followers = new Map<T | null, T[]>();
  let last: T | null = null;
  for (const e of list) {
    const key = keyOfEntry(e);
    if (key && !named.has(key)) {
      named.set(key, e);
      last = e;
    } else followers.set(last, [...(followers.get(last) ?? []), e]);
  }
  const placed = order.flatMap((k) => (named.has(k) ? [named.get(k)!] : []));
  const inOrder = new Set(order);
  const sign = newestFirst ? -1 : 1;
  const loose = [...named].filter(([k]) => !inOrder.has(k)).sort(([a, x], [b, y]) => sign * ((x.addedAt ?? 0) - (y.addedAt ?? 0)) || (a < b ? -1 : 1)).map(([, e]) => e);
  const all = newestFirst ? [...loose, ...placed] : [...placed, ...loose];
  return [...(followers.get(null) ?? []), ...all.flatMap((e) => [e, ...(followers.get(e) ?? [])])];
}

/** Fired on `window` when a backup took the library's place. */
export const LIBRARY_RESTORED = 'auden:library-restored';

let engine: LibrarySync | null = null;
let offsetMs = 0;
/** The Connect server's clock against this one's: both devices date their changes by it. */
export const setServerOffset = (ms: number): void => void (offsetMs = ms);
export const serverNow = (): number => Date.now() + offsetMs;
export const librarySync = (): LibrarySync => (engine ??= new LibrarySync(deviceId(), serverNow));
