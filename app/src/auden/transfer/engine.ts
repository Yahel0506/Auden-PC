import type { Track } from '@/data/music/types';
import type { SaveOutcome } from '../playlists/cloudSaver';
import { fractionOf, type SourceId, type TargetId, type Unit } from './model';

/** Everything the engine reaches the outside through, so a test hands it fakes and nothing real is read or written. */
export interface SpotifyListItem {
  id: string;
  title?: string;
  artist?: string;
}

export interface EngineDeps {
  /** Saves a YouTube Music playlist or album as a copy on this computer (a write to Auden only). */
  saveYouTubeCopy(browseId: string, title: string, thumbnail: string | null): Promise<SaveOutcome>;
  /** Saves a Spotify playlist as a copy on this computer, every song looked up on YouTube Music. */
  saveSpotifyCopy(playlistId: string, title: string, cover: string | null): Promise<SaveOutcome>;
  /** The YouTube Music account's liked songs, newest first. */
  readYouTubeLikes(): Promise<Track[]>;
  /** Adds songs to "Liked songs" on this computer (a write to Auden only). Returns that list's id. */
  likeOnDevice(tracks: Track[]): Promise<string>;
  /** A Spotify playlist's songs, and whether the read reached the end. */
  readSpotify(playlistId: string): Promise<{ items: SpotifyListItem[]; complete: boolean }>;
  /** The YouTube Music song for a Spotify song; null when none. */
  match(item: SpotifyListItem, index: number): Promise<Track | null>;
  /** WRITES to the account: a new private playlist. Returns its id. */
  createAccountPlaylist(title: string, videoIds: string[], note: string): Promise<string>;
  /** WRITES to the account: likes a song. */
  likeInAccount(videoId: string): Promise<void>;
  /** Reads a playlist file into a playlist on this computer; null when nothing was made. */
  importFile(file: File): Promise<{ playlistId: string | null }>;
}

export type UnitStatus = 'done' | 'failed';

export interface UnitResult {
  unit: Unit;
  status: UnitStatus;
  /** Songs that found a YouTube Music version (Spotify sources). */
  matched: number;
  /** Songs that did not, by name: what the review lists. */
  missing: string[];
  /** The playlist made on this computer, when the review can open it. */
  playlistId?: string;
  /** Why it failed. */
  error?: string;
}

export interface Progress {
  unit: Unit;
  index: number;
  units: number;
  fraction: number;
}

export interface RunOptions {
  source: SourceId;
  target: TargetId;
  units: readonly Unit[];
  /** Units an earlier run finished: skipped, never written twice. */
  skip?: ReadonlySet<string>;
  files?: ReadonlyMap<string, File>;
  signal?: AbortSignal;
  note: string;
  onProgress?: (progress: Progress) => void;
  /** Called after each unit that finished, so a stop can be resumed. */
  onUnit?: (result: UnitResult) => void;
}

export class Cancelled extends Error {
  constructor() {
    super('cancelled');
  }
}

const label = (item: SpotifyListItem): string => [item.title, item.artist].filter((s): s is string => !!s && s.trim() !== '').join(' · ') || item.id;

async function mapLimit<T, R>(items: readonly T[], limit: number, signal: AbortSignal | undefined, fn: (item: T, i: number) => Promise<R>, onEach?: () => void): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        if (signal?.aborted) throw new Cancelled();
        const i = next++;
        out[i] = await fn(items[i]!, i);
        onEach?.();
      }
    }),
  );
  return out;
}

/** Settles with [work], or throws [Cancelled] the moment [signal] aborts (what the work does after that is left to finish unobserved). */
function untilAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  work.catch(() => undefined);
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(new Cancelled());
    const stop = () => reject(new Cancelled());
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

const failed = (unit: Unit, error: string): UnitResult => ({ unit, status: 'failed', matched: 0, missing: [], error });

