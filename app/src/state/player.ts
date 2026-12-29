import type { DetectedExtension } from '@bitchord/shared/bridge';
import { create } from 'zustand';
import type { Track } from '@/data/music/types';
import { extensionQueryKey } from '@/extension/useExtension';
import { artworkAtPixels } from '@/lib/artwork';
import { queryClient } from '@/lib/queryClient';
import { extendStation } from '@/playback/queue/builder';
import type { MoodId } from '@/auden/autoplay/mood';
import { songsFor, useMoods } from '@/auden/autoplay/moodStore';
import { remoteBlocked } from '@/auden/offline/state';
import { removedEntries, restoredQueue, type RemovedEntry } from '@/auden/queue/restore';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import {
  applyJump,
  asEntry,
  BACK_RESTARTS_AFTER_SEC,
  buildContextQueue,
  buildOneOffQueue,
  playedUserQueueIndices,
  sectionedOrder,
  shuffledStartingOrder,
  shuffledUpcomingOrder,
  upcomingUserQueueIndices,
  autoplaySectionStart,
  userQueueInsertionIndex,
  type QueueEntry,
  type QueueSource,
  type QueueTier,
} from '@/playback/queue/timeline';
import { pickNextPrefetchEntry, PREFETCH_GRACE_MS } from '@/playback/queue/prefetch';
import { summary } from '@/addons/format';
import type { ResolvedAddonStream } from '@/addons/resolve';
import { desktop, exclusiveDevicesKey, getCachedDesktopSettings, isBitPerfectEligibleDevice, type ExclusiveAudioState } from '@/desktop';
import { getExclusiveFallbackReason } from '@/playback/exclusiveTransport';
import { toast } from '@/state/toast';
import { equalPowerCrossfade } from '@/playback/equalPowerFade';
import { hasLocalDownload } from '@/playback/downloadedStore';
import { clipIdOf, getLinkProbe, localRowIdOf, mixPolicy, sourceOf } from '@/playback/source';
import { collectClips, heldClipCount } from '@/playback/clips';
import { djStartQueue, removeFromQueue, steerQueue, type DjEntry } from '@/auden/dj/djQueue';
import { useKaraoke } from '@/playback/karaoke/store';
import { loudnessGain } from '@/playback/loudness';
import { useAudioDsp, equalizerCurve } from '@/state/audioDsp';
import { mixChoiceFor, useMixChoice } from '@/state/mixChoice';
import { SilenceSkipper } from '@/playback/skipSilence';
import { trackLog } from '@/playback/trackLog';
import type { LoadedTrack, SourceMergeResult, StreamStats, TrackMeta, YouTubeEngine } from '@/playback/youtube/engine';
import type { AutomixGraph, AutoDJSnapshot } from '@/playback/automix';

export interface NowPlaying {
  videoId: string;
  /** Original videoIds before Prefer Music Only / Convert to Audio/Video swapped the entry's cut. */
  aliasVideoIds?: string[];
  title: string;
  artist: string;
  /** Largest available; size it for display with sizedArtwork(). */
  artworkUrl: string | null;
  durationSec: number;
  /** "251 opus 140kbps via VISIONOS", once known; for the debug panel. */
  streamInfo: string | null;
  /** The audio stream field by field, once known; for stats for nerds. */
  stream: (StreamStats & { client: string }) | null;
  /** Human format summary returned by the engine (e.g. "FLAC 24-bit / 96kHz"). */
  format?: string | null;
  /** Source loudness metadata from YouTube player_config, in dB. */
  loudnessDb?: number | null;
}

export interface AudioPipelineRuntime {
  webAudioActive: boolean;
  audioContextState: AudioContextState | null;
  outputSampleRateHz: number | null;
  baseLatencyMs: number | null;
  outputLatencyMs: number | null;
  sinkId: string | null;
  bufferedAheadSec: number | null;
  playbackRate: number | null;
  deckGain: number;
  exclusive?: ExclusiveAudioState | null;
  exclusiveFallbackReason?: string | null;
}

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'error';
export type RepeatMode = 'off' | 'all' | 'one';

/** Crossfade lengths offered, in seconds; 0 is off. */
export const CROSSFADE_CHOICES = [0, 3, 6, 9, 12] as const;

interface Settings {
  shuffle: boolean;
  repeat: RepeatMode;
  /** Keep playing similar music (YouTube Music radio) when the queue runs out. */
  autoplay: boolean;
  volume: number;
  muted: boolean;
  crossfadeSec: number;
  /** AutoMix: beat-matched, phrase-aligned DJ blends between tracks (playback/automix). Overrides crossfadeSec. */
  automix: boolean;
  /** AutoMix's blend length, in bars: a maximum, shortened for weak beat grids. */
  automixBars: number;
  /** Stats for nerds: the stream's codec, bitrate and sample rate, and what Automix is doing, under the artist. */
  showNerdStats: boolean;
  /** Play a music video as its catalogue song (the phone's "Prefer music-only version"). */
  preferMusicOnly: boolean;
  /** Sync the last played song across Desktop and Mobile signed in with the same YouTube account. */
  syncSong: boolean;
}

interface PlayerState extends Settings {
  /** The whole timeline: what played, what plays, what's next (playback/queue/timeline.ts). */
  queue: QueueEntry[];
  /** The playing entry in [queue]; -1 when nothing is loaded. */
  index: number;
  nowPlaying: NowPlaying | null;
  status: PlayerStatus;
  error: string | null;
  /** Bumped whenever the audio element in front changes (crossfade swaps them). */
  deck: number;
  /** Monotonic counters bumped by previous()/next() so UI skip icons animate on keyboard/thumbar skips too. */
  prevPulse: number;
  nextPulse: number;
  /** AutoMix's loop, while it runs: what it plans and when. */
  automixState: AutoDJSnapshot | null;
  /** A loop mix is playing from its decks: read the position from getPlayhead(), not the element. */
  mixing: boolean;
  /** True while a song radio station replaced the normal queue. */
  radioActive: boolean;
  /** True while this player displays and controls a session playing on another Auden device. */
  mirror: boolean;
  /** Remote playback level, kept separate from this computer's system volume. */
  mirrorVolume: number;
  /** Live native Bit-Perfect state when exclusive hardware pass-through is driving playback. */
  exclusiveState: ExclusiveAudioState | null;

  /** Plays [tracks] as the context (an album, a playlist), from [startIndex]. */
  playTracks: (tracks: Track[], startIndex: number, source: QueueSource) => void;
  /** Plays one song on its own (search, home); AutoPlay carries on after it. */
  playTrack: (track: Track, source: QueueSource) => void;
  /**
   * "Start radio": the song's station (YouTube Music's RDAMVM mix). A song
   * already playing keeps playing and its station replaces what's after it.
   */
  startRadio: (track: Track) => Promise<void>;
  /** Cancels the active radio station and restores the normal queue before radio started. */
  stopRadio: () => void;
  /** Plays a bare video id (the Debug page). */
  playVideo: (videoId: string, hint?: Partial<Omit<NowPlaying, 'videoId'>>) => Promise<void>;
  playNext: (tracks: Track[], source?: QueueSource | null) => void;
  addToQueue: (tracks: Track[], source?: QueueSource | null) => void;
  /** Tapping a row in Up Next (QueueTimeline.computeJumpOrder). */
  jumpTo: (index: number) => void;
  /** Says so with an Undo, unless [silent] (a move, or a command from another device). */
  removeAt: (index: number, silent?: boolean) => void;
  /** AutoPlay's waiting songs out and new ones in: its chip changed. */
  refillAutoplayAnew: () => void;
  /** Undo of a removal or a clear. */
  restoreEntries: (removed: RemovedEntry[]) => void;
  /** Moves an upcoming row; both indices are into [queue] and after the playing one. */
  move: (from: number, to: number) => void;
  /** "Clear": the upcoming hand-queued tracks. The album or playlist and AutoPlay stay. */
  clearUpNext: () => void;
  next: () => void;
  previous: () => void;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  toggleShuffle: () => void;
  setRepeat: (repeat: RepeatMode) => void;
  cycleRepeat: () => void;
  setAutoplay: (on: boolean) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  setCrossfade: (seconds: number) => void;
  setAutomix: (on: boolean) => void;
  setAutomixBars: (bars: number) => void;
  setShowNerdStats: (on: boolean) => void;
  setPreferMusicOnly: (on: boolean) => void;
  setSyncSong: (on: boolean) => void;
}

// ---- Settings, kept across visits ---------------------------------------------------

const SETTINGS_KEY = 'bitchord:player';
const DEFAULT_SETTINGS: Settings = {
  shuffle: false,
  repeat: 'off',
  autoplay: true,
  volume: 1,
  muted: false,
  crossfadeSec: 0,
  automix: false,
  automixBars: 16,
  showNerdStats: false,
  preferMusicOnly: false,
  syncSong: true,
};

function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveSettings(state: Settings) {
  // While the DJ holds shuffle, repeat and AutoPlay off, what is kept is the listener's own (djPlayer.restore's result).
  const held = djHeld;
  const { volume, muted, crossfadeSec, automix, automixBars, showNerdStats, preferMusicOnly, syncSong } = state;
  const shuffle = state.shuffle || !!held?.shuffle;
  const repeat = held && state.repeat === 'off' ? held.repeat : state.repeat;
  const autoplay = state.autoplay || !!held?.autoplay;
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({ shuffle, repeat, autoplay, volume, muted, crossfadeSec, automix, automixBars, showNerdStats, preferMusicOnly, syncSong }),
  );
}

// ---- Decks: two engines, so a crossfade can play the next track under this one ------------

interface Deck {
  engine: YouTubeEngine;
  audio: HTMLAudioElement;
  /** The crossfade's share of the volume, 0–1. */
  gain: number;
  /** Volume normalisation: the fixed gain of the track loaded here (1 when off or unknown), whatever the crossfade does to `gain`. */
  trim: number;
  /** The YouTube loudness figure of the track loaded here, for re-deriving `trim` when the setting changes. */
  loudnessDb: number | null;
}

/** YouTube's loudness figure for each song loaded this session (StreamResolver.loudnessDbFor). */
const loudnessFigures = new Map<string, number>();

let decks: Deck[] | null = null;
let decksPromise: Promise<Deck[]> | null = null;
let active = 0;
/**
 * Position in seconds for a track restored on startup before the audio deck is
 * loaded. Cleared once `startAt` or `prefetchRestoredTrack` finishes loading.
 */
let restoredPositionSec: number | null = null;
/** True while the active track was restored on startup (device cache or YouTube sync) rather than freshly started. */
let restoredTrackActive = false;

export function isRestoredPlayback(): boolean {
  return restoredTrackActive;
}
/** Background prefetch state for a restored/synced track before the user clicks Play. */
let prefetching: { token: number; videoId: string; startPlay: boolean; seekToSec: number | null } | null = null;
let prefetchedVideoId: string | null = null;
let applyingPrefetch = false;

/** Background read-ahead of the next upcoming track onto the spare deck while the front track plays. */
interface NextPrefetch {
  token: number;
  videoId: string;
  ready: boolean;
  track: LoadedTrack | null;
  promise: Promise<LoadedTrack | null>;
}
let nextPrefetch: NextPrefetch | null = null;
let nextPrefetchToken = 0;
let nextPrefetchTimer: number | null = null;

export function isApplyingPrefetch(): boolean {
  return applyingPrefetch;
}

/** The audio element in front, if playback has started at least once. */
export function getAudio(): HTMLAudioElement | null {
  return decks?.[active]?.audio ?? null;
}

/**
 * "Upgrade quality" for the song in front: its addons asked again now (engine.upgradeNow).
 * Null when it isn't on YouTube's own copy, or a look is already running.
 */
export function upgradeQuality(): Promise<boolean | null> {
  return decks?.[active]?.engine.upgradeNow() ?? Promise.resolve(null);
}

/** "Revert to original": the song in front, from an addon back to YouTube's own upload. */
export function revertToOriginal(): boolean {
  return decks?.[active]?.engine.revertToOriginal() ?? false;
}

/**
 * Where the song in front is, in seconds, and whether it's moving. Its
 * element, except while a loop mix plays it from a deck: then the mix's own
 * beat clock, which loops and follows the tempo ramp (the element is paused
 * underneath). The lyrics and the seek bars read this.
 */
export function getPlayhead(): { sec: number; paused: boolean } | null {
  const m = mirrored();
  if (m) return m.playhead();
  const r = remote();
  if (r) return r.playhead();
  const front = decks?.[active] ?? null;
  const audio = front?.audio ?? null;
  const { mixing, nowPlaying } = usePlayer.getState();
  if (mixing && graph && nowPlaying) {
    const sec = graph.dj.mixPlayhead(nowPlaying.videoId);
    if (sec !== null) return { sec, paused: false };
  }
  if (front?.engine.isExclusiveActive() && (!prefetching || prefetching.startPlay)) {
    return { sec: front.engine.currentTimeSec(), paused: front.engine.isPaused() };
  }
  // Karaoke's cut holds the sound back a fixed amount: the lyrics follow what is heard.
  if (audio && (!prefetching || prefetching.startPlay)) {
    return { sec: Math.max(0, audio.currentTime - useKaraoke.getState().latencySec), paused: audio.paused };
  }
  if (nowPlaying && restoredPositionSec !== null) return { sec: restoredPositionSec, paused: true };
  return null;
}

/**
 * Output pipeline latency in seconds between media decode and audible speaker sound.
 * Native Bit-Perfect mode already measures the hardware DAC clock directly; Web Audio / shared
 * OS mixers (especially Bluetooth) delay sound behind `audio.currentTime` by `baseLatency + outputLatency`.
 */
export function getAudioOutputDelaySec(): number {
  if (remote()) return 0;
  const deck = decks?.[active] ?? null;
  if (deck?.engine.isExclusiveActive()) return 0;
  const ctx = graph?.ctx ?? null;
  if (!ctx) return 0;
  const base = typeof ctx.baseLatency === 'number' && Number.isFinite(ctx.baseLatency) ? ctx.baseLatency : 0;
  const out =
    'outputLatency' in ctx &&
    typeof (ctx as AudioContext & { outputLatency?: number }).outputLatency === 'number' &&
    Number.isFinite((ctx as AudioContext & { outputLatency?: number }).outputLatency)
      ? (ctx as AudioContext & { outputLatency: number }).outputLatency
      : 0;
  return Math.min(0.6, Math.max(0, base + out));
}

/** Live runtime snapshot of the active Web Audio / HTMLAudioElement / WASAPI Exclusive graph for Audio Pipeline. */
export function getAudioPipelineRuntime(): AudioPipelineRuntime {
  const deck = decks?.[active] ?? null;
  const audio = deck?.audio ?? null;
  const ctx = graph?.ctx ?? null;
  const exclusive = usePlayer.getState().exclusiveState;
  const exclusiveActive = Boolean(exclusive?.active && deck?.engine.isExclusiveActive());

  let bufferedAheadSec: number | null = null;
  if (audio && audio.buffered.length > 0) {
    const t = audio.currentTime;
    for (let i = 0; i < audio.buffered.length; i++) {
      const start = audio.buffered.start(i);
      const end = audio.buffered.end(i);
      if (t >= start - 0.1 && t <= end) {
        bufferedAheadSec = Math.max(0, end - t);
        break;
      }
    }
  }

  const sinkFromCtx = ctx && 'sinkId' in ctx && typeof (ctx as AudioContext & { sinkId?: unknown }).sinkId === 'string'
    ? ((ctx as AudioContext & { sinkId: string }).sinkId || 'default')
    : null;
  const sinkFromAudio = audio && 'sinkId' in audio && typeof (audio as HTMLAudioElement & { sinkId?: unknown }).sinkId === 'string'
    ? ((audio as HTMLAudioElement & { sinkId: string }).sinkId || 'default')
    : null;

  const baseLatencySec = ctx?.baseLatency;
  const outputLatencySec = ctx && 'outputLatency' in ctx ? (ctx as AudioContext & { outputLatency?: number }).outputLatency : undefined;

  return {
    webAudioActive: exclusiveActive ? false : ctx !== null,
    audioContextState: exclusiveActive ? null : (ctx?.state ?? null),
    outputSampleRateHz: exclusiveActive ? (exclusive!.outputSampleRateHz || null) : (ctx?.sampleRate ?? null),
    baseLatencyMs: exclusiveActive
      ? null
      : typeof baseLatencySec === 'number' && Number.isFinite(baseLatencySec) && baseLatencySec > 0
        ? Math.round(baseLatencySec * 1000)
        : null,
    outputLatencyMs: exclusiveActive
      ? (exclusive!.latencyMs > 0 ? Math.round(exclusive!.latencyMs) : null)
      : typeof outputLatencySec === 'number' && Number.isFinite(outputLatencySec) && outputLatencySec > 0
        ? Math.round(outputLatencySec * 1000)
        : null,
    sinkId: exclusiveActive ? (exclusive!.deviceId || null) : (sinkFromCtx ?? sinkFromAudio),
    bufferedAheadSec: exclusiveActive ? null : bufferedAheadSec !== null ? Math.round(bufferedAheadSec * 10) / 10 : null,
    playbackRate: exclusiveActive ? 1 : audio && Number.isFinite(audio.playbackRate) ? audio.playbackRate : null,
    deckGain: exclusiveActive ? 1 : (deck?.gain ?? 1),
    exclusive: exclusiveActive ? exclusive : null,
    exclusiveFallbackReason: exclusiveActive ? null : getExclusiveFallbackReason(),
  };
}

