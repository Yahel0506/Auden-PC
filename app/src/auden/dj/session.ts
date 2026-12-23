import { t as translateUi } from '@/auden/backup/ui/i18n';
import { create } from 'zustand';
import { fetchRadio, searchSongs } from '@/data/music/api';
import type { Track } from '@/data/music/types';
import { registerClip, releaseClip } from '@/playback/clips';
import { clipTrackId } from '@/playback/source';
import { djPlayer } from '@/state/player';
import { useParty } from '@/party/listenTogether';
import { DjLedger, INITIAL_SPOKEN_IN_A_ROW, type DjEntry, nextSpokenInARow, planNextDue, shouldSpeak, unqueuedClips } from './djQueue';
import { type DjBlock, type DjRequest, type DjTrack, djTrack, leadArtist, understood } from './model';
import { interpret } from './interpreter';
import { namesGenre } from './parser';
import { phrasesFor } from './phrases';
import { type Pool, djHistory } from './pool';
import { DjPlanner, MIN_BLOCK } from './planner';
import { useDjSets } from './savedSets';
import { useDjSettings } from './settings';
import { merge as mergeTaste, profile as tasteProfile, queries as tasteQueries, type Hit, type Query } from './taste';
import { readable } from './names';
import { offlineClip } from './offlineVoice';
import { silentClip, type Clip, speak } from './voice';
import { DjWriter } from './writer';

/**
 * The DJ session (Android DjSession.kt, on the web player's queue): plans a set at a time from the listener's music,
 * says a line before it (spoken through the voice proxy when it is there, always shown as words), queues the clip and
 * the songs as ordinary entries, and plans the next set when the last one starts. A clip is a hard cut: the player
 * never mixes a voice into the music. Last.fm genres and YouTube Music radio discoveries are left out (documented).
 */

export type DjPhase = 'idle' | 'starting' | 'on';

export interface DjState {
  phase: DjPhase;
  /** What the DJ is saying (or just said), for the screen. */
  line: string | null;
  /** The clip that is playing now: its loudness shape and length, for the ring. */
  voice: { envelope: Float32Array; durationMs: number; clipEntryId: string } | null;
  /** Why it could not start, or a note ("the voice isn't available: words only"). */
  notice: string | null;
  /** The DJ's current theme, as a short label for the menu. */
  theme: string | null;
  /**
   * The DJ is choosing: a request is in (the first one, or a steer) and its first words are not yet (Android DjSession's
   * `pending`). The DJ's screen shows for it, whatever is playing.
   */
  pending: boolean;
  /** What the listener asked for while it is pending, shown in place of the last set's theme (Android: request.ifBlank { null }). */
  request: string | null;
}

export const useDj = create<DjState>(() => ({ phase: 'idle', line: null, voice: null, notice: null, theme: null, pending: false, request: null }));

// For browser-driven checks, next to __bcPlayer (the DJ's screen follows this state).
if (import.meta.env.DEV && typeof window !== 'undefined') Object.assign(window, { __bcDj: useDj });

/** Everything a run needs from the outside, so it can be tested: the pool, the voice, search, time. */
export interface DjDeps {
  loadPool: () => Promise<Pool>;
  speak: typeof speak;
  /** The kept pack of lines, for when the voice cannot be reached; the real one unless a test gives its own. */
  offline?: typeof offlineClip;
  search: (query: string) => Promise<Track[]>;
  /** A song's radio, catalogue cuts only: where a set of discoveries comes from. */
  radio?: (videoId: string) => Promise<Track[]>;
  now: () => number;
  rand: () => number;
  /** How long the opening may wait for its voice before the DJ goes words-only (Android WAITED_RENDER_MS). */
  openingBudgetMs: number;
}

const defaultDeps = (loadPool: DjDeps['loadPool']): DjDeps => ({ loadPool, speak, search: searchSongs, radio: async (id) => (await fetchRadio(id)).candidates.filter((c) => !c.isVideo).map((c) => c.track), now: Date.now, rand: Math.random, openingBudgetMs: 12_000 });