/** An account's likes become Auden's own likes, never a playlist of their own. */
async function likesToDevice(unit: Unit, source: SourceId, deps: EngineDeps, o: RunOptions, within: (share: number) => void): Promise<UnitResult> {
  let tracks: Track[];
  let missing: string[] = [];
  if (source === 'spotify') {
    // Nothing is ever taken off here, so a read that stopped short still brings what it has.
    const { items } = await deps.readSpotify(unit.ref);
    let looked = 0;
    const matches = await mapLimit(items, 4, o.signal, (item, i) => deps.match(item, i).catch(() => null), () => within(++looked / Math.max(1, items.length)));
    tracks = matches.filter((m): m is Track => m !== null);
    missing = items.filter((_, i) => matches[i] === null).map(label);
  } else tracks = await deps.readYouTubeLikes();
  if (!tracks.length) return { ...failed(unit, 'no songs'), missing };
  if (o.signal?.aborted) throw new Cancelled();
  const playlistId = await deps.likeOnDevice(tracks);
  return { unit, status: 'done', matched: source === 'spotify' ? tracks.length : 0, missing, playlistId };
}

async function toDevice(unit: Unit, source: SourceId, deps: EngineDeps, o: RunOptions, within: (share: number) => void): Promise<UnitResult> {
  if (source === 'files') {
    const file = o.files?.get(unit.id);
    if (!file) return failed(unit, 'file missing');
    const made = await deps.importFile(file);
    return made.playlistId ? { unit, status: 'done', matched: 0, missing: [], playlistId: made.playlistId } : failed(unit, 'nothing made');
  }
  if (unit.kind === 'likes') return likesToDevice(unit, source, deps, o, within);
  const outcome = source === 'spotify' ? await deps.saveSpotifyCopy(unit.ref, unit.title, unit.thumbnail ?? null) : await deps.saveYouTubeCopy(unit.ref, unit.title, unit.thumbnail ?? null);
  if ('failed' in outcome) return failed(unit, outcome.failed);
  return { unit, status: 'done', matched: outcome.matched ?? 0, missing: outcome.missing ?? [], playlistId: outcome.playlistId };
}

/** Spotify to the account: every song read whole (a short read writes nothing), matched, and only then written. */
async function toAccount(unit: Unit, deps: EngineDeps, o: RunOptions, within: (share: number) => void): Promise<UnitResult> {
  const list = await deps.readSpotify(unit.ref);
  if (!list.complete) return failed(unit, 'incomplete read');
  let matchedSoFar = 0;
  const matches = await mapLimit(list.items, 4, o.signal, (item, i) => deps.match(item, i).catch(() => null), () => within(++matchedSoFar / Math.max(1, list.items.length)));
  const found = matches.map((track, i) => ({ track, item: list.items[i]! })).filter((m): m is { track: Track; item: SpotifyListItem } => m.track !== null);
  const missing = list.items.filter((_, i) => matches[i] === null).map(label);
  if (!found.length) return { unit, status: 'failed', matched: 0, missing, error: 'no song matched' };
  if (o.signal?.aborted) throw new Cancelled();
  const ids = [...new Set(found.map((m) => m.track.videoId))];
  if (unit.kind === 'likes') {
    let liked = 0;
    for (const id of ids) {
      if (o.signal?.aborted) throw new Cancelled();
      try {
        await deps.likeInAccount(id);
        liked++;
      } catch {
        /* one song that will not take the like does not stop the rest */
      }
    }
    return liked ? { unit, status: 'done', matched: liked, missing } : failed(unit, 'no like went through');
  }
  await deps.createAccountPlaylist(unit.title, ids, o.note);
  return { unit, status: 'done', matched: ids.length, missing };
}

/**
 * Brings the units over, one at a time. A unit that fails is reported and the rest go on; a stop (the signal) throws
 * [Cancelled] with what was finished already given to [RunOptions.onUnit]. Returns one result per unit tried.
 */
export async function runTransfer(deps: EngineDeps, o: RunOptions): Promise<UnitResult[]> {
  const todo = o.units.filter((u) => !o.skip?.has(u.id));
  const results: UnitResult[] = [];
  for (const [index, unit] of todo.entries()) {
    if (o.signal?.aborted) throw new Cancelled();
    const tell = (within: number) => o.onProgress?.({ unit, index, units: todo.length, fraction: fractionOf(index, todo.length, within) });
    tell(0);
    let result: UnitResult;
    try {
      result = await untilAborted(o.target === 'device' ? toDevice(unit, o.source, deps, o, tell) : toAccount(unit, deps, o, tell), o.signal);
    } catch (error) {
      if (error instanceof Cancelled || o.signal?.aborted) throw new Cancelled();
      result = failed(unit, error instanceof Error ? error.message : 'failed');
    }
    results.push(result);
    if (result.status === 'done') o.onUnit?.(result);
    tell(1);
  }
  return results;
}