/** The running Automix blend's beat (phase 0 on the beat), for the seek bar's pulse; null between blends. */
export function getMixBeat(): { phase: number | null } | null {
  return graph?.dj.mixBeat() ?? null;
}

export function getMixProgress(): number | null {
  return graph?.dj.mixProgress() ?? null;
}

function getDecks(): Promise<Deck[]> {
  decksPromise ??= (async () => {
    // Shaka, YouTube.js and googlevideo are the heavy part of the app; they
    // load on the first play, not with the page (prompt §3).
    const { YouTubeEngine } = await import('@/playback/youtube/engine');
    decks = [0, 1].map((n) => {
      const audio = new Audio();
      audio.preload = 'auto';
      // Media from another origin is silent inside an AudioContext unless it
      // is fetched with CORS (prompt §6, the Web Audio caveat).
      audio.crossOrigin = 'anonymous';
      const engine = new YouTubeEngine(audio);
      const deck: Deck = { engine, audio, gain: 1, trim: 1, loudnessDb: null };
      // Every track that lands on this deck sets its normalisation gain, so both decks stay right through a crossfade or AutoMix.
      const normalise = (videoId: string, figure?: number | null) => {
        if (figure != null) loudnessFigures.set(videoId, figure);
        deck.loudnessDb = loudnessFigures.get(videoId) ?? null;
        deck.trim = loudnessGain(deck.loudnessDb, useAudioDsp.getState().loudnessNormalization);
        applyVolumes();
      };
      const load = engine.load.bind(engine);
      engine.load = async (...args: Parameters<typeof load>) => {
        normalise(args[0]);
        const track = await load(...args);
        normalise(args[0], track.loudnessDb);
        return track;
      };
      // An addon's copy of a song keeps the song's own figure, as on the phone.
      const loadAddon = engine.loadAddonStream.bind(engine);
      engine.loadAddonStream = async (...args: Parameters<typeof loadAddon>) => {
        normalise(args[0]);
        return loadAddon(...args);
      };
      engine.onFatal = (videoId, message) => {
        if (decks?.[active] !== deck) return;
        trackLog.e(`stopped: ${message}`, videoId);
        usePlayer.setState({ status: 'error', error: message });
      };
      engine.onRecovered = (track) => {
        if (decks?.[active] !== deck) return;
        // Keep YouTube Music's title and artist: without the queue's track the
        // video's own ("Doja Cat - Woman" by "dojacatVEVO") would replace them.
        const { queue, index } = usePlayer.getState();
        const entry = queue[index];
        const paused = deck.engine.isPaused();
        usePlayer.setState((s) => ({
          deck: s.deck + 1,
          status: paused ? 'paused' : 'playing',
        }));
        applyTrack(track, entry?.track.videoId === track.videoId ? entry.track : undefined);
        deck.audio.dispatchEvent(new Event('seeked'));
        updatePositionState();
        for (const listener of userSeekListeners) listener();
        syncAutomix();
      };
      engine.onMergeSource = (videoId, meta, stream) => swapSourceUpgrade(deck, videoId, meta, stream);
      bindElement(deck, n);
      return deck;
    });
    applyVolumes();
    refreshDsp();
    bindExclusiveEvents();
    // For browser-driven tests: the elements aren't in the DOM.
    if (import.meta.env.DEV) Object.defineProperty(window, '__bcAudio', { get: getAudio, configurable: true });
    return decks;
  })();
  return decksPromise;
}

// ---- Sleep timer (playback/sleepTimer.ts drives these) -------------------------------

/** The sleep timer's fade, 0–1, on top of the volume. */
let sleepGain = 1;
/** "After this song": called as the song ends, which then stops instead of moving on. */
let stopAfterTrack: (() => void) | null = null;

export function setSleepGain(gain: number): void {
  const next = Math.min(1, Math.max(0, gain));
  if (Math.abs(next - sleepGain) < 0.002) return;
  sleepGain = next;
  applyVolumes();
}

export function setStopAfterTrack(callback: (() => void) | null): void {
  stopAfterTrack = callback;
}

/** The sleep timer running out: playback pauses where it is. */
export function pauseForSleep(): void {
  const { status } = usePlayer.getState();
  const audio = getAudio();
  if (graph?.dj.loopMixing) cancelCrossfade();
  if (prefetching) prefetching.startPlay = false;
  if (status === 'playing' || status === 'buffering' || (audio && !audio.paused)) usePlayer.getState().togglePlay();
  else if (status === 'loading') usePlayer.setState({ status: 'paused' });
}

/** Bit-Perfect has no gain to turn down: Mute holds the hardware while the player still reads as playing. */
let exclusiveMuteHold = false;

function applyVolumes() {
  const { volume, muted, status } = usePlayer.getState();
  const front = decks?.[active];
  if (front?.engine.isExclusiveActive()) {
    // True bit-perfect pass-through: keep gain bypassed at 1.0; only hardware silence on Mute.
    if (muted && status === 'playing' && !front.engine.isPaused()) {
      exclusiveMuteHold = true;
      front.engine.pauseControl();
    } else if (!muted && exclusiveMuteHold) {
      exclusiveMuteHold = false;
      if (status === 'playing' && front.engine.isPaused()) void front.engine.playControl();
    }
    return;
  }
  exclusiveMuteHold = false;
  const level = (muted ? 0 : Math.min(1, Math.max(0, volume))) * sleepGain;
  if (graph) {
    // Routed through Web Audio: the elements stay at 1 and the graph carries volume and the fade.
    const now = graph.ctx.currentTime;
    graph.master.gain.setTargetAtTime(level, now, 0.015);
    (decks ?? []).forEach((deck, n) => {
      deck.audio.volume = 1;
      graph!.decks[n]!.fader.gain.setTargetAtTime(deck.gain * deck.trim, now, 0.015);
    });
    return;
  }
  // An element's volume stops at 1: a track that wants a boost gets it only through the Web Audio route.
  for (const deck of decks ?? []) deck.audio.volume = Math.min(1, level * deck.gain * deck.trim);
}

// ---- AutoMix (playback/automix): the two decks routed through Web Audio, mixed like a DJ ----

let graph: AutomixGraph | null = null;
let graphPromise: Promise<AutomixGraph | null> | null = null;
/** The track AutoMix loaded on the back deck, for the handoff. */
let mixLoaded: { videoId: string; track: LoadedTrack } | null = null;
/**
 * A loop mix is running: the decks carry the sound and both elements are
 * paused or started by the mix, so their pause, waiting and ended events
 * aren't the user's and mustn't move the player.
 */
let holding = false;

/** Builds the Web Audio graph and the mix loop over the decks, once. */
function ensureAutomix(): Promise<AutomixGraph | null> {
  const all = decks;
  if (!all) return Promise.resolve(null);
  graphPromise ??= import('@/playback/automix').then(({ createAutomixGraph, analyzer }) => {
    const built = createAutomixGraph(
      all.map((d) => d.audio),
      (routed) => ({
        front: () => routed[active]!,
        back: () => routed[1 - active]!,
        current: () => {
          // A party doesn't mix: every member would blend on their own clock (the phone stops too).
          if (partyHooks?.inParty()) return null;
          // Nor under Karaoke: the cut runs on the front deck only (the setting stays as it is).
          if (useKaraoke.getState().on) return null;
          const { queue, index, status } = usePlayer.getState();
          const entry = queue[index];
          // Automix analyses YouTube audio: a library file, or a track playing from a linked file, is outside it.
          if (!entry || sourceOf(entry.track) !== 'youtube' || playsFromFile(entry.track)) return null;
          return status === 'playing' ? queued(entry) : null;
        },
        next: () => {
          // The sleep timer stops at this song's end: nothing to blend into.
          if (stopAfterTrack) return null;
          const plan = planNext(true);
          if (plan?.kind !== 'index') return null;
          const entry = plan.queue[plan.index]!;
          // Only a YouTube pair blends under Automix (playback/source.ts mixPolicy); anything else is a hard cut.
          const current = usePlayer.getState().queue[usePlayer.getState().index];
          if (!current || mixPolicy(current.track, entry.track) !== 'automix' || playsFromFile(entry.track)) return null;
          // Prefer Music Only: a blend plans against the song, never the video.
          if (musicOnlyActive() && !musicOnlyAnswered.has(entry.track.videoId)) {
            void convertMusicOnly(plan.index);
            return null;
          }
          return queued(entry);
        },
        loadBack: async (videoId) => {
          const back = all[1 - active]!;
          back.gain = 1;
          applyVolumes();
          const entry = usePlayer.getState().queue.find((e) => e.track.videoId === videoId);
          try {
            const track = await back.engine.load(videoId, { autoplay: false, meta: entry ? metaOf(entry.track) : null, inParty: inParty() });
            mixLoaded = { videoId, track };
            return true;
          } catch (error) {
            if (!(error instanceof Error && error.name === 'SupersededError')) {
              trackLog.w(`automix couldn't load the next track: ${String(error)}`, videoId);
            }
            return false;
          }
        },
        handoff: automixHandoff,
        sungSpans,
        choice: (outgoing, incoming) => mixChoiceFor(outgoing, incoming),
        menuOpen: () => useMixChoice.getState().viewOpen,
        hold: (on) => {
          holding = on;
          usePlayer.setState(on ? { status: 'playing', mixing: true } : { mixing: false });
        },
        finished: () => {
          void all[1 - active]!.engine.stop().catch(() => {});
        },
      }),
      (snap) => usePlayer.setState({ automixState: snap }),
    );
    graph = built;
    applyVolumes();
    refreshDsp();
    if (import.meta.env.DEV) Object.assign(window, { __bcAutomix: built, __bcAnalyzer: analyzer });
    return built;
  });
  return graphPromise;
}

function queued(entry: QueueEntry) {
  return { videoId: entry.track.videoId, title: entry.track.title, artist: artistNames(entry.track) };
}

/** How long the loop mix waits for a song's lyrics before planning from the vocal mask alone. */
const LYRICS_WAIT_MS = 8000;

/**
 * Where a queued song is sung, from its synced lyrics (the same lookup, and
 * cache, as the lyrics panel). Null when it has no synced lyrics or they
 * don't arrive in time; the loop mix then falls back on the vocal mask.
 */
async function sungSpans(videoId: string) {
  const { queue } = usePlayer.getState();
  const track = queue.find((e) => e.track.videoId === videoId)?.track;
  if (!track) return null;
  const [{ lookupForSong }, { endMs, hasKnownEnd, isGap }, { sungSpansFromLines }] = await Promise.all([
    import('@/lyrics/favorite'),
    import('@/lyrics/model'),
    import('@/playback/automix'),
  ]);
  const found = await Promise.race([
    lookupForSong({
      videoId,
      title: track.title,
      artist: artistNames(track),
      durationMs: Math.round((track.durationSec ?? 0) * 1000),
      album: track.album?.name ?? null,
    }).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), LYRICS_WAIT_MS)),
  ]);
  if (!found?.synced) return null;
  return sungSpansFromLines(
    found.lines.map((l) => ({ timeMs: l.timeMs, endMs: hasKnownEnd(l) ? endMs(l) : null, blank: isGap(l) })),
  );
}

/** The blend's midpoint: the incoming track is the one playing now, as far as everything else knows. */
function automixHandoff() {
  if (!decks) return;
  const loaded = mixLoaded;
  mixLoaded = null;
  const plan = planNext(true);
  const entry = plan?.kind === 'index' ? plan.queue[plan.index] : undefined;
  if (!plan || plan.kind !== 'index' || !entry || !loaded || entry.track.videoId !== loaded.videoId) {
    trackLog.w('automix handoff found the queue moved; playing on', loaded?.videoId ?? null);
    graph?.dj.cancel();
    return;
  }
  active = 1 - active;
  usePlayer.setState((s) => ({ queue: plan.queue, index: plan.index, deck: s.deck + 1, status: 'playing' }));
  applyTrack(loaded.track, entry.track);
  afterTrackStarted();
  intent();
}

/**
 * The front deck's place in the Web Audio graph, for Karaoke's cut; builds the graph if
 * Automix never has. Null before the first play.
 */
export async function karaokeRoute() {
  const g = await ensureAutomix();
  if (!g || !decks) return null;
  void g.ctx.resume();
  return { ctx: g.ctx, deck: g.decks[active]!, audio: decks[active]!.audio };
}

// Karaoke's session (playback/karaoke) loads the first time it is turned on.
let stopKaraoke: (() => void) | null = null;
/** The song Karaoke was switched on for: it is a choice for one song, as on the phone. */
let karaokeSong: string | null = null;
useKaraoke.subscribe((state, before) => {
  if (state.on === before.on) return;
  karaokeSong = state.on ? (usePlayer.getState().nowPlaying?.videoId ?? null) : null;
  stopKaraoke?.();
  stopKaraoke = null;
  if (!state.on) return;
  void import('@/playback/karaoke/session').then(({ startKaraoke }) => {
    if (useKaraoke.getState().on && !stopKaraoke) stopKaraoke = startKaraoke();
  });
});

// ---- Audio DSP (state/audioDsp.ts): volume normalisation, the equaliser, skip silence ----

let silenceTimer = 0;
const silence = new SilenceSkipper();
let silenceTap: { analyser: AnalyserNode; data: Float32Array<ArrayBuffer> } | null = null;

/** Brings every deck and the graph in line with the audio settings; safe to call at any time. */
function refreshDsp() {
  const dsp = useAudioDsp.getState();
  // Normalisation: each deck's fixed gain from the figure of the track it holds.
  for (const deck of decks ?? []) deck.trim = loudnessGain(deck.loudnessDb, dsp.loudnessNormalization);
  applyVolumes();
  const exclusive = Boolean(decks?.[active]?.engine.isExclusiveActive());
  // The equaliser and skip silence need the Web Audio route; with both off (and no AutoMix) the elements play as they always did.
  const wantsGraph = !exclusive && decks !== null && (dsp.equalizerEnabled || dsp.skipSilence);
  const apply = (g: AutomixGraph) => {
    g.eq.apply(dsp.equalizerEnabled && !exclusive, equalizerCurve(dsp), dsp.equalizerBalance);
    syncSkipSilence(g);
  };
  if (graph) apply(graph);
  else if (wantsGraph) void ensureAutomix().then((g) => g && apply(g));
}

/** Skip silence: while the front deck has been quiet for a full second, play fast until sound returns. Never inside a blend. */
function syncSkipSilence(g: AutomixGraph) {
  const on = useAudioDsp.getState().skipSilence && !decks?.[active]?.engine.isExclusiveActive();
  if (!on) {
    window.clearInterval(silenceTimer);
    silenceTimer = 0;
    if (silenceTap) {
      for (const d of g.decks) d.gain.disconnect(silenceTap.analyser);
      silenceTap = null;
    }
    silence.reset();
    for (const d of decks ?? []) if (d.audio.playbackRate !== 1 && skipping.has(d)) (d.audio.playbackRate = 1, skipping.delete(d));
    return;
  }
  if (!silenceTap) {
    const analyser = g.ctx.createAnalyser();
    analyser.fftSize = 1024;
    // Before the faders: the level of the song itself, whatever the volume, mute and normalisation make of it.
    for (const d of g.decks) d.gain.connect(analyser);
    silenceTap = { analyser, data: new Float32Array(new ArrayBuffer(analyser.fftSize * 4)) };
  }
  if (silenceTimer) return;
  silenceTimer = window.setInterval(() => {
    const tap = silenceTap;
    const front = decks?.[active];
    if (!tap || !front) return;
    const st = usePlayer.getState();
    // Not while paused, not while a blend or crossfade has both decks sounding, and not past a deck that is not ours to speed.
    const blending = st.mixing || st.automixState?.state === 'scheduled' && graph !== null && graph.dj.mixing || (decks ?? []).some((d, n) => n !== active && d.gain > 0 && !d.audio.paused);
    if (st.status !== 'playing' || blending || front.audio.paused) {
      silence.reset();
      if (skipping.has(front)) (front.audio.playbackRate = 1, skipping.delete(front));
      return;
    }
    tap.analyser.getFloatTimeDomainData(tap.data);
    let peak = 0;
    for (const v of tap.data) peak = Math.max(peak, Math.abs(v));
    const rate = silence.update(peak, performance.now());
    if (rate !== 1) {
      front.audio.playbackRate = rate;
      skipping.add(front);
    } else if (skipping.has(front)) {
      front.audio.playbackRate = 1;
      skipping.delete(front);
    }
  }, 40);
}
const skipping = new WeakSet<Deck>();

