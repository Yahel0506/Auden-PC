import { bucket } from '@/auden/backup/export';
import type { DayStats, NameEntry, StoredBucket, TrackEntry } from '@/auden/db/schema';
import { mergeBucket, type Bucket } from '@/auden/stats/bucket';

/**
 * A month as this device keeps it is one sum of what was heard here and on the linked devices. These take a device's
 * share in or out of it, so each tells the others only its own (docs/CONNECT_LINK.md).
 */

const scaledDays = (days: Record<string, DayStats> | null, sign: number): Record<string, DayStats> =>
  Object.fromEntries(Object.entries(days ?? {}).map(([k, v]) => [k, { ms: v.ms * sign, plays: v.plays * sign }]));

function scaled(b: StoredBucket, sign: 1 | -1): Bucket {
  const entry = <T extends TrackEntry | NameEntry>(e: T): T => ({ ...e, ms: e.ms * sign, plays: e.plays * sign, days: scaledDays(e.days, sign) });
  const map = <T extends TrackEntry | NameEntry>(list: T[]) => new Map(list.map((e, i) => [String(i), entry(e)]));
  return {
    month: b.month,
    tracks: map(b.tracks),
    artists: map(b.artists),
    albums: map(b.albums),
    hours: Array.from({ length: 24 }, (_, i) => (b.hours[i] ?? 0) * sign),
    days: Object.fromEntries(Object.entries(b.days).map(([k, v]) => [k, v * sign])),
    trackDays: scaledDays(b.trackDays, sign),
    artistDays: scaledDays(b.artistDays, sign),
    albumDays: scaledDays(b.albumDays, sign),
  };
}

export const withShare = (month: StoredBucket | undefined, share: StoredBucket): StoredBucket => mergeBucket(month, scaled(share, 1));

/** Less than this of a song is what rounding leaves of a share that was taken out. */
const heard = (s: { ms: number; plays: number }): boolean => s.ms >= 1 || s.plays > 0;
const heardDays = (days: Record<string, DayStats> | null): Record<string, DayStats> =>
  Object.fromEntries(Object.entries(days ?? {}).filter(([, v]) => heard(v)).map(([k, v]) => [k, { ms: Math.max(0, v.ms), plays: Math.max(0, v.plays) }]).sort(([a], [b]) => (a! < b! ? -1 : 1)));

export function withoutShare(month: StoredBucket, share: StoredBucket): StoredBucket {
  const rest = mergeBucket(month, scaled(share, -1));
  const entries = <T extends TrackEntry | NameEntry>(list: T[]) => list.filter(heard).map((e) => ({ ...e, ms: Math.max(0, e.ms), plays: Math.max(0, e.plays), days: heardDays(e.days) }));
  return {
    ...rest,
    tracks: entries(rest.tracks),
    artists: entries(rest.artists),
    albums: entries(rest.albums),
    hours: rest.hours.map((ms) => Math.max(0, ms)),
    days: Object.fromEntries(Object.entries(rest.days).filter(([, ms]) => ms >= 1)),
    trackDays: heardDays(rest.trackDays),
    artistDays: heardDays(rest.artistDays),
    albumDays: heardDays(rest.albumDays),
  };
}

/** A picture both devices can show: not a file, nor one kept in this app. */
export const webArt = (art: string | null | undefined): string | null => (art && /^https?:/.test(art) ? art : null);

/** A share as it is sent: nothing of this computer's files, whole numbers, always in the same order. */
export function portableShare(b: StoredBucket): StoredBucket {
  const by = <T>(list: T[], key: (e: T) => string) => [...list].sort((x, y) => (key(x) < key(y) ? -1 : 1));
  const name = (e: NameEntry) => `${e.name}\n${e.sub ?? ''}\n${e.id ?? ''}`;
  const out = bucket(b);
  const shown = <T extends { art?: string | null }>(list: T[]) => list.map((e) => ({ ...e, art: webArt(e.art) }));
  return { ...out, tracks: by(shown(out.tracks), (t) => t.id), artists: by(shown(out.artists), name), albums: by(shown(out.albums), name) };
}

export const isSilent = (b: StoredBucket): boolean => !b.tracks.length && !b.artists.length && !b.hours.some((ms) => ms >= 1);
