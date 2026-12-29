import {
  STATE_HEARTBEAT_MS,
  type ClientMessage,
  type Command,
  type ConnectPlatform,
  type ConnectTrack,
  type PlaybackState,
  type ServerMessage,
} from '@bitchord/shared/auden-connect';
import { config } from '@/config';
import { desktop } from '@/desktop';
import type { Track } from '@/data/music/types';
import type { QueueEntry, QueueSource } from '@/playback/queue/timeline';
import { deviceId, useParty } from '@/party/listenTogether';
import { isRestoredPlayback } from '@/state/player';
import {
  adoptAutoplay,
  adoptShuffleOrder,
  canonicalOrderOf,
  connectPlayer,
  getAudio,
  getPlayhead,
  isMirrored,
  mirrorPlayer,
  partyPlayer,
  setMirrorHooks,
  usePlayer,
  type MirrorHooks,
  type MirrorView,
} from '@/state/player';
import { ConnectClient, type ConnectStatus } from './client';
import { useMoods } from '@/auden/autoplay/moodStore';
import { afterCommand, encodeSide, lettersOf, parseSide, saysNoMoreThan, tiersOf, toConnectSource, toQueueSource, type ConnectNow, type ConnectSource, type SideMessage } from './now';
import { applyOptimistic } from './optimistic';
import { remoteClock, remotePlayheadSec, useConnect } from './store';
import { knownLists, startKnownLists, useKnownLists } from '@/auden/library/lists';
import { isShareable as isShareableSource } from '@/playback/source';

/**
 * Auden Connect, the glue: one signed-in account's devices handing playback to each other (web/connect, the
 * protocol in shared/src/connect). This browser is either the ACTIVE device (it makes the sound and publishes
 * what it plays) or a MIRROR of another one: the normal player (bar, full screen, Up Next, lyrics) shows the
 * same session as if it were playing it, with no sound here, and every control is a command to the device that
 * plays. Only the output changes when playback moves.
 *
 * A mirrored player is flagged (`mirror` in the player store): history, Discord, the listening stats, Automix,
 * AutoPlay and Listen Together all follow that store, and none of them acts on a song that plays on a phone.
 */

let client: ConnectClient | null = null;
/** The ids of the entries last published, by published index: a remote's "jump" names one. */
let published: string[] = [];
let heartbeat: ReturnType<typeof setInterval> | null = null;
let debounce: ReturnType<typeof setTimeout> | null = null;
let applying = false;
/** A release hands the player to the mirror before its own audio has finished pausing. */
let forcing = false;

const iAmActive = () => {
  const s = useConnect.getState();
  return s.myId !== '' && s.activeId === s.myId;
};

export function platform(): ConnectPlatform {
  return config.desktop ? 'pc' : 'web';
}