useAudioDsp.subscribe(() => refreshDsp());

/** syncAutomix held the mix back until something plays. */
let automixDeferred = false;

/** Unmutes a deck that may have been prefetched silently and starts element playback. */
function playDeckAudio(audio: HTMLAudioElement): Promise<void> {
  audio.muted = false;
  return audio.play();
}

/** Starts or stops the mix loop to match the setting; the first start builds the graph. */
function syncAutomix() {
  const { automix, status } = usePlayer.getState();
  automixDeferred = false;
  // A party never mixes, as on the phone (CrossfadeController.mixingHeld): every
  // member would start the next track at a moment of their own.
  if (!automix || inParty() || decks?.[active]?.engine.isExclusiveActive()) {
    graph?.dj.stop();
    return;
  }
  // A live AudioContext opened while nothing plays (a startup restore) would open the output device early,
  // and with Bit-Perfect on hold it in shared mode; the mix starts with the first 'playing' instead (bindElement).
  if (status !== 'playing' && status !== 'buffering') {
    automixDeferred = true;
    graph?.dj.stop();
    return;
  }
  void ensureAutomix().then((g) => {
    const current = usePlayer.getState();
    if (!g || !current.automix || inParty() || (current.status !== 'playing' && current.status !== 'buffering')) return;
    void g.ctx.resume();
    g.dj.transitionBars = current.automixBars;
    g.dj.start();
  });
}

function extensionReady(): boolean {
  const detected = queryClient.getQueryData<DetectedExtension | null>(extensionQueryKey);
  return !!detected?.info.capabilities.includes('yt');
}

const artistNames = (track: Track) => track.artists.map((a) => a.name).join(', ');

/** What the engine needs to find a queued track on an addon, and the track itself for its file (a library file or a linked one). */
function metaOf(track: Track): TrackMeta {
  return {
    title: track.title,
    artist: artistNames(track),
    album: track.album?.name ?? null,
    durationSec: track.durationSec,
    artworkUrl: track.thumbnail,
    track,
  };
}

/**
 * A file on this device with no YouTube side (a library file, or a desktop download): it plays without the YouTube
 * extension, and nothing about it is looked up, converted or seeded on YouTube.
 */
const isDeviceFile = (videoId: string) => localRowIdOf(videoId) !== null || clipIdOf(videoId) !== null || videoId.startsWith('disk:');

/** Whether a YouTube track would play from a linked file now. Automix only mixes what plays from YouTube (web's playsFromFile). */
const playsFromFile = (track: Track) => !partyHooks?.inParty() && !!getLinkProbe()?.(track);

function hintOf(track: Track, aliasVideoIds?: string[]): NowPlaying {
  return {
    videoId: track.videoId,
    aliasVideoIds,
    title: track.title,
    artist: artistNames(track),
    artworkUrl: track.thumbnail,
    durationSec: track.durationSec ?? 0,
    streamInfo: null,
    stream: null,
    format: null,
    loudnessDb: null,
  };
}

// ---- Prefer Music Only --------------------------------------------------------------
//
// The phone's MusicOnlyPlayback: a music video plays as its catalogue song, and
// never starts as the video first. A row's watch-queue entry pairs the two cuts,
// so the song is one lookup away. The playing row and the next one are converted
// ahead of time, which lets crossfade and Automix plan against the song.

/** How long a row waits for its audio version before playing the video's own audio. */
const MUSIC_ONLY_TIMEOUT_MS = 15_000;

/** Videos already answered, so a crossfade waits for the answer instead of starting the video. */
const musicOnlyAnswered = new Set<string>();
const musicOnlyPending = new Map<string, Promise<void>>();

/** Off in a party, where everyone hears the one cut. */
function musicOnlyActive(): boolean {
  return usePlayer.getState().preferMusicOnly && !partyHooks?.inParty();
}

/** The catalogue cut of [videoId], through the same cached lookup the player menu uses. */
function musicOnlyCut(videoId: string): Promise<Track | null> {
  return Promise.race([
    queryClient.fetchQuery({
      queryKey: ['music', 'audio-version', videoId],
      queryFn: async () => (await import('@/data/music/api')).fetchAudioVersion(videoId),
      staleTime: Infinity,
      retry: 0,
    }),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), MUSIC_ONLY_TIMEOUT_MS)),
  ]).catch(() => null);
}

/**
 * Replaces queue[at] with its catalogue cut when it is a music video. A lookup
 * that finds nothing settles the row: it plays the video's own audio, without
 * the picture. Coalesced per video id, so a crossfade waiting on the answer
 * does not ask again on every tick.
 */
function convertMusicOnly(at: number): Promise<void> {
  if (!musicOnlyActive()) {
    console.warn('[music-only] inactive (setting off or in party)');
    return Promise.resolve();
  }
  const entry = usePlayer.getState().queue[at];
  // The listener's own file plays whichever cut the list has: another one could leave it without its file.
  if (!entry || playsFromFile(entry.track)) return Promise.resolve();
  if (musicOnlyAnswered.has(entry.track.videoId)) {
    console.warn('[music-only] already answered', entry.track.videoId);
    return Promise.resolve();
  }
  const videoId = entry.track.videoId;
  const running = musicOnlyPending.get(videoId);
  if (running) return running;
  const run = (async () => {
    try {
      const cut = await musicOnlyCut(videoId);
      if (!cut || cut.videoId === videoId) {
        musicOnlyAnswered.add(videoId);
        console.warn('[music-only] no audio version for', videoId);
        return;
      }
      if (!musicOnlyActive()) return;
      const current = usePlayer.getState();
      const now = current.queue[at];
      // The queue may have moved while the lookup ran; only replace the same row.
      if (!now || now.entryId !== entry.entryId || now.track.videoId !== videoId) return;
      const track: Track = {
        ...cut,
        index: now.track.index,
        plays: now.track.plays,
        thumbnail: cut.thumbnail ?? now.track.thumbnail,
      };
      const aliases = [...new Set([...(now.aliasVideoIds ?? []), videoId])];
      usePlayer.setState({ queue: current.queue.map((e, i) => (i === at ? { ...now, track, aliasVideoIds: aliases } : e)) });
      musicOnlyAnswered.add(videoId);
      musicOnlyAnswered.add(cut.videoId);
      console.warn('[music-only] converted', videoId, '->', cut.videoId, cut.title);
      trackLog.i(`music only: '${now.track.title}' plays as its catalogue song`, cut.videoId);
    } finally {
      musicOnlyPending.delete(videoId);
    }
  })();
  musicOnlyPending.set(videoId, run);
  return run;
}

/** Converts the row after the playing one, so a crossfade or blend can start the song, not the video. */
function convertNextMusicOnly(): void {
  if (!musicOnlyActive()) return;
  const { index } = usePlayer.getState();
  if (index >= 0) void convertMusicOnly(index + 1);
}

// ---- Listen Together's two doors (playback/PartySync.kt) ----------------------------
//
// Every user action reports an intent through [partyHooks]; that is how the
// party hears about it. What the party does to this player goes through
// [partyPlayer] instead, which reports nothing, so a correction can never
// come back around as a control.

export interface PartyHooks {
  /** The user did something to playback, or the queue moved on by itself. */
  onIntent(): void;
  /** True when a resume must wait for the party's scheduled start (partySync starts it). */
  shouldDeferPlay(): boolean;
  /** A listener in a host-locked party: play/pause is theirs alone. True when handled. */
  onLockedTransport(playing: boolean): boolean;
  /** In a party, AutoPlay is the party's: one elected member tops up the shared queue. */
  inParty(): boolean;
}

let partyHooks: PartyHooks | null = null;
export function setPartyHooks(hooks: PartyHooks | null): void {
  partyHooks = hooks;
}

/**
 * Joining or leaving a party: Crossfade and Automix hold while in one (each
 * track change is a straight cut) and pick up again after, as on the phone.
 * The user's settings are left as they are.
 */
export function syncPartyMixing(): void {
  syncAutomix();
}
const intent = () => partyHooks?.onIntent();

// ---- Auden Connect (connect/session.ts) ---------------------------------------------
//
// While a phone is the one playing and this computer its remote, a song picked
// here plays there: [remoteHooks] takes it before the local player does.

export interface RemoteHooks {
  /** A phone is the one playing: the store mirrors it, and its controls are sent there. */
  active(): boolean;
  /** True when the phone took it. */
  playTracks(tracks: Track[], startIndex: number): boolean;
  togglePlay(): void;
  next(): void;
  previous(): void;
  seek(seconds: number): void;
  jumpTo(index: number): void;
  setVolume(volume: number): void;
  cycleRepeat(): void;
  toggleShuffle(): void;
  playhead(): { sec: number; paused: boolean } | null;
  /**
   * This computer plays a phone's queue for it: the phone keeps the order it
   * came in, so Shuffle goes there and the new order comes back. True when
   * the phone took it.
   */
  shuffleForPhone(on: boolean): boolean;
}

/** Commands to the active Auden Connect device while this player mirrors its session. */
export interface MirrorHooks {
  togglePlay(): void;
  next(): void;
  previous(): void;
  seek(seconds: number): void;
  toggleShuffle(): void;
  cycleRepeat(): void;
  setVolume(volume: number): void;
  toggleMute(): void;
  jumpTo(index: number): void;
  playNext(tracks: Track[]): void;
  addToQueue(tracks: Track[]): void;
  removeAt(index: number): void;
  move(from: number, to: number): void;
  clearUpNext(): void;
  setAutoplay(on: boolean): void;
  setMood(id: string | null): void;
  load(tracks: Track[], index: number, source: QueueSource | null): boolean;
  leave(): void;
  playhead(): { sec: number; paused: boolean } | null;
}

export interface MirrorView {
  tracks: Track[];
  /** Where the queue comes from, and the section of each row when the other device says it. */
  source: QueueSource;
  tiers: QueueTier[] | null;
  index: number;
  playing: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
}

let remoteHooks: RemoteHooks | null = null;
let mirrorHooks: MirrorHooks | null = null;
let mirrorStash: Pick<Settings, 'volume' | 'muted' | 'shuffle' | 'repeat'> | null = null;
export function setRemoteHooks(hooks: RemoteHooks | null): void {
  remoteHooks = hooks;
}
export function setMirrorHooks(hooks: MirrorHooks | null): void {
  mirrorHooks = hooks;
}
/** AutoPlay's switch as another device has it: kept, and nothing added to the queue or taken from it. */
export function adoptAutoplay(autoplay: boolean): void {
  if (usePlayer.getState().autoplay === autoplay) return;
  usePlayer.setState({ autoplay });
  saveSettings(usePlayer.getState());
}
/** Chooses a kind of songs for AutoPlay (null: the plain radio), on whichever device is playing. */
export function chooseMood(id: MoodId | null): void {
  const m = mirrored();
  if (m) return m.setMood(id);
  useMoods.getState().setSelected(id);
  usePlayer.getState().refillAutoplayAnew();
}
export const isMirrored = (): boolean => usePlayer.getState().mirror;
const mirrored = (): MirrorHooks | null => (usePlayer.getState().mirror ? mirrorHooks : null);
/** The player shows (and drives) a phone's playback; this computer's own audio is paused underneath. */
export const isRemote = () => !!remoteHooks?.active() || isMirrored();
const remote = () => (remoteHooks?.active() ? remoteHooks : null);
const inParty = () => !!partyHooks?.inParty();

// ---- Store ------------------------------------------------------------------------

/** Each load gets a number; an answer for an older one is dropped. */
let loadToken = 0;
/** Canonical positions of the queue before shuffle, for turning it off again. */
let canonical: Map<string, number> | null = null;
/** What a DJ session found and turned off (djPlayer.start); null when no session holds them. */
let djHeld: Pick<Settings, 'shuffle' | 'repeat' | 'autoplay'> | null = null;
/** Snapshot of the queue before Start Radio replaced it, so cancelling radio restores the normal queue. */
let radioRestore: { queue: QueueEntry[]; index: number; canonical: Map<string, number> | null } | null = null;
let radioToken = 0;