interface Run {
  token: number;
  pool: Pool;
  byId: Map<string, DjTrack>;
  planner: DjPlanner;
  writer: DjWriter;
  ledger: DjLedger;
  registered: Set<string>;
  previous: DjBlock | null;
  nextSet: number;
  spokenInARow: number;
  entryTrack: Map<string, DjTrack>;
  /** The words of each set, shown on the DJ's screen while its clip plays. */
  captions: Map<number, string>;
  /** What each queued set is about, named when it starts. */
  labels: Map<number, string>;
  deps: DjDeps;
  language: 'es' | 'en';
  stopListening: Array<() => void>;
  /** An append is being planned/rendered (one at a time). */
  planning: boolean;
  /** Bumped by each steer: a render that started before it is stale when it finishes and is thrown away. */
  steers: number;
}

let run: Run | null = null;
let tokenSeq = 0;
let clipSeq = 0;

const alive = (r: Run) => run === r && useDj.getState().phase !== 'idle';

function clipTrack(clipId: string, clip: Clip): Track {
  return { videoId: clipTrackId(clipId), source: 'clip', title: 'Auden DJ', artists: [{ name: 'Auden DJ', id: null }], album: null, durationSec: clip.durationMs / 1000, explicit: false, thumbnail: null, index: null, plays: null };
}

/** The sentence for a set: the opening for the first, an introduction for the rest (and sometimes nothing). */
function lineFor(r: Run, block: DjBlock, { first, cut }: { first: boolean; cut: boolean }): string {
  // A set of what was searched for is what was asked: nothing was relaxed or misread.
  if (first && block.theme.type === 'request') return r.writer.opening(new Date(r.deps.now()).getHours(), block, null, false).trim();
  const request = r.planner.request;
  // A set the listener cut to does not follow the previous one's last song: no "that was…".
  const text = first ? r.writer.opening(new Date(r.deps.now()).getHours(), block, request, r.planner.relaxed) : r.writer.blockIntro(block, cut ? null : r.previous);
  return text.trim();
}

async function renderSet(r: Run, block: DjBlock, opts: { first: boolean; cut: boolean }): Promise<{ entries: DjEntry[]; line: string | null }> {
  const setIndex = r.nextSet++;
  r.labels.set(setIndex, themeLabel(block));
  const songs: DjEntry[] = block.tracks.flatMap((t) => {
    const track = r.pool.playable.get(t.id);
    return track ? [{ track, setIndex }] : [];
  });
  songs.forEach((e) => r.entryTrack.set(e.track.videoId, r.byId.get(e.track.videoId)!));
  const speakIt = shouldSpeak({ spokenInARow: r.spokenInARow, rand: r.deps.rand, cut: opts.cut || opts.first });
  // The opening is already in the count, and only a voice that was heard adds to it: words alone never earn a silence.
  const count = (spoke: boolean) => {
    if (!opts.first) r.spokenInARow = nextSpokenInARow(r.spokenInARow, spoke);
  };
  let line = speakIt ? lineFor(r, block, opts) : '';
  if (!line) {
    count(false);
    return { entries: songs, line: null };
  }
  r.captions.set(setIndex, line);
  let clip: DjEntry | null = null;
  const settings = useDjSettings.getState();
  if (settings.voice) {
    const theme = block.theme;
    const said = await readable(line, [...block.tracks.map((t) => t.artist), ...(theme.type === 'artist' ? [theme.artist] : [])]);
    let result = await r.deps.speak(said, r.language, opts.first ? { timeoutMs: r.deps.openingBudgetMs } : {});
    if (!alive(r)) return { entries: [], line: null };
    // No voice to be had: the kept pack speaks for the kind of set, and its words are the ones shown.
    if (!('clip' in result)) {
      const request = r.planner.request;
      const kept = await (r.deps.offline ?? offlineClip)(r.language, theme, {
        match: !!request && r.writer.matchesRequest(theme),
        opening: opts.first,
        hour: new Date(r.deps.now()).getHours(),
      }).catch(() => null);
      if (!alive(r)) return { entries: [], line: null };
      if (kept) {
        result = { clip: kept.clip };
        line = kept.text;
        r.captions.set(setIndex, line);
      }
    }
    if ('clip' in result) {
      const clipId = `dj-${r.token}-${++clipSeq}`;
      registerClip(clipId, result.clip.blob);
      r.registered.add(clipId);
      clipEnvelopes.set(clipId, result.clip);
      clip = { track: clipTrack(clipId, result.clip), clipId, setIndex };
    } else if (result.failed !== 'no_key') {
      useDj.setState({ notice: voiceNotice(result.failed) });
    } else {
      useDj.setState({ notice: voiceNotice('no_key') });
    }
  }
  count(!!clip);
  // With no voice the words still get the DJ's own screen: a silent clip, as long as they take to read, holds the player
  // there before the set's first song. They are never drawn over a song.
  if (!clip) {
    const silent = silentClip(line);
    const clipId = `dj-${r.token}-${++clipSeq}`;
    registerClip(clipId, silent.blob);
    r.registered.add(clipId);
    clipEnvelopes.set(clipId, silent);
    clip = { track: clipTrack(clipId, silent), clipId, setIndex };
  }
  return { entries: [clip, ...songs], line };
}