export function deviceName(): string {
  if (config.desktop) return desktop?.deviceName?.trim().slice(0, 80) || 'Auden PC';
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

// ---- The player, as a PlaybackState ---------------------------------------------------------

const toConnectTrack = (t: Track): ConnectTrack => ({
  videoId: t.videoId,
  title: t.title,
  artist: t.artists.map((a) => a.name).join(', '),
  ...(t.album?.name ? { album: t.album.name } : {}),
  ...(t.thumbnail ? { artworkUrl: t.thumbnail } : {}),
  ...(t.durationSec ? { durationSec: t.durationSec } : {}),
});

const toTrack = (c: ConnectTrack): Track => ({
  videoId: c.videoId,
  title: c.title,
  artists: c.artist ? [{ name: c.artist, id: null }] : [],
  album: c.album ? { name: c.album, id: null } : null,
  durationSec: c.durationSec ?? null,
  explicit: false,
  thumbnail: c.artworkUrl ?? null,
  index: null,
  plays: null,
});

// Only a YouTube song goes to the room (playback/source.ts); a downloaded or addon id never does.
const isShareable = (track: Track): boolean =>
  isShareableSource(track) && !['auden:', 'disk:', 'src:'].some((prefix) => track.videoId.startsWith(prefix));

/** The most of a long queue that is carried: some of what played, all of what is next, up to the protocol's limit. */
const BEHIND = 10;
const AHEAD = 89;

/** The rows of the player's queue that the room is told of, and the playing one among them. */
function sharedRows(): { slice: QueueEntry[]; index: number } | null {
  const p = usePlayer.getState();
  const current = p.queue[p.index];
  if (!p.nowPlaying || !current || !isShareable(current.track)) return null;
  const from = Math.max(0, p.index - BEHIND);
  const slice = p.queue.slice(from, p.index + AHEAD + 1).filter((e) => isShareable(e.track));
  const index = slice.findIndex((e) => e.entryId === current.entryId);
  return index < 0 ? null : { slice, index };
}

/** What this browser is playing, as the protocol states it; null when there is nothing to share. */
export function localState(): PlaybackState | null {
  const p = usePlayer.getState();
  const rows = sharedRows();
  if (!rows) return null;
  const { slice, index } = rows;
  published = slice.map((e) => e.entryId);
  const head = getPlayhead();
  return {
    queue: slice.map((e) => toConnectTrack(e.track)),
    index,
    positionMs: Math.max(0, Math.round((head?.sec ?? 0) * 1000)),
    isPlaying: p.status === 'playing' || p.status === 'buffering' || p.status === 'loading',
    volume: p.muted ? 0 : p.volume,
    shuffle: p.shuffle,
    repeat: p.repeat,
    // Shuffle on: the list as it was before, so any device can turn shuffle off and land on the same one.
    ...(p.shuffle ? { order: canonicalOrderOf(slice).map((e) => e.track.videoId) } : {}),
  };
}

/** Where a queue came from when the other device can't say: an older version. */
const CONNECT_SOURCE: QueueSource = { title: 'Auden Connect', type: 'queue' };

const IDLE: PlaybackState = { queue: [], index: -1, positionMs: 0, isPlaying: false, volume: 1, shuffle: false, repeat: 'off' };

function send(message: ClientMessage): boolean {
  return client?.send(message) ?? false;
}

// ---- Beside the state (now.ts) --------------------------------------------------------------

/** What each device last said of itself: one that isn't the active one yet says it right before its claim. */
const nows = new Map<string, ConnectNow>();
/** What the others were last told. */
let told: ConnectNow | null = null;
/** The active device that has been asked for its `now`: once each, an older version never answers. */
let asked: string | null = null;
/** Where the queue of a device's next `load` comes from. */
let loading: { from: string; song: string; source: ConnectSource; at: number } | null = null;
let tellTimer: ReturnType<typeof setTimeout> | null = null;

/** The real clock is told again when it is this far from what the others work out. */
const DRIFT_MS = 400;
const DRIFT_CHECK_MS = 5_000;
const LOAD_SOURCE_MS = 10_000;

const serverNow = () => Date.now() + useConnect.getState().offsetMs;

/** What this browser is playing, the part a state doesn't hold. */
function localNow(): ConnectNow | null {
  const p = usePlayer.getState();
  const rows = sharedRows();
  if (!rows || !p.nowPlaying) return null;
  const head = getPlayhead();
  const audioSec = getAudio()?.duration;
  const lengthSec = p.status !== 'loading' && audioSec && Number.isFinite(audioSec) ? audioSec : p.nowPlaying.durationSec;
  const moods = useMoods.getState();
  const source = toConnectSource(rows.slice[rows.index]!.source, knownLists());
  return {
    song: rows.slice[rows.index]!.track.videoId,
    positionMs: Math.max(0, Math.round((head?.sec ?? 0) * 1000)),
    atServerMs: serverNow(),
    moving: p.status === 'playing' && !!head && !head.paused,
    ...(lengthSec > 0 && { lengthMs: Math.round(lengthSec * 1000) }),
    // The name of the way it got here isn't where it comes from.
    ...(source && source.title !== CONNECT_SOURCE.title && { source }),
    auto: { on: p.autoplay, chips: [...moods.chips], chip: moods.selected, loading: moods.loading },
    tiers: lettersOf(rows.slice.map((e) => e.tier)),
  };
}

const sendSide = (to: string, message: SideMessage): boolean => send({ type: 'data', to, data: encodeSide(message) });

/** Tells [to], or every other device that is on, this moment's `now`; [ifNews]: only when they couldn't work it out. */
function tellNow(to: string | null = null, ifNews = false): void {
  const now = localNow();
  if (!now || (ifNews && told && saysNoMoreThan(now, told, DRIFT_MS))) return;
  const { devices, myId } = useConnect.getState();
  if (!to) told = now;
  for (const id of to ? [to] : devices.filter((d) => d.online && d.deviceId !== myId).map((d) => d.deviceId)) sendSide(id, { k: 'now', now });
}

function tellSoon(): void {
  if (tellTimer) clearTimeout(tellTimer);
  tellTimer = setTimeout(() => iAmActive() && !applying && tellNow(null, true), 120);
}

/** The active device's `now` is the one the screen goes by; one that hasn't said any is asked for it, once. */
function adoptNow(): void {
  const { activeId, myId, remote, now } = useConnect.getState();
  if (!activeId || activeId === myId) {
    if (now) useConnect.setState({ now: null });
    return;
  }
  const theirs = nows.get(activeId) ?? null;
  // Right after a release this screen keeps what it was playing: where it comes from, until the other device says so.
  if (theirs && theirs !== now) useConnect.setState({ now: theirs });
  if (!theirs && remote && asked !== activeId) {
    asked = activeId;
    sendSide(activeId, { k: 'now?' });
  }
}

function onSide(from: string, data: string): void {
  const message = parseSide(data);
  if (!message) return;
  const active = iAmActive();
  switch (message.k) {
    case 'now':
      nows.set(from, message.now);
      adoptNow();
      break;
    case 'now?':
      if (active) tellNow(from);
      break;
    case 'auto':
      if (active) usePlayer.getState().setAutoplay(message.on);
      break;
    case 'chip': {
      const { chips } = useMoods.getState();
      const chip = message.chip === null ? null : chips.find((c) => c === message.chip);
      if (active && chip !== undefined) {
        useMoods.getState().setSelected(chip);
        usePlayer.getState().refillAutoplayAnew();
      }
      break;
    }
    case 'load':
      loading = { from, song: message.song, source: message.source, at: Date.now() };
      break;
  }
}

/** The active device says where it is. */
function publish(): void {
  if (!iAmActive() || applying) return;
  tellNow();
  send({ type: 'state', state: localState() ?? { ...IDLE, volume: usePlayer.getState().volume } });
}

function publishSoon(): void {
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(publish, 120);
}

// ---- Becoming active, and giving it up ------------------------------------------------------

function claimIfPlaying(): void {
  const { activeId, myId, status } = useConnect.getState();
  // A mirror is not playing anything: its state changes are the other device's, never a reason to take the session.
  if (status !== 'online' || activeId === myId || applying || isMirrored()) return;
  const p = usePlayer.getState();
  // A party's queue is the party's, not a session to carry to another device.
  if (p.queue[p.index]?.source?.title === 'Listen Together') return;
  const state = localState();
  // Sounding, not merely loading: the last session being put back after a reload loads without anyone asking for sound.
  if (!state?.isPlaying || (p.status !== 'playing' && p.status !== 'buffering')) return;
  useConnect.setState({ activeId: myId, remote: null, now: null });
  tellNow();
  send({ type: 'claim', state });
}

function takeover(state: PlaybackState | null, play: boolean): void {
  const { myId, activeId, now } = useConnect.getState();
  // What the device that had the music last said of it: the state alone doesn't hold where it comes from.
  const theirs = (activeId && activeId !== myId ? nows.get(activeId) : null) ?? now;
  const song = state?.queue[state.index]?.videoId;
  const kept = theirs && state && (theirs.song === song || theirs.tiers.length === state.queue.length) ? theirs : null;
  const loads = !!state && state.index >= 0 && state.queue.length > 0;
  // Leaving the mirror and loading the same session is one move: nothing in between is the user's.
  if (loads) applying = true;
  mirrorPlayer.leave();
  useConnect.setState({ activeId: myId, remote: null, now: null });
  if (!loads || !state) return;
  if (kept?.auto) {
    adoptAutoplay(kept.auto.on);
    const { chips } = useMoods.getState();
    useMoods.getState().setSelected(chips.find((c) => c === kept.auto!.chip) ?? null);
  }
  // Volume stays this browser's own: the state's is the device that played it.
  usePlayer.setState({ shuffle: state.shuffle, repeat: state.repeat });
  void connectPlayer
    .load(state.queue.map(toTrack), state.index, state.positionMs / 1000, play, kept?.source ? toQueueSource(kept.source, knownLists()) : CONNECT_SOURCE, kept ? tiersOf(kept.tiers, state.queue.length) : null)
    .finally(() => {
      applying = false;
      publish();
    });
  // The queue is on the player now: shuffle's order comes with it, so turning shuffle off lands on the same list.
  if (state.shuffle && state.order) adoptShuffleOrder(state.order);
}

function release(to: string | null): void {
  const mine = localState();
  const now = localNow();
  partyPlayer.pause();
  const { offsetMs } = useConnect.getState();
  // What this browser was playing stays on its screen, now as a mirror of the device that took over.
  forcing = true;
  try {
    useConnect.setState({
      activeId: to,
      remote: mine ? { state: mine, atServerMs: Date.now() + offsetMs } : null,
      // Its sections and source, with no clock of its own: that is the other device's from here.
      now: (to ? nows.get(to) : null) ?? (now && mine ? { ...now, song: '' } : null),
    });
  } finally {
    forcing = false;
  }
}

// ---- The mirror ---------------------------------------------------------------------------

/** The sections of the mirrored queue last known: kept while the letters for a queue that just changed are on their way. */
const viewOf = (state: PlaybackState, now: ConnectNow | null): MirrorView => ({
  tracks: state.queue.map((t, i) => {
    const track = toTrack(t);
    // Its real length, which a radio's row may not have had.
    return i === state.index && now?.song === t.videoId && now.lengthMs ? { ...track, durationSec: now.lengthMs / 1000 } : track;
  }),
  source: now?.source ? toQueueSource(now.source, knownLists()) : CONNECT_SOURCE,
  tiers: now ? tiersOf(now.tiers, state.queue.length) : null,
  index: state.index,
  playing: state.isPlaying,
  shuffle: state.shuffle,
  repeat: state.repeat,
  volume: state.volume,
});

function mirrorWanted(): boolean {
  const s = useConnect.getState();
  const state = s.remote?.state;
  return !!state && s.myId !== '' && s.activeId !== null && s.activeId !== s.myId && !!state.queue[state.index] && !useParty.getState().code;
}

/** The player shows what the remote is playing while another device is the active one, and goes back to itself when none is. */
function syncMirror(): void {
  const { remote, now } = useConnect.getState();
  if (remote && mirrorWanted()) {
    // Sound of its own that nobody has claimed (a local file, a party) keeps the floor; the claim follows it.
    const status = usePlayer.getState().status;
    if (!isMirrored() && !forcing && !isRestoredPlayback() && (status === 'playing' || status === 'buffering' || status === 'loading')) return;
    mirrorPlayer.show(viewOf(remote.state, now));
    // One switch for both: it stays as the other device has it.
    if (now?.auto) adoptAutoplay(now.auto.on);
  } else if (isMirrored()) {
    mirrorPlayer.leave();
  }
}

/** The listener starts something new in this browser while it mirrors: the other device is released and this one plays. */
function leaveForNewContext(): void {
  const { status, myId } = useConnect.getState();
  mirrorPlayer.leave(true);
  if (status !== 'online') {
    useConnect.setState({ remote: null, now: null });
    return;
  }
  useConnect.setState({ activeId: myId, remote: null, now: null });
  // Nothing to carry yet (the new context is loading, or is a file only this browser has); its state follows.
  send({ type: 'claim', state: { ...IDLE, volume: usePlayer.getState().volume } });
}

const shareable = (tracks: Track[]): ConnectTrack[] => tracks.filter(isShareable).map(toConnectTrack);
const clampVolume = (v: number) => Math.min(1, Math.max(0, v));
/** The volume before a mute from here, for the unmute. */
let unmuteTo = 0.5;

const mirrorHooks: MirrorHooks = {
  togglePlay: () => void remoteCommand({ action: 'toggle' }),
  next: () => void remoteCommand({ action: 'next' }),
  previous: () => void remoteCommand({ action: 'previous' }),
  seek: (seconds) => void remoteCommand({ action: 'seek', value: Math.max(0, Math.round(seconds * 1000)) }),
  toggleShuffle: () => void remoteCommand({ action: 'shuffle', value: !useConnect.getState().remote?.state.shuffle }),
  cycleRepeat: () => {
    const repeat = useConnect.getState().remote?.state.repeat ?? 'off';
    void remoteCommand({ action: 'repeat', value: { off: 'all', all: 'one', one: 'off' }[repeat] as 'off' | 'all' | 'one' });
  },
  setVolume: (volume) => void remoteCommand({ action: 'volume', value: clampVolume(volume) }),
  toggleMute: () => {
    const volume = useConnect.getState().remote?.state.volume ?? 0;
    if (volume > 0) unmuteTo = volume;
    void remoteCommand({ action: 'volume', value: volume > 0 ? 0 : unmuteTo });
  },
  jumpTo: (index) => void remoteCommand({ action: 'jump', value: index }),
  playNext: (tracks) => {
    const list = shareable(tracks);
    if (list.length) void remoteCommand({ action: 'playNext', tracks: list });
  },
  addToQueue: (tracks) => {
    const list = shareable(tracks);
    if (list.length) void remoteCommand({ action: 'addToQueue', tracks: list });
  },
  removeAt: (index) => void remoteCommand({ action: 'remove', value: index }),
  move: (from, to) => void remoteCommand({ action: 'move', value: from, to }),
  clearUpNext: () => void remoteCommand({ action: 'clearUpcoming' }),
  setAutoplay: (on) => tellAuto({ k: 'auto', on }),
  setMood: (chip) => tellAuto({ k: 'chip', chip }),
  load: (tracks, index, source) => {
    // A window of a long list around the song, as a published state carries it.
    const picked = tracks[index];
    if (!picked || !isShareable(picked)) return false;
    const list = tracks.filter(isShareable);
    const at = list.findIndex((t) => t === picked);
    const from = Math.max(0, at - BEHIND);
    const slice = list.slice(from, at + AHEAD + 1);
    const { activeId, now } = useConnect.getState();
    const from_ = toConnectSource(source, knownLists());
    if (activeId && from_) sendSide(activeId, { k: 'load', song: picked.videoId, source: from_ });
    const sent = remoteCommand({ action: 'load', value: at - from, tracks: slice.map(toConnectTrack) });
    if (sent && now) useConnect.setState((s) => ({ now: s.now && { ...s.now, source: from_ } }));
    return sent;
  },
  leave: leaveForNewContext,
  playhead: () => {
    const remote = useConnect.getState().remote;
    // Loading there, the clock waits though the button says it plays.
    return remote ? { sec: remotePlayheadSec(), paused: !remote.state.isPlaying || remoteClock()?.moving === false } : null;
  },
};

/** Asks the playing device for its AutoPlay as chosen here, and shows it at once. */
function tellAuto(message: Extract<SideMessage, { k: 'auto' | 'chip' }>): void {
  const { activeId } = useConnect.getState();
  if (!activeId || !sendSide(activeId, message)) return;
  useConnect.setState((s) => {
    const auto = s.now?.auto;
    if (!s.now || !auto) return {};
    return { now: { ...s.now, auto: message.k === 'auto' ? { ...auto, on: message.on } : { ...auto, chip: message.chip, loading: true } } };
  });
}

// ---- Commands from a remote -----------------------------------------------------------------

/** The queue index of the entry that was at [publishedIndex] when the remote last saw the queue; -1 when it has gone. */
function entryAt(publishedIndex: unknown): number {
  const id = typeof publishedIndex === 'number' ? published[publishedIndex] : undefined;
  return id ? usePlayer.getState().queue.findIndex((e) => e.entryId === id) : -1;
}

function applyCommand(command: Command, from: string): void {
  const p = usePlayer.getState();
  switch (command.action) {
    case 'play':
      partyPlayer.play();
      break;
    case 'pause':
      partyPlayer.pause();
      break;
    case 'toggle':
      p.togglePlay();
      break;
    case 'next':
      p.next();
      break;
    case 'previous':
      p.previous();
      break;
    case 'seek':
      if (typeof command.value === 'number') partyPlayer.seekTo(command.value / 1000);
      break;
    case 'volume':
      if (typeof command.value === 'number') p.setVolume(command.value);
      break;
    case 'shuffle':
      // The web's own shuffle: it reorders the queue and keeps the order to come back to.
      if (typeof command.value === 'boolean' && command.value !== p.shuffle) p.toggleShuffle();
      break;
    case 'repeat':
      for (let i = 0; i < 3 && (command.value === 'off' || command.value === 'all' || command.value === 'one') && usePlayer.getState().repeat !== command.value; i++) {
        usePlayer.getState().cycleRepeat();
      }
      break;
    case 'jump': {
      const target = entryAt(command.value);
      if (target >= 0) p.jumpTo(target);
      break;
    }
    case 'playNext':
    case 'addToQueue': {
      const tracks = (command.tracks ?? []).map(toTrack);
      if (tracks.length) (command.action === 'playNext' ? p.playNext : p.addToQueue)(tracks);
      break;
    }
    case 'remove': {
      const at = entryAt(command.value);
      if (at >= 0) p.removeAt(at, true);
      break;
    }
    case 'move': {
      const from = entryAt(command.value);
      const to = entryAt(command.to);
      if (from >= 0 && to >= 0) p.move(from, to);
      break;
    }
    case 'load': {
      const tracks = (command.tracks ?? []).map(toTrack);
      const at = typeof command.value === 'number' ? command.value : 0;
      // A new context, as if it had been started here: shuffle and repeat stay as they were.
      const known = loading && loading.from === from && loading.song === tracks[at]?.videoId && Date.now() - loading.at < LOAD_SOURCE_MS ? loading.source : null;
      loading = null;
      if (tracks.length) p.playTracks(tracks, at, known ? toQueueSource(known, knownLists()) : CONNECT_SOURCE);
      break;
    }
    case 'clearUpcoming':
      // Everything after the playing song, whoever queued it: what a remote's Clear means.
      partyPlayer.setUpcoming([], []);
      break;
  }
  publishSoon();
}

// ---- Messages -------------------------------------------------------------------------------

function onMessage(message: ServerMessage): void {
  switch (message.type) {
    case 'data':
      onSide(message.from, message.data);
      break;
    case 'welcome': {
      nows.clear();
      asked = null;
      const myId = useConnect.getState().myId;
      useConnect.setState({
        devices: message.devices,
        activeId: message.activeDeviceId,
        offsetMs: message.serverMs - Date.now(),
        remote: message.state && message.activeDeviceId && message.activeDeviceId !== myId ? { state: message.state, atServerMs: message.stateServerMs } : null,
      });
      // A reload leaves the room thinking this browser still plays: say what it really holds.
      if (message.activeDeviceId === myId) publish();
      else claimIfPlaying();
      break;
    }
    case 'devices': {
      const wasOn = new Set(useConnect.getState().devices.filter((d) => d.online).map((d) => d.deviceId));
      useConnect.setState((s) => ({
        devices: message.devices,
        activeId: message.activeDeviceId,
        remote: message.activeDeviceId === null || message.activeDeviceId === s.myId ? null : s.remote,
      }));
      const { myId } = useConnect.getState();
      if (iAmActive()) for (const d of message.devices) if (d.online && d.deviceId !== myId && !wasOn.has(d.deviceId)) tellNow(d.deviceId);
      break;
    }
    case 'state':
      if (!message.from || message.from !== useConnect.getState().myId) {
        useConnect.setState((s) => ({ remote: s.activeId === s.myId ? null : { state: message.state, atServerMs: message.serverMs } }));
      }
      break;
    case 'command':
      if (iAmActive()) applyCommand(message.command, message.from);
      break;
    case 'takeover':
      takeover(message.state, message.play);
      break;
    case 'release':
      if (iAmActive() || useConnect.getState().activeId === null) release(message.to);
      break;
    case 'error':
    case 'pong':
      break;
  }
}

// ---- What the user does ---------------------------------------------------------------------

/** Plays on [targetId]: this browser or another device. */
export function switchTo(targetId: string): void {
  const s = useConnect.getState();
  if (targetId === s.activeId) return;
  if (targetId === s.myId) {
    send({ type: 'transfer', to: s.myId, play: s.remote?.state.isPlaying ?? true });
    return;
  }
  const mine = iAmActive() ? localState() : null;
  if (iAmActive() && !mine) return;
  // The room hands over the last state it holds: make it this moment's.
  if (mine) {
    tellNow();
    send({ type: 'state', state: mine });
  }
  send({ type: 'transfer', to: targetId, play: mine ? mine.isPlaying : (s.remote?.state.isPlaying ?? true) });
}

/**
 * A control for the device that is playing (the mirror's buttons); false when there is none to drive. The
 * screen answers at once with what the command should do (optimistic.ts) and the device's next state is the truth.
 */
export function remoteCommand(command: Command): boolean {
  const s = useConnect.getState();
  if (!s.remote || s.activeId === s.myId) return false;
  const sent = send({ type: 'command', command });
  if (sent) {
    const at = Date.now() + s.offsetMs;
    // From where the bar is, which the other device's own clock may put elsewhere than its state.
    const held = remoteClock(s) ? { state: { ...s.remote.state, positionMs: Math.round(remotePlayheadSec(s) * 1000) }, atServerMs: at } : s.remote;
    const remote = applyOptimistic(held, command, at);
    useConnect.setState({ remote, now: s.now && afterCommand(s.now, command, s.remote.state, remote.state, at) });
  }
  return sent;
}

// ---- Lifecycle ------------------------------------------------------------------------------

/** Joins [room], the linked phone's, until the returned function is called. */
export function startConnect(room: string, identity: { deviceId?: string; name?: string } = {}): () => void {
  const myId = identity.deviceId ?? deviceId();
  useConnect.setState({ myId, devices: [], activeId: null, remote: null, now: null });
  const c = new ConnectClient({
    url: config.connectUrl,
    room,
    device: { deviceId: myId, name: identity.name ?? deviceName(), platform: platform() },
    onMessage,
    onStatus: (status: ConnectStatus) => useConnect.setState({ status }),
  });
  client = c;
  c.start();

  setMirrorHooks(mirrorHooks);
  const offConnect = useConnect.subscribe((s, before) => {
    if (s.remote !== before.remote || s.activeId !== before.activeId) adoptNow();
    if (s.remote !== before.remote || s.activeId !== before.activeId || s.myId !== before.myId || s.now !== before.now) syncMirror();
  });
  // A list named before the library was read, or that has just come in, is told apart now.
  startKnownLists();
  const offLists = useKnownLists.subscribe(() => syncMirror());
  const offPlayer = usePlayer.subscribe((s, before) => {
    if (iAmActive()) {
      if (
        s.nowPlaying?.videoId !== before.nowPlaying?.videoId ||
        s.status !== before.status ||
        s.index !== before.index ||
        s.queue !== before.queue ||
        s.shuffle !== before.shuffle ||
        s.repeat !== before.repeat ||
        s.volume !== before.volume ||
        s.muted !== before.muted
      ) {
        publishSoon();
      } else if (s.autoplay !== before.autoplay || s.nowPlaying !== before.nowPlaying) {
        tellSoon();
      }
    } else if (s.status !== before.status || s.nowPlaying?.videoId !== before.nowPlaying?.videoId) {
      claimIfPlaying();
    }
  });
  const offMoods = useMoods.subscribe((s, before) => {
    if (iAmActive() && (s.chips !== before.chips || s.selected !== before.selected || s.loading !== before.loading)) tellSoon();
  });
  const drift = setInterval(() => {
    if (iAmActive() && !applying) tellNow(null, true);
  }, DRIFT_CHECK_MS);
  const onSeeked = () => publishSoon();
  document.addEventListener('seeked', onSeeked, true);
  heartbeat = setInterval(() => {
    if (iAmActive() && usePlayer.getState().status === 'playing') publish();
  }, STATE_HEARTBEAT_MS);

  return () => {
    offConnect();
    setMirrorHooks(null);
    // The session shown here was another device's: with Connect gone it goes too.
    if (isMirrored()) mirrorPlayer.leave(true);
    offLists();
    offPlayer();
    offMoods();
    clearInterval(drift);
    if (tellTimer) clearTimeout(tellTimer);
    nows.clear();
    told = null;
    asked = null;
    loading = null;
    document.removeEventListener('seeked', onSeeked, true);
    if (heartbeat) clearInterval(heartbeat);
    if (debounce) clearTimeout(debounce);
    heartbeat = null;
    c.stop();
    if (client === c) client = null;
    useConnect.setState({ status: 'off', devices: [], activeId: null, remote: null, now: null });
  };
}

// For browser-driven checks (a second device is a script): joins a given room under a given identity, next to __bcPlayer.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  Object.assign(window, {
    __bcConnect: {
      start: (room: string, id = 'web-dev', name = 'Dev browser') => startConnect(room, { deviceId: id, name }),
      useConnect,
    },
  });
}