export const usePlayer = create<PlayerState>()((set, get) => ({
  ...loadSettings(),
  queue: [],
  index: -1,
  nowPlaying: null,
  status: 'idle',
  error: null,
  deck: 0,
  prevPulse: 0,
  nextPulse: 0,
  automixState: null,
  mixing: false,
  radioActive: false,
  mirror: false,
  mirrorVolume: 1,
  exclusiveState: null,

  playTracks(tracks, startIndex, source) {
    if (!tracks.length) return;
    const m = mirrored();
    if (m) {
      if (m.load(tracks, startIndex, source ?? null)) return;
      m.leave();
    }
    if (remoteHooks?.playTracks(tracks, startIndex)) return;
    leaveDj();
    radioRestore = null;
    radioToken++;
    const { queue, index, shuffle } = get();
    const built = buildContextQueue(queue, index, tracks, startIndex, source);
    if (shuffle) {
      canonical = positions(built.timeline);
      set({ queue: shuffledStartingOrder(built.timeline, built.startIndex), radioActive: false });
      void startAt(0);
    } else {
      canonical = null;
      set({ queue: built.timeline, radioActive: false });
      void startAt(built.startIndex);
    }
    intent();
  },

  playTrack(track, source) {
    const m = mirrored();
    if (m) {
      if (m.load([track], 0, source ?? null)) return;
      m.leave();
    }
    if (remoteHooks?.playTracks([track], 0)) return;
    leaveDj();
    radioRestore = null;
    radioToken++;
    const { queue, index } = get();
    canonical = null;
    set({ queue: buildOneOffQueue(queue, index, track, source), radioActive: false });
    void startAt(0);
    intent();
  },

  async startRadio(track) {
    leaveDj();
    const source: QueueSource = { title: `${track.title} Radio`, type: 'radio', id: `RDAMVM${track.videoId}` };
    const before = get();
    const myRadioToken = ++radioToken;
    if (!before.radioActive && before.queue.length > 0 && before.index >= 0) {
      radioRestore = { queue: before.queue, index: before.index, canonical };
    }
    const alreadyPlaying = before.queue[before.index]?.track.videoId === track.videoId;
    if (alreadyPlaying) {
      // The song plays on; the rest of the queue is about to be its station.
      set({ queue: before.queue.slice(0, before.index + 1), radioActive: true });
    } else {
      canonical = null;
      set({ queue: [asEntry(track, 'context', source)], radioActive: true });
      void startAt(0);
    }
    intent();
    try {
      const { fetchRadio } = await import('@/data/music/api');
      const { candidates, seedIsVideo } = await fetchRadio(track.videoId);
      const now = get();
      // Cancelled or moved on while the station loaded: no longer wanted.
      if (myRadioToken !== radioToken || !now.radioActive || now.queue[now.index]?.track.videoId !== track.videoId) return;
      const extra = extendStation(
        now.queue.map((e) => e.track),
        candidates,
        RADIO_LENGTH,
        seedIsVideo && !musicOnlyActive(),
      );
      set({ queue: [...now.queue, ...extra.map((t) => asEntry(t, 'context', source))] });
      exhaustedSeeds.delete(track.videoId);
      trackLog.i(`radio: ${extra.length} tracks from ${track.title}`, track.videoId);
    } catch (error) {
      trackLog.w(`couldn't load the radio: ${String(error)}`, track.videoId);
      throw error;
    }
  },

  stopRadio() {
    radioToken++;
    const saved = radioRestore;
    radioRestore = null;
    const { queue, index, nowPlaying } = get();
    const current = queue[index] ?? null;

    if (saved && saved.queue.length > 0) {
      canonical = saved.canonical;
      const matchIdx = current
        ? saved.queue.findIndex((e) => e.entryId === current.entryId || e.track.videoId === current.track.videoId)
        : nowPlaying
          ? saved.queue.findIndex((e) => e.track.videoId === nowPlaying.videoId)
          : -1;
      if (matchIdx >= 0) {
        set({ queue: saved.queue, index: matchIdx, radioActive: false });
        intent();
        return;
      }
      if (current) {
        const tail = saved.queue.slice(saved.index + 1).filter((e) => e.entryId !== current.entryId);
        set({ queue: [current, ...tail], index: 0, radioActive: false });
        intent();
        return;
      }
    }

    const filtered = queue.filter((e, i) => i <= index || e.source?.type !== 'radio');
    set({ queue: filtered, radioActive: false });
    intent();
  },

  async playVideo(videoId, hint = {}) {
    get().playTrack(
      {
        videoId,
        title: hint.title ?? '',
        artists: hint.artist ? [{ name: hint.artist, id: null }] : [],
        album: null,
        durationSec: hint.durationSec ?? null,
        explicit: false,
        thumbnail: hint.artworkUrl ?? null,
        index: null,
        plays: null,
      },
      { title: 'Debug', type: 'other' },
    );
  },

  playNext(tracks, source = null) {
    const m = mirrored();
    if (m) return m.playNext(tracks);
    insertUser(tracks, source, true);
    intent();
  },

  addToQueue(tracks, source = null) {
    const m = mirrored();
    if (m) return m.addToQueue(tracks);
    insertUser(tracks, source, false);
    intent();
  },

  jumpTo(target) {
    const m = mirrored();
    if (m) return m.jumpTo(target);
    const r = remote();
    if (r) return r.jumpTo(target);
    const { queue, index } = get();
    if (target === index) return;
    const jumped = applyJump(queue, index, target);
    if (!jumped) return;
    set({ queue: jumped.timeline });
    void startAt(jumped.index);
    intent();
  },

  removeAt(at, silent) {
    const m = mirrored();
    if (m) return m.removeAt(at);
    const { queue, index } = get();
    if (at === index || at < 0 || at >= queue.length) return;
    const removed = removedEntries(queue, [at]);
    set({ queue: queue.filter((_, i) => i !== at), index: at < index ? index - 1 : index });
    if (!silent) offerUndo(translateUi('queue_undo.removed', { title: removed[0]!.entry.track.title }), removed);
    void refillAutoplay();
    intent();
  },

  move(from, to) {
    const m = mirrored();
    if (m) return m.move(from, to);
    const { queue, index } = get();
    if (from <= index || to <= index || from >= queue.length || to >= queue.length || from === to) return;
    const next = [...queue];
    const [entry] = next.splice(from, 1);
    next.splice(to, 0, entry!);
    set({ queue: next });
    intent();
  },

  clearUpNext() {
    const m = mirrored();
    if (m) return m.clearUpNext();
    const { queue, index } = get();
    const drop = new Set(upcomingUserQueueIndices(queue.map((e) => e.tier), index));
    if (!drop.size) return;
    const removed = removedEntries(queue, [...drop]);
    set({ queue: queue.filter((_, i) => !drop.has(i)) });
    offerUndo(translateUi('queue_undo.cleared'), removed);
    intent();
  },

  refillAutoplayAnew() {
    const { queue, index } = get();
    if (mirrored() || index < 0) return;
    set({ queue: queue.filter((e, i) => i <= index || e.tier !== 'autoplay') });
    autoplaySeed = null;
    useMoods.getState().setLoading(true);
    void (refilling ?? Promise.resolve())
      .then(() => refillAutoplay(true, true))
      .finally(() => useMoods.getState().setLoading(false));
    intent();
  },

  restoreEntries(removed) {
    const { queue, index } = get();
    if (index < 0 || mirrored()) return;
    set({ queue: restoredQueue(queue, index, removed) });
    intent();
  },

  next() {
    set((s) => ({ nextPulse: s.nextPulse + 1 }));
    const m = mirrored();
    if (m) return m.next();
    const r = remote();
    if (r) return r.next();
    void advance(false).then(intent);
  },

  previous() {
    set((s) => ({ prevPulse: s.prevPulse + 1 }));
    const m = mirrored();
    if (m) return m.previous();
    const r = remote();
    if (r) return r.previous();
    const { index, queue, repeat } = get();
    const sec = getPlayhead()?.sec ?? getAudio()?.currentTime ?? 0;
    if (sec > BACK_RESTARTS_AFTER_SEC) return get().seek(0);
    if (index > 0) void startAt(index - 1);
    else if (repeat === 'all' && queue.length > 1) void startAt(queue.length - 1);
    else return get().seek(0);
    intent();
  },

  togglePlay() {
    const m = mirrored();
    if (m) return m.togglePlay();
    const r = remote();
    if (r) return r.togglePlay();
    // A loop mix holds both elements paused: settle it onto a playing song first.
    if (graph?.dj.loopMixing) cancelCrossfade();
    const front = decks?.[active] ?? null;
    const audio = front?.audio ?? null;
    const exclusive = front?.engine.isExclusiveActive() ?? false;
    const { nowPlaying, status, index } = get();
    if (!nowPlaying) return;
    if (prefetching && prefetching.videoId === nowPlaying.videoId) {
      prefetching.startPlay = !prefetching.startPlay;
      usePlayer.setState({ status: prefetching.startPlay ? 'loading' : 'paused' });
      intent();
      return;
    }
    const paused = exclusive ? front!.engine.isPaused() : !audio || audio.paused;
    const resuming = paused || status === 'error';
    // A routed graph left suspended (no gesture when it was built) would play silence.
    if (resuming && !exclusive) void graph?.ctx.resume();
    // A listener in a party the host has locked: the press moves this device alone.
    if (partyHooks?.onLockedTransport(resuming)) return;
    if (!audio || status === 'error' || (restoredPositionSec !== null && prefetchedVideoId !== nowPlaying.videoId)) {
      // A stopped, restored, or failed track starts again from where it was.
      const fallbackStart = restoredPositionSec ?? audio?.currentTime ?? 0;
      void startAt(index, { startSec: audio && prefetchedVideoId === nowPlaying.videoId ? audio.currentTime : fallbackStart });
    } else if (exclusive && exclusiveMuteHold) {
      // Muted Bit-Perfect is already silent at the hardware: this press is a pause.
      exclusiveMuteHold = false;
      set({ status: 'paused' });
    } else if (paused) {
      if (!exclusive && prefetchedVideoId === nowPlaying.videoId && getCachedDesktopSettings()?.bitPerfectAudio) {
        prefetchedVideoId = null;
        void startAt(index, { startSec: audio.currentTime, autoplay: true });
      } else if (exclusive) {
        if (get().muted) exclusiveMuteHold = true;
        else void front!.engine.playControl();
        set({ status: 'playing' });
      } else {
        decks?.[active]?.engine.promotePrefetched();
        // In a party, a resume waits for the instant the server schedules for everyone.
        if (!partyHooks?.shouldDeferPlay()) {
          audio.muted = false;
          void audio.play().catch((e: unknown) => trackLog.w(`play() refused: ${String(e)}`));
        }
      }
    } else {
      cancelCrossfade();
      if (exclusive) {
        front!.engine.pauseControl();
        set({ status: 'paused' });
      } else {
        audio.pause();
      }
    }
    intent();
  },

  seek(seconds) {
    const m = mirrored();
    if (m) return m.seek(seconds);
    const r = remote();
    if (r) return r.seek(seconds);
    const front = decks?.[active] ?? null;
    const audio = front?.audio ?? null;
    const { nowPlaying } = get();
    if (!audio || !front || (prefetching && nowPlaying && prefetching.videoId === nowPlaying.videoId)) {
      if (!nowPlaying) return;
      const limit = nowPlaying.durationSec > 0 ? nowPlaying.durationSec : seconds;
      const clamped = Math.max(0, Math.min(seconds, limit));
      restoredPositionSec = clamped;
      if (prefetching) prefetching.seekToSec = clamped;
      usePlayer.setState((s) => ({ deck: s.deck + 1 }));
      return;
    }
    cancelCrossfade();
    const limit = front.engine.durationSec();
    const clamped = Math.max(0, limit > 0 ? Math.min(seconds, limit) : seconds);
    front.engine.seekControl(clamped);
    updatePositionState();
    for (const listener of userSeekListeners) listener();
    intent();
  },

  toggleShuffle() {
    const m = mirrored();
    if (m) return m.toggleShuffle();
    const r = remote();
    if (r) return r.toggleShuffle();
    if (remoteHooks?.shuffleForPhone(!get().shuffle)) {
      set({ shuffle: !get().shuffle });
      return;
    }
    const { queue, index, shuffle } = get();
    const head = queue.slice(0, index + 1);
    const upcoming = queue.slice(index + 1);
    if (!shuffle) {
      canonical = positions(queue);
      const order = shuffledUpcomingOrder(upcoming.map((e) => e.tier));
      set({ shuffle: true, queue: [...head, ...order.map((i) => upcoming[i]!)] });
    } else {
      // Back to the order the queue had, by section; tracks added since keep their place at the end.
      const known = canonical ?? new Map<string, number>();
      const restored = upcoming
        .map((entry, i) => ({ i, at: known.get(entry.entryId) ?? Number.MAX_SAFE_INTEGER - upcoming.length + i }))
        .sort((a, b) => a.at - b.at)
        .map((x) => x.i);
      const order = sectionedOrder(restored, upcoming.map((e) => e.tier));
      canonical = null;
      set({ shuffle: false, queue: [...head, ...order.map((i) => upcoming[i]!)] });
    }
    saveSettings(get());
  },

  setRepeat(repeat) {
    const r = remote();
    if (r) {
      // A phone is playing: it only takes "next mode", so step round to the one asked for.
      const order: RepeatMode[] = ['off', 'all', 'one'];
      const steps = (order.indexOf(repeat) - order.indexOf(get().repeat) + 3) % 3;
      for (let i = 0; i < steps; i++) r.cycleRepeat();
      return;
    }
    set({ repeat });
    saveSettings(get());
    if (repeat === 'off') void refillAutoplay(true);
  },

  cycleRepeat() {
    const m = mirrored();
    if (m) return m.cycleRepeat();
    const r = remote();
    if (r) return r.cycleRepeat();
    const repeat: RepeatMode = { off: 'all', all: 'one', one: 'off' }[get().repeat] as RepeatMode;
    get().setRepeat(repeat);
  },

  setAutoplay(autoplay) {
    const m = mirrored();
    if (m) {
      adoptAutoplay(autoplay);
      return m.setAutoplay(autoplay);
    }
    set({ autoplay });
    saveSettings(get());
    if (autoplay) void refillAutoplay(true);
    else {
      // Turning it off takes the radio out of what's to come.
      const { queue, index } = get();
      set({ queue: queue.filter((e, i) => i <= index || e.tier !== 'autoplay') });
    }
  },

  setVolume(volume) {
    const m = mirrored();
    if (m) return m.setVolume(Math.min(1, Math.max(0, volume)));
    const r = remote();
    if (r) return r.setVolume(Math.min(1, Math.max(0, volume)));
    set({ volume: Math.min(1, Math.max(0, volume)), muted: false });
    applyVolumes();
    saveSettings(get());
  },

  toggleMute() {
    const m = mirrored();
    if (m) return m.toggleMute();
    set({ muted: !get().muted });
    applyVolumes();
    saveSettings(get());
  },

  setCrossfade(crossfadeSec) {
    set({ crossfadeSec, automix: false });
    saveSettings(get());
    syncAutomix();
  },

  setAutomix(automix) {
    set({ automix, automixState: automix ? get().automixState : null });
    saveSettings(get());
    syncAutomix();
  },

  setAutomixBars(automixBars) {
    set({ automixBars });
    saveSettings(get());
    if (graph) graph.dj.transitionBars = automixBars;
  },


  setShowNerdStats(showNerdStats) {
    set({ showNerdStats });
    saveSettings(get());
  },

  setSyncSong(syncSong) {
    set({ syncSong });
    saveSettings(get());
  },

  setPreferMusicOnly(preferMusicOnly) {
    set({ preferMusicOnly });
    saveSettings(get());
    if (!preferMusicOnly) return;
    const { index, status } = get();
    if (index < 0) return;
    // A video already playing is swapped for its song, at the same position.
    const audio = getAudio();
    const swapping = !!audio && (status === 'playing' || status === 'paused' || status === 'buffering' || status === 'error');
    const startSec = audio?.currentTime ?? 0;
    const autoplay = status !== 'paused';
    const before = get().queue[index]?.track.videoId;
    void convertMusicOnly(index).then(() => {
      const state = get();
      if (!swapping || state.index !== index || state.queue[index]?.track.videoId === before) return;
      void startAt(index, { startSec, autoplay });
    });
    void convertMusicOnly(index + 1);
  },
}));

// For browser-driven tests, next to __bcAudio.
if (import.meta.env.DEV) {
  Object.assign(window, {
    __bcPlayer: usePlayer,
    // AutoMix's analysis self-test: expect BPM ≈ 123.93 and Camelot 8A.
    __automixSelfTest: () => import('@/playback/automix/analysis/selftest').then((m) => m.analysisSelfTest()),
    // Karaoke's perf gate: the mask's speed on a song, and its cut to listen to.
    __karaokeBench: (videoId: string) => import('@/playback/karaoke/bench').then((m) => m.karaokeBench(videoId)),
  });
}

function positions(queue: readonly QueueEntry[]): Map<string, number> {
  return new Map(queue.map((e, i) => [e.entryId, i]));
}

/** Returns entries in their pre-shuffle order, keeping entries added since the shuffle at the end. */
export function canonicalOrderOf(entries: readonly QueueEntry[]): QueueEntry[] {
  if (!canonical) return [...entries];
  return entries
    .map((entry, i) => ({ entry, at: canonical!.get(entry.entryId) ?? Number.MAX_SAFE_INTEGER - entries.length + i }))
    .sort((a, b) => a.at - b.at)
    .map(({ entry }) => entry);
}

/** Adopts another device's canonical video order so turning shuffle off restores the same queue. */
export function adoptShuffleOrder(order: readonly string[]): void {
  const { queue } = usePlayer.getState();
  const free = new Map<string, number[]>();
  order.forEach((id, i) => free.set(id, [...(free.get(id) ?? []), i]));
  canonical = new Map(queue.map((entry, i) => [entry.entryId, free.get(entry.track.videoId)?.shift() ?? order.length + i]));
}

function insertUser(tracks: Track[], source: QueueSource | null, isNext: boolean) {
  if (!tracks.length) return;
  const { queue, index } = usePlayer.getState();
  const entries = tracks.map((t) => asEntry(t, 'user', source));
  if (index < 0) {
    usePlayer.setState({ queue: entries });
    void startAt(0);
    return;
  }
  const at = userQueueInsertionIndex(queue, index, isNext);
  usePlayer.setState({ queue: [...queue.slice(0, at), ...entries, ...queue.slice(at)] });
}

// ---- Loading and moving through the queue -------------------------------------------