const clipEnvelopes = new Map<string, Clip>();
const voiceNotice = (failed: string): string =>
  failed === 'no_key' ? translateUi('dj.no_voice') : failed === 'rate_limited' ? translateUi('dj.voice_busy') : translateUi('dj.voice_failed');

const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What the set is about, in the listener's words (Android DjSession.label): shown on the DJ's page and screen. */
export function themeLabel({ theme }: Pick<DjBlock, 'theme'>): string {
  switch (theme.type) {
    case 'artist': return theme.artist;
    case 'album': return theme.album;
    case 'playlist': return theme.name;
    case 'genre': return capitalized(theme.genre);
    case 'request': return capitalized(theme.text);
    case 'decade': return translateUi('dj_shelves.decade', { decade: theme.decade >= 2000 ? String(theme.decade) : String(theme.decade % 100) });
    case 'mood': return translateUi(`dj_shelves.mood_${theme.mood.toLowerCase()}`);
    case 'favorites': return translateUi('dj_shelves.favorites');
    case 'rediscover': return translateUi('dj.theme_rediscover');
    case 'fresh': return translateUi('dj.theme_fresh');
    case 'discover': return translateUi('dj.theme_discover');
  }
}

/** Plans one set and queues it (append) or cuts to it (steer). Never throws into the player. */
async function planAndQueue(r: Run, how: { kind: 'append' } | { kind: 'steer'; cut: boolean }): Promise<boolean> {
  if (how.kind === 'append' && r.planning) return false;
  // A steer supersedes whatever was being planned: it takes a new number, and anything older is stale when it finishes.
  const mine = how.kind === 'steer' ? ++r.steers : r.steers;
  if (how.kind === 'append') r.planning = true;
  try {
    let block = r.planner.next();
    // What was asked for has all been played: the DJ goes on with its own choice instead of leaving.
    if (!block && r.planner.request) {
      if (how.kind === 'steer') r.planner.replay();
      else r.planner.setRequest(null);
      block = r.planner.next();
    }
    if (!block) {
      // Nothing left to make a set from (a small library, or everything played): the DJ steps aside, and what is queued
      // plays out with AutoPlay and the listener's settings back, rather than leaving the player to run dry.
      if (how.kind === 'append' && alive(r)) {
        useDj.setState({ notice: translateUi('dj.played_all') });
        finish(r, { tidy: false });
      } else if (how.kind === 'steer' && alive(r)) {
        useDj.setState({ notice: translateUi('dj.nothing_more') });
      }
      return false;
    }
    const { entries } = await renderSet(r, block, { first: false, cut: how.kind === 'steer' });
    // Stopped, or a newer steer came in while the voice was rendering: this set is out of date. Its clip, if any, is freed
    // at finish (never queued); the planner already counts its songs as used, which only costs the pool a few songs.
    if (!alive(r) || mine !== r.steers || !entries.length) return false;
    let ids: string[];
    if (how.kind === 'steer') ids = djPlayer.replaceUpcoming(r.ledger.entryIds(), entries, { cut: how.cut }).entryIds;
    else ids = djPlayer.append(entries);
    r.ledger.record(entries, ids);
    entries.forEach((e, i) => ids[i] && r.entryTrack.set(ids[i]!, r.byId.get(e.track.videoId) ?? djTrack({ id: e.track.videoId, title: e.track.title, artist: 'Auden DJ' })));
    r.previous = block;
    return true;
  } catch (error) {
    console.error('DJ: could not plan the next set', error);
    return false;
  } finally {
    if (how.kind === 'append') r.planning = false;
  }
}

