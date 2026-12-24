import type { Track } from '@/data/music/types';
import type { SaveOptions, SaveOutcome, SaveProgress } from '../playlists/cloudSaver';
import { isYouTubeBlocked } from '@/playback/youtube/blocked';
import { matchAll, SEARCH_TIMEOUT_MS, within } from '../playlists/matchAll';
import { fractionOf, unitId, type SourceId, type TargetId, type Unit } from './model';

/** Everything the engine reaches the outside through, so a test hands it fakes and nothing real is read or written. */
export interface SpotifyListItem {
  id: string;
  title?: string;
  artist?: string;
}

export interface EngineDeps {
  /** Saves a YouTube Music playlist or album as a copy on this computer (a write to Auden only). */
  saveYouTubeCopy(browseId: string, title: string, thumbnail: string | null, options?: SaveOptions): Promise<SaveOutcome>;
  /** Saves a Spotify playlist as a copy on this computer, every song looked up on YouTube Music. */
  saveSpotifyCopy(playlistId: string, title: string, cover: string | null, options?: SaveOptions): Promise<SaveOutcome>;
  /** The YouTube Music album a Spotify album is; null when none. Throws when the search itself failed. */
  findAlbum(title: string, artist: string): Promise<{ id: string; title: string; thumbnail: string | null } | null>;
  /** Follows artists in Auden, on this computer. Returns how many are followed now of those given. */
  followArtists(artists: readonly Unit[], source: SourceId, options: SaveOptions): Promise<number>;
  /** The YouTube Music account's liked songs, newest first. */
  readYouTubeLikes(): Promise<Track[]>;
  /** Adds songs to "Liked songs" on this computer (a write to Auden only). Returns that list's id. */
  likeOnDevice(tracks: Track[]): Promise<string>;
  /** A Spotify playlist's songs, and whether the read reached the end. */
  readSpotify(playlistId: string, options?: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void }): Promise<{ items: SpotifyListItem[]; complete: boolean }>;
  /** The YouTube Music song for a Spotify song; null when none. Throws when the search itself failed. */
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
  /** Songs that could not be looked up at all: another try may find them. */
  unsearched?: number;
  /** What this result stands for when it is several units at once (the artists go as one). */
  covers?: string[];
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
  /** The songs (or artists) of the unit in hand: read, or looked up, so far. `total` 0 is not known yet. */
  items?: SaveProgress;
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

type Tell = (items: SaveProgress) => void;

/** How far along a unit is: reading is quick and looking its songs up is the work, so that is most of the bar. */
export function shareOf({ stage, done, total }: SaveProgress): number {
  const share = total > 0 ? Math.min(1, done / total) : done / (done + 100);
  return stage === 'reading' ? share * 0.1 : 0.1 + share * 0.88;
}

/** A Spotify list read and every song looked up on YouTube Music. */
async function readAndMatch(ref: string, deps: EngineDeps, signal: AbortSignal | undefined, tell: Tell) {
  const { items, complete } = await deps.readSpotify(ref, { signal, onProgress: (done, total) => tell({ stage: 'reading', done, total }) });
  return {
    items,
    complete,
    match: async () => {
      const { found, failed: lost } = await matchAll(items, (item, i) => deps.match(item, i), { signal, onProgress: (done, total) => tell({ stage: 'matching', done, total }) });
      return { tracks: found.filter((t): t is Track => t !== null), missing: items.filter((_, i) => found[i] === null && !lost.has(i)).map(label), unsearched: lost.size };
    },
  };
}

/** An account's likes become Auden's own likes, never a playlist of their own. */
async function likesToDevice(unit: Unit, source: SourceId, deps: EngineDeps, o: RunOptions, tell: Tell): Promise<UnitResult> {
  let tracks: Track[];
  let missing: string[] = [];
  let unsearched = 0;
  if (source === 'spotify') {
    // Nothing is ever taken off here, so a read that stopped short still brings what it has.
    ({ tracks, missing, unsearched } = await (await readAndMatch(unit.ref, deps, o.signal, tell)).match());
  } else tracks = await deps.readYouTubeLikes();
  if (!tracks.length) return { ...failed(unit, 'no songs'), missing };
  if (o.signal?.aborted) throw new Cancelled();
  const playlistId = await deps.likeOnDevice(tracks);
  return { unit, status: 'done', matched: tracks.length, missing, unsearched, playlistId };
}