/** Loads queue[at] into the deck in front and plays it. `auto` marks a move the player made on its own. */
async function startAt(
  at: number,
  { startSec = 0, auto = false, autoplay = true, preserveDisplay = false } = {},
): Promise<void> {
  const state = usePlayer.getState();
  let entry = state.queue[at];
  if (!entry) return;
  restoredTrackActive = false;
  prefetching = null;
  prefetchedVideoId = null;
  restoredPositionSec = null;
  cancelNextPrefetch(false);
  cancelCrossfade();
  const token = ++loadToken;

  if (!extensionReady() && !isDeviceFile(entry.track.videoId) && !hasLocalDownload(entry.track.videoId) && !playsFromFile(entry.track)) {
    usePlayer.setState({
      index: at,
      nowPlaying: { ...hintOf(entry.track), title: entry.track.title || 'Can’t play this here yet' },
      status: 'error',
      error: 'YouTube playback needs the Auden extension.',
    });
    return;
  }

  const initialTrack = entry.track;
  const initialAliases = entry.aliasVideoIds;
  usePlayer.setState((s) => ({
    index: at,
    nowPlaying: preserveDisplay && s.nowPlaying ? s.nowPlaying : hintOf(initialTrack, initialAliases),
    status: 'loading',
    error: null,
  }));
  updateMediaSession(usePlayer.getState().nowPlaying);
  try {
    // Prefer Music Only: downloaded tracks play directly from disk without remote swaps.
    if (musicOnlyActive() && !hasLocalDownload(entry.track.videoId) && !isDeviceFile(entry.track.videoId)) {
      await convertMusicOnly(at);
      if (token !== loadToken) return;
      const converted = usePlayer.getState().queue[at];
      if (!converted) return;
      if (converted.track.videoId !== entry.track.videoId) {
        entry = converted;
        usePlayer.setState({ nowPlaying: hintOf(entry.track, entry.aliasVideoIds) });
        updateMediaSession(usePlayer.getState().nowPlaying);
      }
    }
    const all = await getDecks();
    const deck = all[active]!;
    all[1 - active]!.engine.stop().catch(() => {});
    deck.gain = 1;
    applyVolumes();
    const track = await deck.engine.load(entry.track.videoId, { startSec, autoplay, meta: metaOf(entry.track), inParty: inParty() });
    if (token !== loadToken) return;
    applyTrack(track, entry.track);
    if (deck.engine.isExclusiveActive()) usePlayer.setState({ status: autoplay ? 'playing' : 'paused' });
    else if (!autoplay) usePlayer.setState({ status: 'paused' });
    if (preserveDisplay || startSec > 0) {
      usePlayer.setState((s) => ({ deck: s.deck + 1 }));
      deck.audio.dispatchEvent(new Event('seeked'));
      updatePositionState();
      for (const listener of userSeekListeners) listener();
    }
    afterTrackStarted();
    convertNextMusicOnly();
    syncAutomix();
  } catch (error) {
    if (token !== loadToken || (error instanceof Error && error.name === 'SupersededError')) return;
    const message = error instanceof Error ? error.message : String(error);
    usePlayer.setState({ status: 'error', error: message });
    // A track the player reached on its own that can't play is skipped, as on the phone.
    if (auto && planNext(true)) {
      trackLog.w(`skipping: ${message}`, entry.track.videoId);
      setTimeout(() => {
        if (token === loadToken) void advance(true);
      }, 1500);
    }
  }
}

type NextPlan = { kind: 'repeat-one' } | { kind: 'index'; queue: QueueEntry[]; index: number };

/**
 * What comes after the playing track, without doing it. `auto` is a track
 * ending (repeat-one replays it); a Next tap moves on regardless.
 */
function planNext(auto: boolean): NextPlan | null {
  const { queue, index, repeat } = usePlayer.getState();
  if (auto && repeat === 'one') return { kind: 'repeat-one' };
  if (index + 1 < queue.length) return { kind: 'index', queue, index: index + 1 };
  if (repeat !== 'off' && queue.length) {
    // Round again: the hand-queued tracks have had their turn; the context repeats.
    const tiers = queue.map((e) => e.tier);
    const played = new Set(playedUserQueueIndices(tiers, index));
    const kept = queue.filter((e, i) => !played.has(i) && (e.tier !== 'user' || i > index));
    return kept.length ? { kind: 'index', queue: kept, index: 0 } : null;
  }
  return null;
}

async function advance(auto: boolean, autoplay = true): Promise<void> {
  let plan = planNext(auto);
  if (!plan && usePlayer.getState().autoplay) {
    await refillAutoplay(true);
    plan = planNext(auto);
  }
  if (!plan) {
    // The end: leave the last track loaded and paused, as a music app does.
    if (auto) usePlayer.setState({ status: 'paused' });
    return;
  }
  if (plan.kind === 'repeat-one') {
    restoredTrackActive = false;
    const front = decks?.[active];
    const audio = front?.audio;
    if (front?.engine.isExclusiveActive()) {
      front.engine.seekControl(0);
      if (autoplay) {
        void front.engine.playControl();
        usePlayer.setState({ status: 'playing' });
      } else {
        front.engine.pauseControl();
        usePlayer.setState({ status: 'paused' });
      }
    } else if (audio) {
      audio.currentTime = 0;
      if (autoplay) {
        audio.muted = false;
        void audio.play();
      } else usePlayer.setState({ status: 'paused' });
    }
    return;
  }
  if (autoplay && (await tryPromoteNextPrefetch(plan))) return;
  usePlayer.setState({ queue: plan.queue });
  await startAt(plan.index, { auto, autoplay });
}

/** Once a track is under way: prune hand-queued tracks already played, and top up AutoPlay. */
function afterTrackStarted() {
  const { queue, index } = usePlayer.getState();
  const played = new Set(playedUserQueueIndices(queue.map((e) => e.tier), index));
  if (played.size) {
    usePlayer.setState({
      queue: queue.filter((_, i) => !played.has(i)),
      index: index - [...played].filter((i) => i < index).length,
    });
  }
  void refillAutoplay();
  warmNextAddonSearch();
  scheduleNextPrefetch();
}

/** Asks the addons about the next track ahead of time, so it starts without waiting on their search. */
function warmNextAddonSearch() {
  const { queue, index } = usePlayer.getState();
  const next = queue[index + 1]?.track;
  if (!next || !next.title) return;
  void import('@/addons/resolve').then(({ warmAddonSearch }) => warmAddonSearch(metaOf(next)));
}

function clearPrefetchTimer() {
  if (nextPrefetchTimer !== null) {
    clearTimeout(nextPrefetchTimer);
    nextPrefetchTimer = null;
  }
}

function cancelNextPrefetch(stopBackDeck = true) {
  clearPrefetchTimer();
  nextPrefetchToken++;
  const had = nextPrefetch !== null;
  nextPrefetch = null;
  if (stopBackDeck && had && decks && !fade && !graph?.dj.mixing && !mixLoaded) {
    void decks[1 - active]!.engine.stop().catch(() => {});
  }
}

function currentPrefetchTarget() {
  const state = usePlayer.getState();
  return pickNextPrefetchEntry({
    status: state.status,
    automix: state.automix && !nextWithoutMix(),
    inParty: inParty(),
    stopAfterTrack: Boolean(stopAfterTrack),
    fadeActive: Boolean(fade),
    mixing: Boolean(graph?.dj.mixing || mixLoaded),
    nextPlan: planNext(true),
  });
}

function scheduleNextPrefetch() {
  clearPrefetchTimer();
  const target = currentPrefetchTarget();
  if (!target || !decks || (!extensionReady() && !isDeviceFile(target.entry.track.videoId) && !hasLocalDownload(target.entry.track.videoId) && !playsFromFile(target.entry.track))) return;
  if (nextPrefetch?.videoId === target.entry.track.videoId) return;
  nextPrefetchTimer = window.setTimeout(() => {
    nextPrefetchTimer = null;
    void runNextPrefetch();
  }, PREFETCH_GRACE_MS);
}

async function runNextPrefetch(): Promise<void> {
  let target = currentPrefetchTarget();
  if (!target || !decks || (!extensionReady() && !isDeviceFile(target.entry.track.videoId) && !hasLocalDownload(target.entry.track.videoId) && !playsFromFile(target.entry.track))) return;
  if (
    musicOnlyActive() &&
    !musicOnlyAnswered.has(target.entry.track.videoId) &&
    !hasLocalDownload(target.entry.track.videoId) &&
    !isDeviceFile(target.entry.track.videoId)
  ) {
    await convertMusicOnly(target.index);
    target = currentPrefetchTarget();
    if (!target || !decks || (!extensionReady() && !isDeviceFile(target.entry.track.videoId) && !hasLocalDownload(target.entry.track.videoId) && !playsFromFile(target.entry.track))) return;
  }
  const { entry } = target;
  const videoId = entry.track.videoId;
  if (nextPrefetch?.videoId === videoId) return;
  cancelNextPrefetch(true);

  const pToken = ++nextPrefetchToken;
  const back = decks[1 - active]!;
  back.gain = 1;
  applyVolumes();

  const promise = back.engine
    .load(videoId, {
      startSec: 0,
      autoplay: false,
      meta: metaOf(entry.track),
      inParty: inParty(),
      prefetch: true,
    })
    .then((track) => {
      if (!nextPrefetch || nextPrefetch.token !== pToken || decks?.[1 - active] !== back) return null;
      nextPrefetch.ready = true;
      nextPrefetch.track = track;
      trackLog.d('prefetched next track ready', videoId);
      return track;
    })
    .catch((error: unknown) => {
      if (nextPrefetch?.token === pToken) nextPrefetch = null;
      if (!(error instanceof Error && error.name === 'SupersededError')) {
        trackLog.d(`next-track prefetch skipped: ${String(error)}`, videoId);
      }
      return null;
    });

  nextPrefetch = { token: pToken, videoId, ready: false, track: null, promise };
}

function syncNextPrefetch() {
  const plan = planNext(true);
  const nextId = plan?.kind === 'index' ? (plan.queue[plan.index]?.track.videoId ?? null) : null;
  if (nextPrefetch && nextPrefetch.videoId !== nextId) {
    cancelNextPrefetch(true);
  }
  const target = currentPrefetchTarget();
  if (!target) {
    clearPrefetchTimer();
    if (nextPrefetch && !nextPrefetch.ready) cancelNextPrefetch(true);
    return;
  }
  if (nextPrefetch?.videoId === target.entry.track.videoId) return;
  scheduleNextPrefetch();
}

usePlayer.subscribe((state, prev) => {
  if (
    state.status !== prev.status ||
    state.index !== prev.index ||
    state.queue !== prev.queue ||
    state.repeat !== prev.repeat ||
    state.automix !== prev.automix ||
    state.preferMusicOnly !== prev.preferMusicOnly
  ) {
    syncNextPrefetch();
  }
});

async function tryPromoteNextPrefetch(plan: { kind: 'index'; queue: QueueEntry[]; index: number }): Promise<boolean> {
  restoredTrackActive = false;
  if (!decks || fade || graph?.dj.mixing || mixLoaded) return false;
  const entry = plan.queue[plan.index];
  if (!entry || !nextPrefetch || nextPrefetch.videoId !== entry.track.videoId) return false;

  const job = nextPrefetch;
  const token = ++loadToken;
  if (!job.ready) {
    usePlayer.setState({
      queue: plan.queue,
      index: plan.index,
      nowPlaying: hintOf(entry.track, entry.aliasVideoIds),
      status: 'loading',
      error: null,
    });
    updateMediaSession(usePlayer.getState().nowPlaying);
    const loaded = await job.promise;
    if (token !== loadToken) return true;
    if (!loaded || !decks || nextPrefetch !== job || !job.ready || !job.track) return false;
  }

  if (!job.track || !decks) return false;
  nextPrefetch = null;
  clearPrefetchTimer();
  const front = decks[active]!;
  const back = decks[1 - active]!;
  if (back.audio.currentTime > 0.05) back.audio.currentTime = 0;
  active = 1 - active;
  void front.engine.stop().catch(() => {});
  back.gain = 1;
  applyVolumes();
  if (!partyHooks?.shouldDeferPlay()) {
    void playDeckAudio(back.audio).catch((e: unknown) => trackLog.w(`play() refused: ${String(e)}`, entry.track.videoId));
  }
  back.engine.promotePrefetched();
  usePlayer.setState((s) => ({ queue: plan.queue, index: plan.index, deck: s.deck + 1, status: 'playing', error: null }));
  applyTrack(job.track, entry.track, entry.aliasVideoIds);
  afterTrackStarted();
  convertNextMusicOnly();
  syncAutomix();
  return true;
}

// ---- AutoPlay ---------------------------------------------------------------------

/**
 * How many AutoPlay tracks wait after the playing one (Autoplay.MAX_QUEUED_AUTOPLAY).
 * Topped back up on every track change, as on the phone: a suggestion that
 * starts playing is replaced by a new one at the end, rather than the whole
 * station arriving in one burst once the queue has run dry.
 */
const MAX_QUEUED_AUTOPLAY = 10;
/** How many songs "Start radio" queues (the phone's radio page). */
const RADIO_LENGTH = 25;
let refilling: Promise<void> | null = null;
/** The track the last top-up was seeded from, so one track isn't asked about twice. */
let autoplaySeed: string | null = null;
/** Seeds that gave nothing new, so the same empty radio isn't asked for again. */
const exhaustedSeeds = new Set<string>();

/** "Don't repeat suggestions" (PlaybackService.sessionSongHistory): every song played or suggested this session, kept to be left out of the next batch. */
const sessionSongHistory = new Map<string, Track>();

/**
 * [anySeed]: when the playing track's radio has nothing new left, seed from
 * the latest earlier track in the queue whose radio still might (the empty
 * queue watchdog, ensureAutoplay).
 */
function refillAutoplay(force = false, anySeed = false): Promise<void> {
  const { autoplay, repeat, queue, index } = usePlayer.getState();
  if (!autoplay || repeat !== 'off' || index < 0) return Promise.resolve();
  // A party's AutoPlay goes through the server (party/partySync.ts), never straight onto this queue.
  if (partyHooks?.inParty() || isMirrored() || remoteBlocked()) return Promise.resolve();
  const needed = MAX_QUEUED_AUTOPLAY - queue.slice(index + 1).filter((e) => e.tier === 'autoplay').length;
  if (needed <= 0) return Promise.resolve();
  // Seeded from the playing track (loadAutoplayForCurrentTrack), not the queue's tail.
  const playing = queue[index]?.track;
  // An addon or disk-only track has no YouTube radio: the latest YouTube track before it seeds instead.
  const seedable = (id: string) => !exhaustedSeeds.has(id) && !id.startsWith('src:') && !isDeviceFile(id);
  let seed = playing;
  if (seed && !seedable(seed.videoId) && (anySeed || seed.videoId.startsWith('src:') || isDeviceFile(seed.videoId))) {
    seed = queue
      .slice(0, index)
      .reverse()
      .find((e) => seedable(e.track.videoId))?.track;
  }
  const dontRepeat = useAudioDsp.getState().dontRepeatSuggestions;
  if (dontRepeat && playing) sessionSongHistory.set(playing.videoId, playing);
  const chip = useMoods.getState().selected;
  if (!playing || !seed || (!chip && exhaustedSeeds.has(seed.videoId))) return Promise.resolve();
  if (!force && autoplaySeed === seed.videoId) return Promise.resolve();
  autoplaySeed = seed.videoId;
  refilling ??= (async () => {
    try {
      const { candidates, seedIsVideo } = chip
        ? { candidates: (await songsFor(chip, seed, new Set(queue.map((e) => e.track.videoId)), needed)).map((track) => ({ track, isVideo: false })), seedIsVideo: false }
        : await (await import('@/data/music/api')).fetchRadio(seed.videoId);
      // The chip changed while this loaded: the newer call fills the queue.
      if (useMoods.getState().selected !== chip) return;
      const current = usePlayer.getState();
      const extra = extendStation(
        // With the setting on, what already played or was suggested counts as already in the queue (listed first: the queue's end seeds the artist caps).
        dontRepeat ? [...[...sessionSongHistory.values()].filter((h) => !current.queue.some((e) => e.track.videoId === h.videoId)), ...current.queue.map((e) => e.track)] : current.queue.map((e) => e.track),
        candidates,
        needed,
        // Music-only stations stay on catalogue cuts even when a video seeded them.
        seedIsVideo && !musicOnlyActive(),
      );
      if (!extra.length) {
        if (!chip) exhaustedSeeds.add(seed.videoId);
        return;
      }
      const source: QueueSource = { title: `${seed.title} Radio`, type: 'radio', id: `RDAMVM${seed.videoId}` };
      // Still on the same track? One that moved on gets its own top-up.
      if (current.queue[current.index]?.track.videoId !== playing.videoId || !current.autoplay) {
        autoplaySeed = null;
        return;
      }
      usePlayer.setState({ queue: [...current.queue, ...extra.map((t) => asEntry(t, 'autoplay', source))] });
      if (dontRepeat) for (const t of extra) sessionSongHistory.set(t.videoId, t);
      trackLog.i(`AutoPlay added ${extra.length} tracks from ${seed.title}'s radio`, seed.videoId);
    } catch (error) {
      trackLog.w(`AutoPlay couldn't load the radio: ${String(error)}`, seed.videoId);
      autoplaySeed = null;
    } finally {
      refilling = null;
    }
  })();
  return refilling;
}

/** How long a removal can be undone. */
const UNDO_MS = 6_000;

function offerUndo(message: string, removed: RemovedEntry[]) {
  if (partyHooks?.inParty()) return;
  toast(message, { label: translateUi('queue_undo.undo'), run: () => usePlayer.getState().restoreEntries(removed) }, UNDO_MS);
}

/** How often an empty AutoPlay is asked for again while a track plays. */
const EMPTY_RETRY_MS = 15_000;
let lastEmptyRetry = 0;

/**
 * The watchdog for an AutoPlay that is on but has nothing after the playing
 * track. A top-up runs only when a track starts, so a radio that failed to
 * load (a network blip, the extension not ready yet), one dropped because the
 * track changed while it loaded, or a seed whose radio had nothing new left
 * the queue empty until the music stopped. Called as the track plays.
 */