function onEntryStart(r: Run, entryId: string): void {
  if (!alive(r)) return;
  const queued = r.ledger.get(entryId);
  if (!queued) {
    // A song the listener queued themselves: no voice is playing, so the ring settles.
    useDj.setState({ voice: null });
    return;
  }
  // The name goes with the set playing, not with the one just planned behind it.
  useDj.setState({ theme: r.labels.get(queued.setIndex) ?? null });
  if (queued.clipId) {
    const clip = clipEnvelopes.get(queued.clipId);
    const line = r.captions.get(queued.setIndex) ?? null;
    useDj.setState({ line, voice: clip ? { envelope: clip.envelope, durationMs: clip.durationMs, clipEntryId: entryId } : null });
  } else {
    const track = r.entryTrack.get(entryId);
    if (track) djHistory.record(track.id);
    // What the session plays is kept with it, to save it as a playlist later.
    const played = track ? r.pool.playable.get(track.id) : undefined;
    if (played) useDjSets.getState().playedSong(played);
    useDj.setState({ voice: null });
    // The set's voice has played: its loudness shape is not needed again.
    for (const id of r.ledger.clipEntryIds()) {
      const q = r.ledger.get(id);
      if (q?.clipId && q.setIndex === queued.setIndex) clipEnvelopes.delete(q.clipId);
    }
  }
  const due = planNextDue(entryId, r.ledger);
  if (due !== null) {
    r.ledger.markPlanned(due);
    void planAndQueue(r, { kind: 'append' });
  }
}

function finish(r: Run, opts: { tidy: boolean }): void {
  if (run !== r) return;
  run = null;
  r.stopListening.forEach((off) => off());
  if (opts.tidy) djPlayer.remove(r.ledger.clipEntryIds());
  djPlayer.restore();
  // A clip that was rendered but never reached the queue is nobody's to free but ours.
  unqueuedClips(r.registered, r.ledger.queuedClipIds()).forEach((id) => {
    releaseClip(id);
    clipEnvelopes.delete(id);
  });
  useDj.setState({ phase: 'idle', voice: null, theme: null, pending: false, request: null });
  useDjSets.setState({ current: null });
}

export type DjStartResult = { ok: true } | { ok: false; reason: 'party' | 'not_enough_music' | 'failed' | 'busy' };

/** Starts the DJ: a surprise, or what [text] asks for. If it is already on, a new ask steers it (and an empty one is a new surprise). */
/** Seeds of a set of discoveries, the pool they are drawn from, and what "hardly played" means (DjSession.kt). */
const DISCOVERY_SEEDS = 4;
const DISCOVERY_POOL = 25;
const FAR_MAX_PLAYS = 6;
const DISCOVER_WAIT_MS = 9_000;

/**
 * Songs the listener has not heard, from the radio of ones they have, added to the pool before the set is chosen.
 * False when there are none (offline, nothing streamed): the ask is then let go and the DJ surprises.
 */
