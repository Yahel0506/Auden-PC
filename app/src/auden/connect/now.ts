import type { Command, PlaybackState } from '@bitchord/shared/auden-connect';
import { MAX_QUEUE, MAX_TEXT } from '@bitchord/shared/auden-connect';
import { LOCAL_PREFIX } from '@/auden/backup/ids';
import { findList, type KnownList } from '@/auden/library/listName';
import type { QueueSource, QueueSourceType, QueueTier } from '@/playback/queue/timeline';

/*
 * What the playing device tells the others beside its `state` (docs/CONNECT_NOW.md, the phone's ConnectNow.kt; AUD-46, 47 and 48): the exact
 * clock, where the music comes from, AutoPlay, and which section each row belongs to. It travels in the room's `data`
 * frame, which the server passes on unread: a `state` can't carry it (the server rebuilds that one, and drops a position
 * close to the one it expects). A device that doesn't know these messages ignores them.
 */

export interface ConnectSource {
  title: string;
  type: string;
  id?: string;
  /** What a list of the library was saved from (`PL…`, `MPREb_…`, `spotify:playlist:…`): it names the list where its own id is not known. */
  src?: string;
}

/** AutoPlay on the playing device: the switch, the kinds of songs it offers (by id) and the chosen one. */
export interface ConnectAuto {
  on: boolean;
  chips: string[];
  chip: string | null;
  loading: boolean;
}

export interface ConnectNow {
  song: string;
  /** Where the song was, in ms, at the server time [atServerMs]. */
  positionMs: number;
  atServerMs: number;
  /** The sound is really going on: false while paused and while loading. */
  moving: boolean;
  lengthMs?: number;
  source?: ConnectSource;
  auto?: ConnectAuto;
  /** One letter for each row of the state's queue: context, user, autoplay. */
  tiers: string;
}

export type SideMessage =
  | { k: 'now'; now: ConnectNow }
  | { k: 'auto'; on: boolean }
  | { k: 'chip'; chip: string | null }
  | { k: 'load'; song: string; source: ConnectSource }
  | { k: 'now?' };

const MAX_CHIPS = 32;
const MAX_ID = 128;
const MAX_VIDEO_ID = 64;

/** Where the song is at the server time [serverNowMs]. */
export function headMs(now: ConnectNow, serverNowMs: number): number {
  const at = now.positionMs + (now.moving ? Math.max(0, serverNowMs - now.atServerMs) : 0);
  return now.lengthMs ? Math.min(at, now.lengthMs) : at;
}

/** Whether what was [told] still says all of [now], its clock within [driftMs]. */
export const saysNoMoreThan = (now: ConnectNow, told: ConnectNow, driftMs: number): boolean =>
  now.song === told.song &&
  now.moving === told.moving &&
  now.lengthMs === told.lengthMs &&
  now.tiers === told.tiers &&
  JSON.stringify([now.source, now.auto]) === JSON.stringify([told.source, told.auto]) &&
  Math.abs(now.positionMs - headMs(told, now.atServerMs)) <= driftMs;

// ---- As text and back ----

export function encodeSide(message: SideMessage): string {
  switch (message.k) {
    case 'now': {
      const n = message.now;
      return JSON.stringify({ k: 'now', v: 1, song: n.song, pos: Math.round(n.positionMs), at: Math.round(n.atServerMs), moving: n.moving, len: n.lengthMs, source: n.source, auto: n.auto, tiers: n.tiers });
    }
    case 'chip':
      return JSON.stringify({ k: 'auto', chip: message.chip });
    default:
      return JSON.stringify(message);
  }
}

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const number = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function parseSource(raw: unknown): ConnectSource | undefined {
  if (!isObject(raw) || typeof raw.title !== 'string') return undefined;
  const title = raw.title.trim().slice(0, MAX_TEXT);
  if (!title) return undefined;
  const id = text(raw.id, MAX_TEXT);
  const src = text(raw.src, MAX_TEXT);
  return { title, type: text(raw.type, MAX_ID) ?? 'other', ...(id && { id }), ...(src && { src }) };
}

function parseAuto(raw: unknown): ConnectAuto | undefined {
  if (!isObject(raw) || typeof raw.on !== 'boolean') return undefined;
  const chips = Array.isArray(raw.chips) ? raw.chips.flatMap((c) => text(c, MAX_ID) ?? []) : [];
  return { on: raw.on, chips: [...new Set(chips)].slice(0, MAX_CHIPS), chip: text(raw.chip, MAX_ID), loading: raw.loading === true };
}