function ensureAutoplay() {
  const { autoplay, repeat, queue, index, status } = usePlayer.getState();
  if (!autoplay || repeat !== 'off' || index < 0 || status !== 'playing' || partyHooks?.inParty()) return;
  if (index + 1 < queue.length || refilling) return;
  // Only addon rows so far: no YouTube radio to ask for (refillAutoplay's seed).
  if (queue.slice(0, index + 1).every((e) => e.track.videoId.startsWith('src:'))) return;
  const now = Date.now();
  if (now - lastEmptyRetry < EMPTY_RETRY_MS) return;
  lastEmptyRetry = now;
  trackLog.i('AutoPlay is on but nothing is queued; asking for the radio again', queue[index]?.track.videoId ?? null);
  void refillAutoplay(true, true);
}

// ---- Crossfade ----------------------------------------------------------------------

/**
 * The fade is stepped by a timer, not requestAnimationFrame: Chrome stops
 * frames altogether in a background tab, or a window covered by another,
 * which is where music usually plays from. The new track then sat at volume
 * 0 under the old one's end, silent until the tab was looked at again.
 * Timers keep running there (at most a second apart), and each step works
 * the volumes out from the clock, so a late step only lands further along.
 */
const FADE_STEP_MS = 40;

let fade: { token: number; frame: number; pending: boolean } | null = null;

/**
 * Another transition was asked for (Settings, or the Automix overview): a mix nobody hears yet is planned again with it.
 * With none at all the next song is prefetched like without Automix, so it follows on without a gap.
 */
useMixChoice.subscribe((now, before) => {
  if (now.transition === before.transition && now.pair === before.pair) return;
  if (!graph?.dj.replan() || !usePlayer.getState().automix) return;
  if (nextWithoutMix() && mixLoaded) {
    mixLoaded = null;
    if (decks) void decks[1 - active]!.engine.stop().catch(() => {});
  }
  syncNextPrefetch();
});

/** Whether the next song simply starts when this one ends, by the listener's choice. */
function nextWithoutMix(): boolean {
  const { queue, index } = usePlayer.getState();
  const plan = planNext(true);
  const from = queue[index]?.track.videoId;
  const to = plan?.kind === 'index' ? plan.queue[plan.index]?.track.videoId : undefined;
  return !!from && !!to && mixChoiceFor(from, to) === 'NONE';
}

function cancelCrossfade() {
  // AutoMix's blend or preloaded next track goes the same way as a fade: the deck in front plays on.
  if (graph && (graph.dj.mixing || mixLoaded)) {
    mixLoaded = null;
    graph.dj.cancel();
    if (decks) void decks[1 - active]!.engine.stop().catch(() => {});
  } else graph?.dj.cancel();
  if (!fade) return;
  clearTimeout(fade.frame);
  const wasPending = fade.pending;
  fade = null;
  if (!decks) return;
  // Whichever deck isn't in front stops; the one in front plays on at full volume.
  void decks[1 - active]!.engine.stop().catch(() => {});
  decks[active]!.audio.muted = false;
  decks[active]!.gain = 1;
  applyVolumes();
  if (wasPending) loadToken++;
}

/** Called as the track in front plays: within the crossfade length of its end, start the next one underneath. */
function maybeCrossfade() {
  const state = usePlayer.getState();
  if (!decks || fade || stopAfterTrack || state.automix || !state.crossfadeSec || state.status !== 'playing') return;
  // Karaoke cuts the front deck only, so tracks change with a straight cut while it is on.
  if (useKaraoke.getState().on) return;
  // So does a party: the next track starts when the party says, for everyone at once.
  if (inParty()) return;
  const front = decks[active]!;
  if (front.engine.isExclusiveActive()) return;
  const remaining = front.audio.duration - front.audio.currentTime;
  if (!Number.isFinite(remaining) || remaining > state.crossfadeSec || remaining < 1) return;
  const plan = planNext(true);
  if (!plan || plan.kind !== 'index') return;

  const entry = plan.queue[plan.index]!;
  // Prefer Music Only: downloaded tracks play directly from disk without remote swaps.
  if (
    musicOnlyActive() &&
    !musicOnlyAnswered.has(entry.track.videoId) &&
    !hasLocalDownload(entry.track.videoId) &&
    !isDeviceFile(entry.track.videoId)
  ) {
    void convertMusicOnly(plan.index);
    return;
  }

  const back = decks[1 - active]!;
  const token = ++loadToken;
  fade = { token, frame: 0, pending: true };
  back.gain = 0;
  applyVolumes();

  const matchingPrefetch = nextPrefetch && nextPrefetch.videoId === entry.track.videoId ? nextPrefetch : null;
  if (matchingPrefetch) {
    nextPrefetch = null;
    clearPrefetchTimer();
  } else {
    cancelNextPrefetch(false);
  }
  trackLog.i(`crossfading into the next track over ${Math.round(remaining)}s`, entry.track.videoId);

  const loadFadeTrack = matchingPrefetch
    ? (matchingPrefetch.ready && matchingPrefetch.track
        ? Promise.resolve(matchingPrefetch.track)
        : matchingPrefetch.promise
      ).then((track) => {
        if (track) {
          if (back.audio.currentTime > 0.05) back.audio.currentTime = 0;
          if (back.audio.paused && !partyHooks?.shouldDeferPlay()) {
            void playDeckAudio(back.audio).catch((e: unknown) => trackLog.w(`play() refused: ${String(e)}`, entry.track.videoId));
          }
          back.engine.promotePrefetched();
          return track;
        }
        return back.engine.load(entry.track.videoId, { autoplay: true, meta: metaOf(entry.track), inParty: inParty() });
      })
    : back.engine.load(entry.track.videoId, { autoplay: true, meta: metaOf(entry.track), inParty: inParty() });

  loadFadeTrack
    .then((track) => {
      if (!fade || fade.token !== token || !decks) return;
      fade.pending = false;
      const from = front;
      const to = back;
      // The new track is the one playing now, as far as everything else knows.
      active = 1 - active;
      usePlayer.setState((s) => ({ queue: plan.queue, index: plan.index, deck: s.deck + 1, status: 'playing' }));
      applyTrack(track, entry.track);
      afterTrackStarted();

      const length = Math.max(0.5, Math.min(from.audio.duration - from.audio.currentTime, usePlayer.getState().crossfadeSec)) * 1000;
      const started = performance.now();
      const step = () => {
        if (!fade || fade.token !== token) return;
        const t = Math.min(1, (performance.now() - started) / length);
        // Equal-power: the sum stays level through the middle.
        from.gain = Math.cos((t * Math.PI) / 2);
        to.gain = Math.sin((t * Math.PI) / 2);
        applyVolumes();
        if (t < 1 && !from.audio.ended) fade.frame = window.setTimeout(step, FADE_STEP_MS);
        else {
          fade = null;
          to.gain = 1;
          from.gain = 1;
          void from.engine.stop().catch(() => {});
          applyVolumes();
        }
      };
      step();
    })
    .catch((error: unknown) => {
      if (!fade || fade.token !== token) return;
      trackLog.w(`crossfade load failed: ${String(error)}; the next track starts when this one ends`, entry.track.videoId);
      fade = null;
      back.gain = 1;
      void back.engine.stop().catch(() => {});
      applyVolumes();
      // If the track in front already ended while this loaded, move on now.
      if (front.audio.ended) void advance(true);
    });
}

// ---- Convert to Audio / Video ----------------------------------------------------------

/** How long the two cuts overlap when one replaces the other (the phone's smoothSwapCurrentTrackVersion). */
const VERSION_FADE_MS = 1000;

/**
 * Convert to Audio / Convert to Video: the song in front swapped for its other
 * cut, landing on the same moment by YouTube's own time map where it pairs the
 * two (playback/versionSwitch.ts). The other cut loads on the spare deck while
 * this one plays on, then the two crossfade, so the switch has no gap. The
 * queue entry keeps its place and id; only its track changes.
 *
 * Not in a Listen Together party (which cut to hear is a local choice, and the
 * party plays one track for everyone), and not while a crossfade or Automix
 * blend is using the spare deck.
 */
export async function convertVersion(): Promise<void> {
  const { queue, index } = usePlayer.getState();
  const entry = queue[index];
  if (!entry || !decks || inParty() || entry.track.videoId.startsWith('src:')) return;
  const { otherVersionOf, markMissing, useVersionSwitch } = await import('@/playback/versionSwitch');
  if (useVersionSwitch.getState().switching) return;
  const stillHere = () => usePlayer.getState().queue[usePlayer.getState().index]?.entryId === entry.entryId;
  useVersionSwitch.setState({ switching: entry.track.videoId });
  try {
    const other = await otherVersionOf(entry.track);
    if (!stillHere()) return;
    if (!other) {
      markMissing(entry.track.videoId);
      return;
    }
    await swapVersion(entry, other.track, other.map, other.isVideo);
  } catch (error) {
    trackLog.w(`version switch failed: ${error instanceof Error ? error.message : String(error)}`, entry.track.videoId);
  } finally {
    useVersionSwitch.setState({ switching: null });
  }
}

async function swapVersion(entry: QueueEntry, target: Track, map: { map(ms: number): number } | null, targetIsVideo: boolean) {
  if (!decks) return;
  if (fade || graph?.dj.mixing || mixLoaded) {
    trackLog.d('version switch skipped: a blend is using the other deck', entry.track.videoId);
    return;
  }
  const front = decks[active]!;
  const back = decks[1 - active]!;
  cancelNextPrefetch(false);
  const wasPlaying = !front.audio.paused;
  // Without YouTube's time map, the phone's smart alignment measures the shift between the two cuts (VersionAudioAligner).
  let measuredMs = 0;
  if (!map && useAudioDsp.getState().smartVersionAlignment) {
    const { measureVersionOffsetMs } = await import('@/playback/versionAlign');
    measuredMs = (await measureVersionOffsetMs(entry.track.videoId, target.videoId)) ?? 0;
    if (!decks || fade || graph?.dj.mixing || mixLoaded) return;
  }
  // Where this moment of the playing cut is in the other one.
  const landing = () => {
    const sec = getPlayhead()?.sec ?? front.audio.currentTime;
    return Math.max(0, map ? map.map(sec * 1000) / 1000 : sec + measuredMs / 1000);
  };
  const startSec = landing();
  trackLog.i(
    `converting to ${targetIsVideo ? 'video' : 'audio'} ${target.videoId}: ${front.audio.currentTime.toFixed(1)}s -> ${startSec.toFixed(1)}s${map ? " by YouTube's time map" : ''}`,
    entry.track.videoId,
  );
  const token = ++loadToken;
  fade = { token, frame: 0, pending: true };
  back.gain = 0;
  applyVolumes();
  let track: LoadedTrack;
  try {
    // A music video is heard for its own audio, so no addon stands in for it.
    track = await back.engine.load(target.videoId, { startSec, autoplay: wasPlaying, meta: metaOf(target), isVideo: targetIsVideo });
  } catch (error) {
    if (fade?.token === token) {
      fade = null;
      back.gain = 1;
      void back.engine.stop().catch(() => {});
      applyVolumes();
    }
    throw error;
  }
  if (!fade || fade.token !== token || !decks) return;
  // This cut played on while that one loaded: land on where it is now.
  if (wasPlaying) back.audio.currentTime = landing();
  fade.pending = false;
  const from = front;
  const to = back;
  active = 1 - active;
  usePlayer.setState((s) => ({
    queue: s.queue.map((e) =>
      e.entryId === entry.entryId
        ? { ...e, track: target, aliasVideoIds: [...new Set([...(e.aliasVideoIds ?? []), entry.track.videoId])] }
        : e,
    ),
    deck: s.deck + 1,
    status: wasPlaying ? 'playing' : 'paused',
  }));
  const updatedEntry = usePlayer.getState().queue.find((e) => e.entryId === entry.entryId);
  applyTrack(track, target, updatedEntry?.aliasVideoIds);
  syncAutomix();

  const finish = () => {
    fade = null;
    to.gain = 1;
    from.gain = 1;
    void from.engine.stop().catch(() => {});
    applyVolumes();
    syncNextPrefetch();
  };
  if (!wasPlaying) return finish();
  const started = performance.now();
  const step = () => {
    if (!fade || fade.token !== token) return;
    const t = Math.min(1, (performance.now() - started) / VERSION_FADE_MS);
    from.gain = Math.cos((t * Math.PI) / 2);
    to.gain = Math.sin((t * Math.PI) / 2);
    applyVolumes();
    if (t < 1) fade.frame = window.setTimeout(step, FADE_STEP_MS);
    else finish();
  };
  step();
}

// ---- Seamless Source Upgrade Merger (Equal-Power Crossfade) ---------------------------

/** Transition duration T (in seconds) for merging a normal source into an upgraded lossless source. */
const SOURCE_MERGE_DURATION_SEC = 0.75;
const MERGE_STEP_MS = 16;

function waitForAudioSeek(audio: HTMLAudioElement, targetSec: number, timeoutMs = 2500): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      audio.removeEventListener('seeked', finish);
      audio.removeEventListener('canplay', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    audio.addEventListener('seeked', finish, { once: true });
    audio.currentTime = Math.max(0, targetSec);
    if (!audio.seeking && audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) finish();
  });
}

async function swapSourceUpgrade(
  fromDeck: Deck,
  videoId: string,
  meta: TrackMeta,
  stream: ResolvedAddonStream,
): Promise<SourceMergeResult> {
  if (!decks || decks[active] !== fromDeck || fade || graph?.dj.mixing || mixLoaded) {
    return 'unavailable';
  }
  const front = fromDeck;
  const back = decks[1 - active]!;
  cancelNextPrefetch(false);
  const token = ++loadToken;
  fade = { token, frame: 0, pending: true };
  back.gain = 0;
  applyVolumes();

  const initialAt = front.audio.currentTime;
  trackLog.i(`merging ${summary(stream.format)} from ${stream.sourceName} via equal-power crossfade at ${initialAt.toFixed(1)}s`, videoId);

  let track: LoadedTrack;
  try {
    track = await back.engine.loadAddonStream(videoId, stream, meta, initialAt, false);
  } catch (error) {
    if (fade?.token === token) {
      fade = null;
      back.gain = 1;
      void back.engine.stop().catch(() => {});
      applyVolumes();
      return 'failed';
    }
    trackLog.d(`source merge aborted during load (${String(error)})`, videoId);
    return 'cancelled';
  }

  if (!fade || fade.token !== token || !decks || decks[active] !== front) {
    back.gain = 1;
    void back.engine.stop().catch(() => {});
    applyVolumes();
    return 'cancelled';
  }

  const wasPlaying = !front.audio.paused;
  // Re-align the newly buffered lossless deck to the normal deck's live playhead before fading.
  const driftSec = Math.abs(back.audio.currentTime - front.audio.currentTime);
  if (driftSec > 0.04) {
    await waitForAudioSeek(back.audio, front.audio.currentTime);
  }

  if (!fade || fade.token !== token || !decks || decks[active] !== front) {
    back.gain = 1;
    void back.engine.stop().catch(() => {});
    applyVolumes();
    return 'cancelled';
  }

  const stillPlaying = !front.audio.paused;
  if (stillPlaying) {
    try {
      back.audio.muted = false;
      await back.audio.play();
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        trackLog.w('autoplay was blocked by the browser during source merge', videoId);
      } else {
        if (fade?.token === token) {
          fade = null;
          back.gain = 1;
          void back.engine.stop().catch(() => {});
          applyVolumes();
          return 'failed';
        }
        return 'cancelled';
      }
    }
    const postPlayDrift = Math.abs(back.audio.currentTime - front.audio.currentTime);
    if (postPlayDrift > 0.045) {
      back.audio.currentTime = Math.max(0, front.audio.currentTime);
    }
  } else {
    back.audio.muted = false;
  }

  fade.pending = false;
  const from = front;
  const to = back;
  active = 1 - active;
  const { queue, index } = usePlayer.getState();
  const entry = queue[index];
  usePlayer.setState((s) => ({ deck: s.deck + 1, status: stillPlaying ? 'playing' : 'paused' }));
  applyTrack(track, entry?.track.videoId === track.videoId ? entry.track : undefined);

  const finish = () => {
    fade = null;
    to.gain = 1;
    from.gain = 1;
    void from.engine.stop().catch(() => {});
    applyVolumes();
    syncNextPrefetch();
  };

  if (!stillPlaying || !wasPlaying) {
    finish();
    return 'merged';
  }

  const t0 = to.audio.currentTime;
  const wallStarted = performance.now();
  const maxWallMs = (SOURCE_MERGE_DURATION_SEC + 2) * 1000;

  const step = () => {
    if (!fade || fade.token !== token) return;
    const { u, gainA, gainB } = equalPowerCrossfade(to.audio.currentTime, t0, SOURCE_MERGE_DURATION_SEC);
    from.gain = gainA;
    to.gain = gainB;
    applyVolumes();
    if (u < 1 && !from.audio.ended && performance.now() - wallStarted < maxWallMs) {
      fade.frame = window.setTimeout(step, MERGE_STEP_MS);
    } else {
      finish();
    }
  };
  step();
  return 'merged';
}