async function addDiscoveries(pool: Pool, ask: DjRequest, deps: DjDeps): Promise<boolean> {
  const radio = deps.radio;
  if (!radio) return false;
  const streamed = pool.tracks.filter((t) => t.plays > 0 && !t.localUri);
  const byPlays = [...streamed].sort((a, b) => b.plays - a.plays);
  const named = ask.discoverSeed ? byPlays.filter((t) => leadArtist(t).toLowerCase() === ask.discoverSeed!.toLowerCase()) : [];
  const shuffled = <T>(list: T[]) => list.map((v) => [deps.rand(), v] as const).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  const seeds = (named.length ? named : ask.discoverFar ? shuffled(streamed.filter((t) => t.plays <= FAR_MAX_PLAYS)) : shuffled(byPlays.slice(0, DISCOVERY_POOL))).slice(0, DISCOVERY_SEEDS);
  const have = new Set(pool.tracks.map((t) => t.id));
  const lists = await Promise.race([
    Promise.all(seeds.map(async (seed) => ({ seed, songs: await radio(seed.id).catch(() => [] as Track[]) }))),
    new Promise<never[]>((resolve) => setTimeout(() => resolve([]), DISCOVER_WAIT_MS)),
  ]);
  let added = false;
  for (const { seed, songs } of lists) {
    for (const song of songs) {
      if (!song.videoId || have.has(song.videoId)) continue;
      have.add(song.videoId);
      pool.tracks.push(djTrack({ id: song.videoId, title: song.title, artist: song.artists.map((a) => a.name).join(', '), album: song.album?.name ?? null, art: song.thumbnail, discovery: true, because: leadArtist(seed) }));
      pool.playable.set(song.videoId, song);
      added = true;
    }
  }
  return added;
}

/** The ask without its discoveries, when none could be found; null when nothing else was asked. */
function withoutDiscovery(ask: DjRequest): DjRequest | null {
  const rest = { ...ask, discover: false, discoverSeed: null, discoverFar: false };
  return understood(rest) ? rest : null;
}

/** [ask]: a set of the DJ's page, already understood; [text] is what it is called while the DJ chooses. */
export async function startDj(loadPool: DjDeps['loadPool'], text = '', deps: DjDeps = defaultDeps(loadPool), ask?: DjRequest): Promise<DjStartResult> {
  // One start at a time: an ask made while the DJ is still starting is not queued up behind it.
  if (useDj.getState().phase === 'starting') return { ok: false, reason: 'busy' };
  if (run) return steerDj(text, ask);
  if (useParty.getState().code) {
    useDj.setState({ notice: translateUi('dj.no_party') });
    return { ok: false, reason: 'party' };
  }
  const token = ++tokenSeq;
  // If the listener plays something themselves while the DJ is still loading or rendering its opening, the DJ gives way.
  const epoch = djPlayer.contextEpoch();
  useDj.setState({ phase: 'starting', line: null, voice: null, notice: null, theme: null, pending: true, request: text.trim() || null });
  try {
    const pool = await deps.loadPool();
    if (djPlayer.contextEpoch() !== epoch) {
      useDj.setState({ phase: 'idle', pending: false, request: null });
      return { ok: false, reason: 'busy' };
    }
    if (pool.tracks.length < MIN_BLOCK) {
      useDj.setState({ phase: 'idle', pending: false, request: null, notice: translateUi('dj.add_music') });
      return { ok: false, reason: 'not_enough_music' };
    }
    const settings = useDjSettings.getState();
    let request = ask ?? (text.trim() ? await interpret(text, pool.tracks, settings.language) : null);
    if (request?.discover && !(await addDiscoveries(pool, request, deps))) request = withoutDiscovery(request);
    const seed = deps.now();
    const month = (artist: string) => pool.tracks.filter((t) => leadArtist(t).toLowerCase() === artist.toLowerCase());
    const r: Run = {
      token,
      pool,
      byId: new Map(pool.tracks.map((t) => [t.id, t] as const)),
      planner: new DjPlanner({ pool: pool.tracks, now: deps.now(), seed, blockSize: settings.blockSize, request, recently: djHistory.recent() }),
      writer: new DjWriter({
        phrases: phrasesFor(settings.language),
        language: settings.language,
        seed,
        hour: new Date(deps.now()).getHours(),
        nowMs: deps.now(),
        artistPlays: (artist) => {
          const mine = month(artist);
          return mine.length ? { month: mine.reduce((n, t) => n + t.plays30, 0), ever: mine.reduce((n, t) => n + t.plays, 0) } : null;
        },
      }),
      ledger: new DjLedger(),
      registered: new Set(),
      previous: null,
      nextSet: 0,
      spokenInARow: INITIAL_SPOKEN_IN_A_ROW,
      entryTrack: new Map(),
      captions: new Map(),
      labels: new Map(),
      deps,
      language: settings.language,
      stopListening: [],
      planning: false,
      steers: 0,
    };
    run = r;
    const found = needsSearching(r, text, request) ? await searchBlock(r, text) : null;
    if (run !== r) return { ok: false, reason: 'busy' };
    const first = found ?? r.planner.next();
    if (!first) {
      run = null;
      useDj.setState({ phase: 'idle', pending: false, request: null, notice: translateUi('dj.no_set') });
      return { ok: false, reason: 'not_enough_music' };
    }
    const { entries, line } = await renderSet(r, first, { first: true, cut: true });
    if (run !== r) return { ok: false, reason: 'busy' };
    if (djPlayer.contextEpoch() !== epoch) {
      finish(r, { tidy: false });
      return { ok: false, reason: 'busy' };
    }
    if (!entries.length) {
      run = null;
      useDj.setState({ phase: 'idle', pending: false, request: null });
      return { ok: false, reason: 'failed' };
    }
    r.previous = first;
    r.stopListening.push(
      djPlayer.onEntryStart((id) => onEntryStart(r, id)),
      djPlayer.onBeforeNewContext(() => finish(r, { tidy: false })),
      // Hosting or joining a party ends the session: a party plays one YouTube stream for everyone.
      useParty.subscribe((s) => {
        if (s.code) finish(r, { tidy: true });
      }),
    );
    if (!djPlayer.start(entries)) {
      finish(r, { tidy: false });
      return { ok: false, reason: 'party' };
    }
    const ids = djPlayer.entryIdsOf(entries);
    r.ledger.record(entries, ids);
    entries.forEach((e, i) => ids[i] && r.entryTrack.set(ids[i]!, r.byId.get(e.track.videoId) ?? djTrack({ id: e.track.videoId, title: e.track.title, artist: 'Auden DJ' })));
    useDj.setState({ phase: 'on', pending: false, request: null, line, theme: themeLabel(first) });
    void line;
    return { ok: true };
  } catch (error) {
    console.error('DJ: could not start', error);
    if (run && run.token === token) run = null;
    useDj.setState({ phase: 'idle', pending: false, request: null, notice: translateUi('dj.start_failed') });
    return { ok: false, reason: 'failed' };
  }
}