async function toDevice(unit: Unit, source: SourceId, deps: EngineDeps, o: RunOptions, tell: Tell): Promise<UnitResult> {
  if (source === 'files') {
    const file = o.files?.get(unit.id);
    if (!file) return failed(unit, 'file missing');
    const made = await deps.importFile(file);
    return made.playlistId ? { unit, status: 'done', matched: 0, missing: [], playlistId: made.playlistId } : failed(unit, 'nothing made');
  }
  if (unit.kind === 'likes') return likesToDevice(unit, source, deps, o, tell);
  const options: SaveOptions = { signal: o.signal, onProgress: tell, quiet: true };
  let outcome: SaveOutcome;
  if (source === 'spotify' && unit.kind === 'album') {
    // Spotify lists no album's songs: the album is copied as the YouTube Music one it is.
    const album = await within(deps.findAlbum(unit.title, unit.subtitle ?? ''), SEARCH_TIMEOUT_MS, o.signal);
    if (!album) return failed(unit, 'not_found');
    outcome = await deps.saveYouTubeCopy(album.id, album.title, album.thumbnail ?? unit.thumbnail ?? null, options);
  } else if (source === 'spotify') outcome = await deps.saveSpotifyCopy(unit.ref, unit.title, unit.thumbnail ?? null, options);
  else outcome = await deps.saveYouTubeCopy(unit.ref, unit.title, unit.thumbnail ?? null, options);
  if ('failed' in outcome) return failed(unit, outcome.failed);
  return { unit, status: 'done', matched: outcome.matched ?? outcome.added, missing: outcome.missing ?? [], unsearched: outcome.unsearched ?? 0, playlistId: outcome.playlistId };
}

/** Spotify to the account: every song read whole (a short read writes nothing), matched, and only then written. */
async function toAccount(unit: Unit, deps: EngineDeps, o: RunOptions, tell: Tell): Promise<UnitResult> {
  const list = await readAndMatch(unit.ref, deps, o.signal, tell);
  if (!list.complete) return failed(unit, 'incomplete read');
  const { tracks, missing, unsearched } = await list.match();
  if (!tracks.length) return { unit, status: 'failed', matched: 0, missing, error: 'no song matched' };
  if (o.signal?.aborted) throw new Cancelled();
  const ids = [...new Set(tracks.map((t) => t.videoId))];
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
    return liked ? { unit, status: 'done', matched: liked, missing, unsearched } : failed(unit, 'no like went through');
  }
  await deps.createAccountPlaylist(unit.title, ids, o.note);
  return { unit, status: 'done', matched: ids.length, missing, unsearched };
}

/**
 * Brings the units over, one at a time. A unit that fails is reported and the rest go on; a stop (the signal) throws
 * [Cancelled] with what was finished already given to [RunOptions.onUnit]. Returns one result per unit tried.
 */
export async function runTransfer(deps: EngineDeps, o: RunOptions): Promise<UnitResult[]> {
  const todo = o.units.filter((u) => !o.skip?.has(u.id));
  const artists = todo.filter((u) => u.kind === 'artist');
  // The artists ticked go together, as one thing, after the music: following is a line each, not a copy each.
  const steps = todo.filter((u) => u.kind !== 'artist');
  if (artists.length) steps.push({ id: unitId('artist', 'all'), kind: 'artist', title: '', ref: 'all' });
  const results: UnitResult[] = [];
  for (const [index, unit] of steps.entries()) {
    if (o.signal?.aborted) throw new Cancelled();
    const tell = (share: number, items?: SaveProgress) => o.onProgress?.({ unit, index, units: steps.length, fraction: fractionOf(index, steps.length, share), items });
    const tellItems: Tell = (items) => {
      if (!o.signal?.aborted) tell(shareOf(items), items);
    };
    tell(0);
    const work = async (): Promise<UnitResult> => {
      if (o.target === 'ytmusic') return toAccount(unit, deps, o, tellItems);
      if (unit.kind !== 'artist') return toDevice(unit, o.source, deps, o, tellItems);
      const matched = await deps.followArtists(artists, o.source, { signal: o.signal, onProgress: tellItems });
      return { unit, status: 'done', matched, missing: [], covers: artists.map((a) => a.id) };
    };
    let result: UnitResult;
    try {
      result = await untilAborted(work(), o.signal);
    } catch (error) {
      if (error instanceof Cancelled || o.signal?.aborted) throw new Cancelled();
      result = failed(unit, error instanceof Error ? error.message : 'failed');
    }
    // Every search is refused for a while: what is left is kept for another try, not failed one by one.
    const blocked = result.status === 'failed' && isYouTubeBlocked();
    if (blocked) result = { ...result, error: 'blocked' };
    results.push(result);
    if (result.status === 'done') o.onUnit?.(result);
    if (blocked) break;
    tell(1);
  }
  return results;
}