function applyTrack(track: LoadedTrack, from?: Track, aliasVideoIds?: string[]) {
  const activeEntry = usePlayer.getState().queue[usePlayer.getState().index];
  const resolvedAliases = aliasVideoIds ?? (activeEntry?.track.videoId === track.videoId ? activeEntry.aliasVideoIds : undefined);
  const nowPlaying: NowPlaying = {
    videoId: track.videoId,
    aliasVideoIds: resolvedAliases,
    // YouTube Music metadata (from the queue) beats the video's own title.
    title: from?.title || track.title,
    // Auto-generated YouTube channels are named "Artist - Topic".
    artist: (from && artistNames(from)) || track.author.replace(/ - Topic$/, ''),
    artworkUrl: from?.thumbnail ?? track.thumbnails[0]?.url ?? null,
    durationSec: track.durationSec || from?.durationSec || 0,
    streamInfo: `${track.format} via ${track.client}`,
    stream: { ...track.stream, client: track.client },
    format: track.format,
    loudnessDb: track.loudnessDb,
  };
  usePlayer.setState({ nowPlaying, error: null });
  updateMediaSession(nowPlaying);
  followVideo();
}

let videoFollowRequest = 0;
let followedVideoDeck: typeof import('@/playback/youtube/videoDeck') | null = null;
let videoIsFollowing = false;

/** A music video's picture follows the deck in front (playback/youtube/videoDeck.ts, loaded with the engine). */
function followVideo() {
  const deck = decks?.[active];
  if (!deck || isMirrored()) return;
  const request = ++videoFollowRequest;
  void import('@/playback/youtube/videoDeck').then((m) => {
    if (request !== videoFollowRequest || isMirrored()) return;
    followedVideoDeck = m;
    videoIsFollowing = true;
    m.followVideo(deck.engine, deck.audio);
  });
}

const endedListeners = new Set<() => void>();
/** Called when the track in front plays to its end, before the queue moves on; a repeat-one loop included. */
export function onTrackEnded(listener: () => void): () => void {
  endedListeners.add(listener);
  return () => endedListeners.delete(listener);
}

const userSeekListeners = new Set<() => void>();
/** Called when the user seeks while an audio element is already loaded (even when paused). */
export function onUserSeek(listener: () => void): () => void {
  userSeekListeners.add(listener);
  return () => userSeekListeners.delete(listener);
}

function handleFrontEnded() {
  restoredTrackActive = false;
  endedListeners.forEach((listener) => listener());
  // The sleep timer's "After this song": the next one is loaded, paused.
  if (stopAfterTrack) {
    const done = stopAfterTrack;
    stopAfterTrack = null;
    if (fade?.pending) cancelCrossfade();
    void advance(true, false).then(done);
    return;
  }
  // The track ran out before the crossfade's next one could start: give up
  // on the fade and play the next track here.
  if (fade?.pending) cancelCrossfade();
  // AutoMix's outgoing track ran out before the blend's midpoint (a stall): the incoming one is already playing.
  if (graph?.dj.forceHandoff()) return;
  // The queue moving on by itself is the user's intent, as far as a party is concerned.
  void advance(true).then(intent);
}

let exclusiveBound = false;
let lastExclusiveEndedKey: string | null = null;

function bindExclusiveEvents() {
  if (exclusiveBound || !desktop?.exclusiveAudio?.onStateChange) return;
  exclusiveBound = true;
  desktop.exclusiveAudio.onStateChange((st) => {
    usePlayer.setState({ exclusiveState: st });
    const front = decks?.[active] ?? null;
    if (front?.engine.isExclusiveActive()) {
      front.engine.syncExclusiveSnapshot(st);
      if (st.deviceLost) {
        const atSec = front.engine.currentTimeSec();
        exclusiveMuteHold = false;
        front.engine.clearExclusiveSession(true);
        toast(translateUi('ui.external_dac_disconnected_switched_to_sy'));
        void rebindAudioOutputMode(atSec);
        return;
      }
      if (st.ended) {
        const key = `${usePlayer.getState().deck}:${usePlayer.getState().nowPlaying?.videoId ?? ''}`;
        if (lastExclusiveEndedKey !== key) {
          lastExclusiveEndedKey = key;
          front.engine.clearExclusiveSession(true);
          handleFrontEnded();
        }
        return;
      }
      lastExclusiveEndedKey = null;
      const nextStatus: PlayerStatus = st.paused && !exclusiveMuteHold ? 'paused' : 'playing';
      if (!holding && !prefetching && !front.engine.isLoading() && usePlayer.getState().status !== nextStatus) {
        usePlayer.setState({ status: nextStatus });
      }
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = st.paused ? 'paused' : 'playing';
      }
      updatePositionState();
      ensureAutoplay();
    }
  });

  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
    let deviceChangeTimer: ReturnType<typeof setTimeout> | null = null;
    navigator.mediaDevices.addEventListener('devicechange', () => {
      if (deviceChangeTimer) clearTimeout(deviceChangeTimer);
      deviceChangeTimer = setTimeout(() => {
        deviceChangeTimer = null;
        void (async () => {
          void queryClient.invalidateQueries({ queryKey: exclusiveDevicesKey });
          const settings = getCachedDesktopSettings();
          if (!settings?.bitPerfectAudio || !desktop?.exclusiveAudio) return;
          const { status, nowPlaying } = usePlayer.getState();
          const front = decks?.[active];
          if (!nowPlaying || status === 'idle' || front?.engine.isLoading()) return;
          const devices = await desktop.exclusiveAudio.listDevices().catch(() => []);
          const currentState = usePlayer.getState().exclusiveState;
          const reqId = settings.bitPerfectDeviceId?.trim() || null;
          const eligible = devices.filter(isBitPerfectEligibleDevice);
          const target = reqId
            ? eligible.find((d) => d.id === reqId) ?? null
            : eligible.find((d) => d.isDefault) ??
              eligible.find((d) => /usb/i.test(d.enumerator)) ??
              eligible[0] ??
              null;

          const activeId = currentState?.active ? currentState.deviceId : null;
          if ((target?.id ?? null) !== activeId && (front?.engine.isExclusiveActive() || target !== null)) {
            await rebindAudioOutputMode();
          }
        })();
      }, 600);
    });
  }
}

/** Re-loads the active track cleanly so changes to Bit-Perfect settings take effect immediately at the current position. */
export async function rebindAudioOutputMode(atSecOverride?: number): Promise<void> {
  const { index, nowPlaying, status } = usePlayer.getState();
  if (!nowPlaying || index < 0 || status === 'idle') {
    await desktop?.exclusiveAudio?.stop().catch(() => {});
    return;
  }
  const front = decks?.[active];
  const atSec = atSecOverride ?? front?.engine.currentTimeSec() ?? getPlayhead()?.sec ?? 0;
  const shouldPlay = status === 'playing' || status === 'buffering';
  await startAt(index, { startSec: atSec, autoplay: shouldPlay, preserveDisplay: true });
}

/** The elements' own events are the source of truth for play state; only the deck in front speaks. */
function bindElement(deck: Deck, n: number) {
  const element = deck.audio;
  const inFront = () => active === n;
  const set = (status: PlayerStatus) => {
    if (!inFront() || holding || deck.engine.isExclusiveActive()) return;
    if (prefetching && !prefetching.startPlay) return;
    if (usePlayer.getState().status === 'error' && status !== 'playing') return;
    usePlayer.setState({ status });
    if (status === 'playing') syncAutomix();
  };
  element.addEventListener('playing', () => {
    set('playing');
    if (inFront() && automixDeferred) syncAutomix();
  });
  element.addEventListener('pause', () => {
    if (!element.ended) set('paused');
  });
  element.addEventListener('waiting', () => set('buffering'));
  element.addEventListener('ended', () => {
    if (!inFront() || holding || deck.engine.isExclusiveActive()) return;
    handleFrontEnded();
  });
  element.addEventListener('timeupdate', () => {
    if (!inFront()) return;
    maybeCrossfade();
    ensureAutoplay();
  });
  for (const event of ['durationchange', 'ratechange', 'seeked'] as const) {
    element.addEventListener(event, () => {
      if (inFront()) updatePositionState();
    });
  }
  element.addEventListener('play', () => {
    if (inFront() && 'mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
  });
  element.addEventListener('pause', () => {
    if (inFront() && 'mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
  });
}

// ---- Media Session (prompt §5.2 step 6) ---------------------------------------------

let handlersBound = false;

function updateMediaSession(track: NowPlaying | null) {
  if (!('mediaSession' in navigator)) return;
  const session = navigator.mediaSession;
  if (!track) {
    session.metadata = null;
    return;
  }
  session.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist,
    artwork: track.artworkUrl
      ? [96, 256, 512].map((px) => ({ src: artworkAtPixels(track.artworkUrl!, px), sizes: `${px}x${px}` }))
      : [],
  });

  if (handlersBound) return;
  handlersBound = true;
  const handle = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      session.setActionHandler(action, handler);
    } catch {
      // Not every browser knows every action.
    }
  };
  const player = () => usePlayer.getState();
  // Through the store, so a party hears about them like any other press.
  // A loop mix holds the elements paused while it plays: that's playing, for the keys.
  const sounding = () =>
    graph?.dj.loopMixing ||
    (decks?.[active]?.engine.isExclusiveActive() ? !decks[active]!.engine.isPaused() : getAudio()?.paused === false);
  handle('play', () => !sounding() && player().togglePlay());
  handle('pause', () => sounding() && player().togglePlay());
  handle('seekto', (details) => {
    if (details.seekTime !== undefined) player().seek(details.seekTime);
  });
  handle('seekbackward', (details) => player().seek((getPlayhead()?.sec ?? 0) - (details.seekOffset ?? 10)));
  handle('seekforward', (details) => player().seek((getPlayhead()?.sec ?? 0) + (details.seekOffset ?? 10)));
  handle('previoustrack', () => player().previous());
  handle('nexttrack', () => player().next());
}

function updatePositionState() {
  const front = decks?.[active] ?? null;
  const audio = front?.audio ?? null;
  if (!front || !('mediaSession' in navigator)) return;
  const duration = front.engine.durationSec();
  if (!Number.isFinite(duration) || duration <= 0) return;
  const position = front.engine.currentTimeSec();
  const rate = front.engine.isExclusiveActive() ? 1 : audio?.playbackRate || 1;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: rate,
      position: Math.min(position, duration),
    });
  } catch {
    // Position past duration during a seek; the next event corrects it.
  }
}

// ---- The DJ's door (auden/dj): its own queue, with shuffle, repeat and AutoPlay held off ----
//
// The DJ's order is the whole point (dev/auden/dj/DjSession.kt): shuffle would
// move its lines away from their songs, repeat would replay them, AutoPlay
// would fill in ahead of the sets it appends. They go off for the session and
// come back as they were when it ends: on a Stop (djPlayer.restore), or when
// the listener plays something else (playTracks, playTrack, playVideo, a
// party's queue), which tells the session first (onBeforeNewContext). Its
// calls report no intent: the DJ never runs in a party.

/** For the UI alone ("Playing from Auden DJ"): the DJ knows its own entries by entryId. */
export const DJ_SOURCE: QueueSource = { title: 'Auden DJ', type: 'other', id: 'dj' };

export interface DjStartOptions {
  /** Start the opening playing (the default); false loads it paused. */
  play?: boolean;
}

/** The queue entry each DjEntry became, for djPlayer.entryIdsOf. */
const djEntryIds = new WeakMap<DjEntry, string>();
const djStartListeners = new Set<(entryId: string) => void>();
const djLeaveListeners = new Set<() => void>();

function djQueueEntries(entries: readonly DjEntry[]): QueueEntry[] {
  return entries.map((entry) => {
    const queued = asEntry(entry.track, 'context', DJ_SOURCE);
    djEntryIds.set(entry, queued.entryId);
    return queued;
  });
}

/** A new context is about to replace the DJ's queue: the session ends first, and the settings come back. */
let djContextEpoch = 0;
function leaveDj() {
  // Counted even when no session holds the settings yet: a DJ that is still starting (loading its pool, rendering its
  // opening) compares this before it takes the queue, and gives way if the listener played something meanwhile.
  djContextEpoch++;
  if (!djHeld) return;
  try {
    djLeaveListeners.forEach((listener) => listener());
  } finally {
    // The new context's first track tops AutoPlay up from itself: no refill seeded from the old one.
    restoreDjSettings(false);
  }
}

/** Puts back what the session turned off, and only if the listener hasn't set it themselves since (DjSession.close). */
function restoreDjSettings(refill: boolean) {
  const held = djHeld;
  if (!held) return;
  djHeld = null;
  const state = usePlayer.getState();
  const autoplay = state.autoplay || held.autoplay;
  // Shuffle comes back as the setting: what is left of the DJ's queue plays on in its order, the next context shuffles.
  usePlayer.setState({
    shuffle: state.shuffle || held.shuffle,
    repeat: state.repeat === 'off' ? held.repeat : state.repeat,
    autoplay,
  });
  saveSettings(usePlayer.getState());
  if (refill && autoplay && !state.autoplay) void refillAutoplay(true);
}

const nextEntryId = (): string | undefined => {
  const { queue, index } = usePlayer.getState();
  return queue[index + 1]?.entryId;
};

/** After a DJ edit: a crossfade or Automix still loading what was next would hand over to a track no longer next. */
function djEdited(nextBefore: string | undefined) {
  if (nextEntryId() !== nextBefore && (fade?.pending || mixLoaded)) cancelCrossfade();
}

/** The queue had run out (or failed at its end) before the DJ's next set arrived: play on from it. */
function resumeIfStalled(hadNext: boolean, at: number) {
  const { index, status } = usePlayer.getState();
  if (hadNext || index < 0 || at < 0) return;
  if (getAudio()?.ended || status === 'error') void startAt(at);
}

// Tells the DJ which entry started (DjSession.entered): once the update that moved there is done, so a
// listener may queue the next set from it.
usePlayer.subscribe((state, previous) => {
  if (state.mirror || !djHeld || !djStartListeners.size || (state.index === previous.index && state.queue === previous.queue)) return;
  const entryId = state.queue[state.index]?.entryId;
  if (!entryId || entryId === previous.queue[previous.index]?.entryId) return;
  queueMicrotask(() => {
    if (djHeld) djStartListeners.forEach((listener) => listener(entryId));
  });
});