/** A new ask while the DJ is on: parse it against the pool, and cut to a set that follows it (or a fresh surprise). */
export async function steerDj(text: string, ask?: DjRequest): Promise<DjStartResult> {
  const r = run;
  if (!r) return { ok: false, reason: 'failed' };
  let request = ask ?? (text.trim() ? await interpret(text, r.pool.tracks, r.language) : null);
  if (request?.discover) {
    useDj.setState({ pending: true, request: text.trim() || null });
    const before = r.pool.tracks.length;
    if (await addDiscoveries(r.pool, request, r.deps)) {
      const found = r.pool.tracks.slice(before);
      found.forEach((d) => r.byId.set(d.id, d));
      r.planner.addDiscoveries(found);
    } else request = withoutDiscovery(request);
    if (!alive(r)) return { ok: false, reason: 'failed' };
  }
  r.planner.setRequest(request);
  // The DJ's screen is up while it chooses (and renders its voice), until the cut to the new set or the failure.
  useDj.setState({ pending: true, request: text.trim() || null });
  try {
    // What the library has no answer for is looked for, not guessed at; only when nothing turns up does the DJ choose.
    const ok = (needsSearching(r, text, request) && (await searchSet(r, text))) || (alive(r) && (await planAndQueue(r, { kind: 'steer', cut: true })));
    return ok ? { ok: true } : { ok: false, reason: 'failed' };
  } finally {
    if (run === r) useDj.setState({ pending: false, request: null });
  }
}