/** A wrong or unknown field is as if it weren't there; an unknown message is null. */
export function parseSide(data: string): SideMessage | null {
  let o: unknown;
  try {
    o = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isObject(o)) return null;
  switch (o.k) {
    case 'now': {
      const song = text(o.song, MAX_VIDEO_ID);
      const pos = number(o.pos);
      const at = number(o.at);
      if (!song || pos === null || at === null || typeof o.moving !== 'boolean') return null;
      const len = number(o.len);
      const source = parseSource(o.source);
      const auto = parseAuto(o.auto);
      return {
        k: 'now',
        now: {
          song,
          positionMs: Math.max(0, pos),
          atServerMs: at,
          moving: o.moving,
          ...(len !== null && len > 0 && { lengthMs: len }),
          ...(source && { source }),
          ...(auto && { auto }),
          tiers: typeof o.tiers === 'string' ? o.tiers.slice(0, MAX_QUEUE) : '',
        },
      };
    }
    case 'auto':
      if (typeof o.on === 'boolean') return { k: 'auto', on: o.on };
      if (o.chip === null) return { k: 'chip', chip: null };
      return text(o.chip, MAX_ID) ? { k: 'chip', chip: o.chip as string } : null;
    case 'load': {
      const song = text(o.song, MAX_VIDEO_ID);
      const source = parseSource(o.source);
      return song && source ? { k: 'load', song, source } : null;
    }
    case 'now?':
      return { k: 'now?' };
    default:
      return null;
  }
}

// ---- To and from the player ----

const isLocalList = (id: string) => id.startsWith(LOCAL_PREFIX);
const SOURCE_TYPES: readonly QueueSourceType[] = ['album', 'playlist', 'artist', 'library', 'search', 'home', 'radio', 'queue', 'other'];
/**
 * Where another device says its music comes from, as this one knows it: the list of [lists] (this library's) it names,
 * with its own id and title. A library list that isn't here has no page to open, so only its title stays.
 */
export function toQueueSource(s: ConnectSource, lists: readonly KnownList[] = []): QueueSource {
  const mine = findList(lists, s);
  if (mine) return { title: mine.title, type: 'library', id: mine.id };
  const id = s.id?.startsWith('local:') ? null : s.id;
  return { title: s.title, type: SOURCE_TYPES.find((t) => t === s.type) ?? 'other', ...(id && { id }) };
}
/** What this device tells the others: a list of the library with what it was saved from; a group of its own files, by its title only. */
export function toConnectSource(s: QueueSource | null | undefined, lists: readonly KnownList[] = []): ConnectSource | undefined {
  const title = s?.title.trim().slice(0, MAX_TEXT);
  if (!s || !title) return undefined;
  const id = s.id && s.id.length <= MAX_TEXT && !(s.type === 'library' && !isLocalList(s.id)) ? s.id : null;
  const src = s.type === 'library' && id ? lists.find((l) => l.id === id)?.sourceId : null;
  return { title, type: s.type, ...(id && { id }), ...(src && src.length <= MAX_TEXT && { src }) };
}

const LETTER: Record<QueueTier, string> = { context: 'c', user: 'u', autoplay: 'a' };
export const lettersOf = (tiers: readonly QueueTier[]): string => tiers.map((t) => LETTER[t]).join('');
/** The sections of a queue [length] long, or null where the letters are another queue's. */
export const tiersOf = (letters: string, length: number): QueueTier[] | null =>
  letters.length === length ? [...letters].map((l) => (l === 'u' ? 'user' : l === 'a' ? 'autoplay' : 'context')) : null;

/**
 * [now] as a remote's own [command] leaves it, given the session before and after it: the clock starts again where the
 * command put the song, and the rows it added, moved or took out keep their sections.
 */
export function afterCommand(now: ConnectNow, command: Command, before: PlaybackState, after: PlaybackState, serverNowMs: number): ConnectNow {
  const song = after.queue[after.index]?.videoId;
  if (!song) return now;
  const clocked: ConnectNow = ['play', 'pause', 'toggle', 'next', 'previous', 'seek', 'jump', 'load'].includes(command.action)
    ? { ...now, song, positionMs: after.positionMs, atServerMs: serverNowMs, moving: after.isPlaying, lengthMs: song === now.song ? now.lengthMs : undefined }
    : now;
  if (now.tiers.length !== before.queue.length) return clocked;
  const rows = [...now.tiers];
  const at = command.value;
  const inside = (i: unknown): i is number => typeof i === 'number' && i >= 0 && i < rows.length;
  switch (command.action) {
    case 'playNext':
    case 'addToQueue':
      rows.splice(command.action === 'playNext' ? before.index + 1 : rows.length, 0, ...(command.tracks ?? []).map(() => 'u'));
      break;
    case 'remove':
      if (inside(at)) rows.splice(at, 1);
      break;
    case 'move':
      if (inside(at) && inside(command.to)) rows.splice(command.to, 0, rows.splice(at, 1)[0]!);
      break;
    case 'clearUpcoming':
      rows.length = Math.min(rows.length, before.index + 1);
      break;
    case 'load':
      rows.splice(0, rows.length, ...after.queue.map(() => 'c'));
      break;
  }
  const tiers = rows.slice(0, MAX_QUEUE).join('');
  return { ...clocked, tiers: tiers.length === after.queue.length ? tiers : '' };
}