export const djPlayer = {
  /**
   * Starts a DJ session's queue with [entries] (the opening clip first): shuffle, repeat and AutoPlay
   * go off until [restore]; the listener's upcoming hand-queued songs are kept after the opening's
   * clip and song. False, and nothing touched, in a party (hosting or joined) or with no entries.
   */
  start(entries: DjEntry[], { play = true }: DjStartOptions = {}): boolean {
    if (!entries.length || partyHooks?.inParty()) return false;
    mirrored()?.leave();
    const state = usePlayer.getState();
    // A restart keeps what the first start found.
    djHeld ??= { shuffle: state.shuffle, repeat: state.repeat, autoplay: state.autoplay };
    canonical = null;
    usePlayer.setState({
      shuffle: false,
      repeat: 'off',
      autoplay: false,
      queue: djStartQueue(djQueueEntries(entries), state.queue, state.index),
      index: 0,
    });
    saveSettings(usePlayer.getState());
    void startAt(0, { autoplay: play });
    return true;
  },

  /** Queues a set at the end of the DJ's queue (ahead of any AutoPlay rows). Returns the new entries' ids. */
  append(entries: DjEntry[]): string[] {
    if (!djHeld || !entries.length) return [];
    const { queue, index } = usePlayer.getState();
    const before = nextEntryId();
    const fresh = djQueueEntries(entries);
    const at = autoplaySectionStart(queue.map((e) => e.tier), index);
    usePlayer.setState({ queue: [...queue.slice(0, at), ...fresh, ...queue.slice(at)] });
    djEdited(before);
    resumeIfStalled(before !== undefined, at);
    return fresh.map((e) => e.entryId);
  },

  /**
   * A steer (DjSession.steer): drops the upcoming entries among [removeEntryIds] (the playing one stays)
   * and puts [entries] after the playing entry and the listener's songs queued after it. With [cut] the
   * new set plays at once; listener songs it jumps over wait after its opening clip and song.
   */
  replaceUpcoming(removeEntryIds: Iterable<string>, entries: DjEntry[], { cut = false }: { cut?: boolean } = {}): { entryIds: string[]; dropped: string[] } {
    if (!djHeld) return { entryIds: [], dropped: [] };
    const { queue, index } = usePlayer.getState();
    const before = nextEntryId();
    const fresh = djQueueEntries(entries);
    const plan = steerQueue(queue, index, new Set(removeEntryIds), fresh, cut);
    usePlayer.setState({ queue: plan.queue });
    if (plan.play !== null) void startAt(plan.play);
    else {
      djEdited(before);
      resumeIfStalled(before !== undefined, fresh.length ? plan.queue.findIndex((e) => e.entryId === fresh[0]!.entryId) : -1);
    }
    return { entryIds: fresh.map((e) => e.entryId), dropped: plan.dropped };
  },

  /**
   * Takes [entryIds] out of the queue (a Stop passes the DJ's clips: its songs play on). A playing one
   * is skipped to what follows it, unless it is the last thing queued.
   */
  remove(entryIds: Iterable<string>): void {
    const ids = new Set(entryIds);
    const { queue, index, status } = usePlayer.getState();
    if (!ids.size) return;
    const before = nextEntryId();
    const plan = removeFromQueue(queue, index, ids);
    if (plan.queue.length === queue.length) return;
    usePlayer.setState({ queue: plan.queue, index: plan.index });
    if (plan.skip) void startAt(plan.index, { autoplay: status !== 'paused' });
    else djEdited(before);
  },

  /** The queue entry ids [entries] were given when queued (null for one not queued by this door). */
  entryIdsOf(entries: readonly DjEntry[]): (string | null)[] {
    return entries.map((entry) => djEntryIds.get(entry) ?? null);
  },

  /** The playing entry's id; null when nothing is loaded. */
  playingEntryId(): string | null {
    const { queue, index } = usePlayer.getState();
    return queue[index]?.entryId ?? null;
  },

  /** The ids of everything after the playing entry, in order: the session's and the listener's. */
  upcomingEntryIds(): string[] {
    const { queue, index } = usePlayer.getState();
    return queue.slice(index + 1).map((e) => e.entryId);
  },

  /** Bumps each time the listener (or a party) starts a new context; a starting DJ gives way if it changed. */
  contextEpoch(): number {
    return djContextEpoch;
  },

  /** A session holds the settings (between start and restore). */
  isActive(): boolean {
    return djHeld !== null;
  },

  /** Puts shuffle, repeat and AutoPlay back as start found them (a Stop). Safe to call twice. */
  restore(): void {
    restoreDjSettings(true);
  },

  /** Called with each entry's id as it becomes the playing one, while a session is active (its own and the listener's). */
  onEntryStart(listener: (entryId: string) => void): () => void {
    djStartListeners.add(listener);
    return () => djStartListeners.delete(listener);
  },

  /**
   * Called synchronously when the listener plays something else (playTracks, playTrack, playVideo,
   * a party's queue) during a session, before the new queue is built: the session stops there. The
   * settings are restored right after, whether or not the listener calls restore.
   */
  onBeforeNewContext(listener: () => void): () => void {
    djLeaveListeners.add(listener);
    return () => djLeaveListeners.delete(listener);
  },
};

// A clip (playback/clips.ts) is let go once it has left the queue and isn't playing.
usePlayer.subscribe((state, previous) => {
  // A mirrored queue is the other device's: it holds none of this computer's clips, and must not let them go.
  if (state.mirror || !heldClipCount() || (state.queue === previous.queue && state.nowPlaying === previous.nowPlaying)) return;
  const live = state.queue.map((e) => e.track.videoId);
  if (state.nowPlaying) live.push(state.nowPlaying.videoId);
  if (mixLoaded) live.push(mixLoaded.videoId);
  collectClips(live);
});

// ---- The party's door (party/partySync.ts): moves the player, reports nothing ----------

const PARTY_SOURCE: QueueSource = { title: translateUi('ui.listen_together'), type: 'queue' };

export const partyPlayer = {
  /** Puts the party's running order on the player at [index], at [startSec]; starts it only when [play]. */
  load(tracks: Track[], tiers: ('user' | 'autoplay')[], index: number, startSec: number, play: boolean): Promise<void> {
    // The party's queue replaces the DJ's, as a new context does.
    leaveDj();
    canonical = null;
    radioRestore = null;
    radioToken++;
    usePlayer.setState({ queue: tracks.map((t, i) => asEntry(t, tiers[i] ?? 'user', PARTY_SOURCE)), radioActive: false });
    return startAt(index, { startSec, autoplay: play });
  },
  play(): void {
    const front = decks?.[active];
    if (!front) return;
    if (front.engine.isExclusiveActive()) {
      if (front.engine.isPaused()) {
        void front.engine.playControl();
        usePlayer.setState({ status: 'playing' });
      }
      return;
    }
    const audio = front.audio;
    if (audio.paused) {
      audio.muted = false;
      void audio.play().catch((e: unknown) => trackLog.w(`party play() refused: ${String(e)}`));
    }
  },
  pause(): void {
    const front = decks?.[active];
    if (!front) return;
    if (front.engine.isExclusiveActive()) {
      if (!front.engine.isPaused()) {
        front.engine.pauseControl();
        usePlayer.setState({ status: 'paused' });
      }
      return;
    }
    const audio = front.audio;
    if (!audio.paused) {
      cancelCrossfade();
      audio.pause();
    }
  },
  seekTo(seconds: number): void {
    const front = decks?.[active];
    if (!front) return;
    cancelCrossfade();
    front.engine.seekControl(Math.max(0, seconds));
    updatePositionState();
  },
  /** Replaces everything after the playing track; the playing track is left alone. */
  setUpcoming(tracks: Track[], tiers: ('user' | 'autoplay')[]): void {
    const { queue, index } = usePlayer.getState();
    if (index < 0) return;
    usePlayer.setState({ queue: [...queue.slice(0, index + 1), ...tracks.map((t, i) => asEntry(t, tiers[i] ?? 'user', PARTY_SOURCE))] });
  },
};

/** Displays another Auden device's queue without starting any of its audio here. */
export const mirrorPlayer = {
  show(view: MirrorView): void {
    const before = usePlayer.getState();
    if (!before.mirror) {
      mirrorStash = {
        volume: before.volume,
        muted: before.muted,
        shuffle: before.shuffle,
        repeat: before.repeat,
      };

      // Stop every local playback path before replacing the visible queue.
      partyPlayer.pause();
      cancelCrossfade();
      loadToken++;
      holding = false;
      mixLoaded = null;
      graph?.dj.stop();
      decks?.forEach((deck) => void deck.engine.stop().catch(() => {}));
      // Invalidate an import still in flight; it must not start local video after mirroring begins.
      videoFollowRequest++;
      if (videoIsFollowing) {
        followedVideoDeck?.stopVideo();
        videoIsFollowing = false;
      }
      canonical = null;
      radioRestore = null;
      radioToken++;
    }

    const track = view.tracks[view.index];
    connectPlayer.mirror({
      queue: view.tracks,
      index: track ? view.index : -1,
      nowPlaying: track ? hintOf(track) : null,
      status: track ? (view.playing ? 'playing' : 'paused') : 'idle',
      volume: view.volume,
      repeat: view.repeat,
      shuffle: view.shuffle,
      source: view.source,
      tiers: view.tiers,
    });
    updateMediaSession(track ? hintOf(track) : null);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = track ? (view.playing ? 'playing' : 'paused') : 'none';
    }
  },

  leave(clear = false): void {
    const state = usePlayer.getState();
    if (!state.mirror) return;
    const restore = mirrorStash;
    mirrorStash = null;
    usePlayer.setState({
      mirror: false,
      ...(restore ?? {}),
      ...(clear
        ? { queue: [], index: -1, nowPlaying: null, status: 'idle' as const, error: null }
        : { status: 'paused' as const }),
      deck: state.deck + 1,
    });
    applyVolumes();
    if (clear) updateMediaSession(null);
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = clear ? 'none' : 'paused';
  },
};

// ---- Auden Connect's door: a phone handing its music to this computer ----------------

export const connectPlayer = {
  /** Plays [tracks] from [index] at [startSec]; starts it only when [play]. */
  load(tracks: Track[], index: number, startSec: number, play: boolean, source: QueueSource, tiers: QueueTier[] | null = null): Promise<void> {
    leaveDj();
    canonical = null;
    usePlayer.setState({ queue: tracks.map((t, i) => asEntry(t, tiers?.[i] ?? 'context', source)) });
    return startAt(index, { startSec, autoplay: play });
  },
  /** Replaces everything after the playing track, as the phone's queue now has it. */
  setUpcoming(tracks: Track[], source: QueueSource): void {
    const { queue, index } = usePlayer.getState();
    if (index < 0) return;
    usePlayer.setState({ queue: [...queue.slice(0, index + 1), ...tracks.map((t) => asEntry(t, 'context', source))] });
  },
  /**
   * Shows a phone's playback on this player without loading any of it: the
   * pill, the full player, Up Next and the lyrics all read the store, and
   * the controls go to the phone through [RemoteHooks]. Settings are not saved.
   */
  mirror(view: {
    queue: Track[];
    index: number;
    nowPlaying: NowPlaying | null;
    status: PlayerStatus;
    volume: number;
    repeat: RepeatMode;
    shuffle: boolean;
    source: QueueSource;
    tiers: QueueTier[] | null;
  }): void {
    leaveDj();
    const before = usePlayer.getState();
    const sameQueue =
      before.queue.length === view.queue.length && before.queue.every((e, i) => e.track.videoId === view.queue[i]?.videoId);
    usePlayer.setState({
      queue: sameQueue
        ? before.queue.map((e, i) => {
            const tier = view.tiers?.[i] ?? (before.mirror ? e.tier : 'context');
            const track = view.queue[i]!.durationSec && view.queue[i]!.durationSec !== e.track.durationSec ? { ...e.track, durationSec: view.queue[i]!.durationSec } : e.track;
            const same = e.tier === tier && track === e.track && e.source?.title === view.source.title && e.source.type === view.source.type && (e.source.id ?? null) === (view.source.id ?? null);
            return same ? e : { ...e, tier, track, source: view.source };
          })
        : view.queue.map((t, i) => asEntry(t, view.tiers?.[i] ?? 'context', view.source)),
      index: view.index,
      nowPlaying: before.nowPlaying?.videoId === view.nowPlaying?.videoId && view.nowPlaying && before.nowPlaying
        ? { ...before.nowPlaying, ...view.nowPlaying }
        : view.nowPlaying,
      status: view.status,
      error: null,
      mirror: true,
      mirrorVolume: view.volume,
      mixing: false,
      automixState: null,
      radioActive: false,
      repeat: view.repeat,
      shuffle: view.shuffle,
    });
  },
  /** Puts this computer's own settings back after mirroring a phone. */
  restoreSettings(settings: Pick<Settings, 'volume' | 'muted' | 'repeat' | 'shuffle'>): void {
    usePlayer.setState(settings);
    applyVolumes();
  },
  play: partyPlayer.play,
  pause: partyPlayer.pause,
  seekTo: partyPlayer.seekTo,
  startAt(index: number): Promise<void> {
    return startAt(index);
  },
};

/**
 * Restores the last played track in a paused state at [positionSec] so the user
 * can continue from where they left off. Does nothing if playback has already begun.
 */
export function restoreLastPlayback({
  track,
  positionSec,
  source,
  replace = false,
}: {
  track: Track;
  positionSec: number;
  source?: QueueSource | null;
  replace?: boolean;
}): boolean {
  const state = usePlayer.getState();
  if (!replace && (state.nowPlaying !== null || state.queue.length > 0)) return false;
  ++loadToken;
  if ((prefetching || prefetchedVideoId) && decks) void decks[active]?.engine.stop().catch(() => {});
  prefetching = null;
  prefetchedVideoId = null;
  cancelNextPrefetch(true);
  const duration = track.durationSec ?? 0;
  const clamped = duration > 0 ? Math.max(0, Math.min(positionSec, duration)) : Math.max(0, positionSec);
  restoredPositionSec = clamped;
  radioRestore = null;
  radioToken++;
  restoredTrackActive = true;
  const nowPlaying = hintOf(track);
  usePlayer.setState((s) => ({
    queue: [asEntry(track, 'context', source ?? { title: translateUi('ui.continue_listening'), type: 'other' })],
    index: 0,
    nowPlaying,
    status: 'paused',
    error: null,
    deck: s.deck + 1,
    radioActive: false,
  }));
  updateMediaSession(nowPlaying);
  return true;
}

/**
 * Quietly resolves and buffers the restored/synced track on the front deck
 * (with autoplay off) so clicking Play starts playback immediately.
 */
export async function prefetchRestoredTrack(): Promise<void> {
  const { queue, index, nowPlaying, status } = usePlayer.getState();
  if (!nowPlaying || index < 0 || status !== 'paused' || (!extensionReady() && !isDeviceFile(nowPlaying.videoId) && !hasLocalDownload(nowPlaying.videoId))) return;
  let entry = queue[index];
  if (!entry || entry.track.videoId !== nowPlaying.videoId) return;
  if (prefetchedVideoId === entry.track.videoId || prefetching?.videoId === entry.track.videoId) return;

  const token = ++loadToken;
  const job = { token, videoId: entry.track.videoId, startPlay: false, seekToSec: null as number | null };
  prefetching = job;
  const startSec = restoredPositionSec ?? 0;

  try {
    if (musicOnlyActive() && !hasLocalDownload(entry.track.videoId) && !isDeviceFile(entry.track.videoId)) {
      await convertMusicOnly(index);
      if (token !== loadToken) return;
      const converted = usePlayer.getState().queue[index];
      if (!converted) return;
      if (converted.track.videoId !== entry.track.videoId) {
        entry = converted;
        job.videoId = entry.track.videoId;
        applyingPrefetch = true;
        try {
          usePlayer.setState({ nowPlaying: hintOf(entry.track) });
          updateMediaSession(usePlayer.getState().nowPlaying);
        } finally {
          applyingPrefetch = false;
        }
      }
    }

    const all = await getDecks();
    if (token !== loadToken) return;
    const deck = all[active]!;
    all[1 - active]!.engine.stop().catch(() => {});
    deck.gain = 1;
    deck.audio.muted = false;
    applyVolumes();
    const track = await deck.engine.load(entry.track.videoId, {
      startSec,
      autoplay: false,
      meta: metaOf(entry.track),
      inParty: inParty(),
      prefetch: true,
    });
    if (token !== loadToken) return;

    if (job.seekToSec !== null) {
      deck.audio.currentTime = job.seekToSec;
    } else if (startSec > 0 && Math.abs(deck.audio.currentTime - startSec) > 1) {
      deck.audio.currentTime = startSec;
    }
    const shouldPlay = job.startPlay;
    prefetching = null;
    prefetchedVideoId = entry.track.videoId;
    restoredPositionSec = null;

    applyingPrefetch = true;
    try {
      applyTrack(track, entry.track);
      if (shouldPlay && !partyHooks?.shouldDeferPlay()) {
        deck.audio.muted = false;
        void deck.audio.play().catch((e: unknown) => trackLog.w(`play() refused: ${String(e)}`));
      } else {
        usePlayer.setState((s) => ({ status: 'paused', deck: s.deck + 1 }));
      }
    } finally {
      applyingPrefetch = false;
    }

    afterTrackStarted();
    convertNextMusicOnly();
    if (shouldPlay && !partyHooks?.shouldDeferPlay()) syncAutomix();
  } catch (error) {
    if (prefetching === job) prefetching = null;
    if (!(error instanceof Error && error.name === 'SupersededError')) {
      trackLog.d(`prefetch skipped: ${String(error)}`, entry.track.videoId);
    }
  }
}

// Another song starting switches Karaoke off; the same one again (repeat one) keeps it.
usePlayer.subscribe((state, before) => {
  const song = state.nowPlaying?.videoId ?? null;
  if (song === (before.nowPlaying?.videoId ?? null) || !useKaraoke.getState().on) return;
  if (karaokeSong === null) karaokeSong = song;
  else if (song !== null && song !== karaokeSong) useKaraoke.setState({ on: false });
});