/**
 * An ask the library cannot meet: look for it on YouTube Music, bent towards the listener's genres and artists
 * (DjTaste), and make a set of what comes back. Needs the extension (the search goes through it); without it, nothing.
 */
async function searchBlock(r: Run, text: string): Promise<DjBlock | null> {
  try {
    const prof = tasteProfile(r.pool.tracks, () => []);
    const qs = tasteQueries(text, prof, namesGenre(text));
    const found = new Map<string, Track>();
    const results: Array<readonly [Query, readonly Hit[]]> = await Promise.all(
      qs.map(async (q) => {
        const tracks = await r.deps.search(q.text).catch(() => [] as Track[]);
        tracks.forEach((t) => found.set(t.videoId, t));
        return [q, tracks.map((t) => ({ id: t.videoId, artist: t.artists.map((a) => a.name).join(', ') }))] as const;
      }),
    );
    const known = new Set(r.pool.tracks.map((t) => leadArtist(t).toLowerCase()));
    const ids = mergeTaste(results, known, 20);
    const songs = ids.flatMap((id) => (found.get(id) ? [found.get(id)!] : []));
    if (songs.length < MIN_BLOCK) return null;
    const djTracks = songs.map((t) => djTrack({ id: t.videoId, title: t.title, artist: t.artists.map((a) => a.name).join(', '), discovery: true }));
    djTracks.forEach((d, i) => {
      r.byId.set(d.id, d);
      r.pool.playable.set(d.id, songs[i]!);
    });
    return { theme: { type: 'request', text, taste: null }, tracks: djTracks };
  } catch (error) {
    console.error('DJ: the search failed', error);
    return null;
  }
}

/** Whether the library alone cannot answer the ask: it was not understood, or had to be relaxed. */
const needsSearching = (r: Run, text: string, request: DjRequest | null): boolean => !!text.trim() && !!request && (!understood(request) || r.planner.relaxed);

/** Cuts to a set of what [text] finds on YouTube Music; false when it finds too little, or a newer ask came in meanwhile. */
async function searchSet(r: Run, text: string): Promise<boolean> {
  // Supersedes whatever was being planned, as any steer does.
  const mine = ++r.steers;
  try {
    const block = await searchBlock(r, text);
    if (!block || !alive(r) || mine !== r.steers) return false;
    const { entries } = await renderSet(r, block, { first: false, cut: true });
    if (!alive(r) || mine !== r.steers || !entries.length) return false;
    const ids2 = djPlayer.replaceUpcoming(r.ledger.entryIds(), entries, { cut: true }).entryIds;
    r.ledger.record(entries, ids2);
    r.previous = block;
    return true;
  } catch (error) {
    console.error('DJ: the search failed', error);
    return false;
  }
}

/** Whether [entryId] is one of the DJ's songs: what "more like this" and "less like this" are about. */
export const isSteerable = (entryId: string | undefined): boolean => !!run && !!entryId && !!run.ledger.get(entryId) && !run.ledger.isClip(entryId);

/** "More like this": the song now playing is the kind of thing to lean toward. */
export function moreOfThis(): void {
  const r = run;
  const id = djPlayer.playingEntryId();
  const track = id ? r?.entryTrack.get(id) : null;
  if (r && track && !r.ledger.isClip(id!)) r.planner.more(track);
}

/** "Less of this": lean away from it, and move on. */
export function lessOfThis(next: () => void): void {
  const r = run;
  const id = djPlayer.playingEntryId();
  const track = id ? r?.entryTrack.get(id) : null;
  if (r && track && !r.ledger.isClip(id!)) {
    r.planner.less(track);
    next();
  }
}

/** Ends the session: the DJ's clips leave the queue, the songs stay, and shuffle, repeat and AutoPlay come back. */
export function stopDj(): void {
  if (run) finish(run, { tidy: true });
}

export const isDjOn = (): boolean => run !== null;

/** Test seam. */
export function resetDjForTests(): void {
  if (run) finish(run, { tidy: false });
  run = null;
  clipEnvelopes.clear();
  useDj.setState({ phase: 'idle', line: null, voice: null, notice: null, theme: null, pending: false, request: null });
}
