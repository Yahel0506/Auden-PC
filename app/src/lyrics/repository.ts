import { currentOfflinePolicy, mayLookUpLyrics } from '@/auden/offline/policy';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { isInstrumentalNotice, withBackgroundVocals, type LyricLine } from './model';
import { lyricsGet } from './http';
import { parseSavedLyrics, type Parsed } from './parse';
import * as providers from './providers';
import { enabledSources, useLyricsSettings } from './settings';
import { artistForLyricsSearch, forLyricsSearch, isOwnSource, sourceById, sourceLabel, type LyricsSourceId } from './sources';
import { writeLrc } from './lrc';
import { writeTtml } from './ttml';
import { desktop } from '@/desktop';
import { useDownloads } from '@/playback/downloadedStore';

/**
 * Where the player gets its lyrics: a port of LyricsRepository.kt.
 *
 * - Every enabled source is asked at the same time, but their answers are
 *   taken in priority order: a lower source finishing first never preempts a
 *   higher one still pending.
 * - A word-timed answer wins outright. Otherwise the highest-priority timed
 *   answer is taken, unless "prefer syllable timing" is on, in which case
 *   the search carries on for a word-timed one and the line-timed answer is
 *   kept as a fallback.
 * - Before anyone is asked, BiniLyrics names the recording (an ISRC, in at
 *   most 2.5 s), so lrc.red and LyricsPlus can ask by recording, not name.
 * - Genius (a scraper) is only asked once every source above it has missed.
 */

export interface LyricsTrack {
  videoId: string;
  title: string;
  artist: string;
  durationMs: number;
  album: string | null;
}

export type LyricsResultSource = LyricsSourceId | 'local';

export interface LyricsResult {
  source: LyricsResultSource;
  label: string;
  lines: LyricLine[];
  /** What am-lyrics renders: the provider's own TTML, or ours written from the lines. */
  ttml: string;
  /** The provider's `.lrc` document, or serialized `.lrc` from the lines. */
  lrc?: string;
  /** Native wire format the winning provider returned (`ttml` vs `lrc`). */
  rawFormat?: 'ttml' | 'lrc';
  wordSynced: boolean;
  synced: boolean;
}

/** One provider's part in a lookup, for the provider picker. */
export type SourceState = 'pending' | 'found' | 'missing';

const IDENTIFY_TIMEOUT_MS = 2500;
const CACHE_TTL_MS = 12 * 60 * 60_000;

/** The recording behind a video id, once something worked it out (bounded, memory only). */
const isrcs = new Map<string, string>();
function remember(videoId: string, isrc: string | null | undefined) {
  if (!isrc || !videoId) return;
  isrcs.delete(videoId);
  isrcs.set(videoId, isrc);
  if (isrcs.size > 100) isrcs.delete(isrcs.keys().next().value!);
}

const cache = new Map<string, { at: number; result: LyricsResult | null }>();

/** Drops every remembered answer: a newly allowed host may have what was missing. */
export function forgetLyrics() {
  cache.clear();
}

export function toResult(source: LyricsResultSource, parsed: Parsed): LyricsResult {
  const lines = withBackgroundVocals(parsed.lines);
  const rawFormat: 'ttml' | 'lrc' = parsed.ttml !== null ? 'ttml' : 'lrc';
  return {
    source,
    label: source === 'local' ? translateUi('ui.local_storage') : isOwnSource(source) ? sourceLabel(sourceById(source)) : (sourceById(source)?.label ?? source),
    lines,
    ttml: parsed.ttml ?? writeTtml(lines),
    lrc: parsed.lrc ?? writeLrc(lines),
    rawFormat,
    wordSynced: lines.some((l) => l.words.length),
    synced: lines.some((l) => l.timeMs > 0 || l.words.length),
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

/**
 * Another device's lookup of the same track (Auden Connect's phone): a
 * result or null for "none anywhere", or undefined when there was nobody to
 * ask or no answer in time, which leaves the lookup to this computer.
 */
export type PeerLyrics = (track: LyricsTrack) => Promise<LyricsResult | null | undefined>;
let peerLyrics: PeerLyrics | null = null;

export function setPeerLyrics(peer: PeerLyrics | null) {
  peerLyrics = peer;
}

/** A result built from lines another device already found and cleaned up. */
export function sharedResult(source: LyricsSourceId, label: string, lines: LyricLine[]): LyricsResult {
  return {
    source,
    label,
    lines,
    ttml: writeTtml(lines),
    wordSynced: lines.some((l) => l.words.length),
    synced: lines.some((l) => l.timeMs > 0 || l.words.length),
  };
}

export interface LookupOptions {
  /** Ask this one provider only: the panel's provider picker. */
  only?: LyricsSourceId;
  /** Skip saved local sidecar lyrics (used when downloading fresh lyrics). */
  ignoreLocal?: boolean;
  onSource?: (source: LyricsSourceId, state: SourceState) => void;
  /**
   * Stop waiting for slower providers after this long and answer with the best found so far (a
   * line-synced or plain result beats losing everything to one hung mirror). The batch uses it.
   */
  settleAfterMs?: number;
  /** Ask these providers, in this order, instead of the current settings (a batch snapshots them at its start). */
  sequence?: readonly LyricsSourceId[];
  /**
   * Ask the providers afresh: a remembered answer is not used, and neither is the download's saved copy
   * (a batch looks every song up; a saved copy would be stored back as if it came from a provider).
   */
  fresh?: boolean;
}

async function lookupSavedLocalLyrics(videoId: string, savedPath: string | null): Promise<LyricsResult | null> {
  if (!videoId || !savedPath || !desktop?.downloads?.readLyrics) return null;
  const saved = await desktop.downloads.readLyrics(savedPath).catch(() => null);
  if (!saved) return null;
  const parsed = parseSavedLyrics(saved.ext, saved.content);
  return parsed?.lines.some((l) => l.text.trim()) && !isInstrumentalNotice(parsed.lines)
    ? toResult('local', parsed)
    : null;
}

export async function lookupLyrics(
  track: LyricsTrack,
  { only, ignoreLocal, onSource, settleAfterMs, sequence: given, fresh }: LookupOptions = {},
): Promise<LyricsResult | null> {
  const savedPath = !only && !ignoreLocal && !fresh ? (useDownloads.getState().downloaded[track.videoId] ?? null) : null;
  const sequence = only ? [only] : [...(given ?? enabledSources())];
  if (!sequence.length && !savedPath) return null;
  const { preferSyllables } = useLyricsSettings.getState();
  // preferSyllables picks a different winner from the same answers, so it is part of the key.
  const key = `${track.videoId}|${track.durationMs}|${track.title}|${track.artist}|${only ?? ''}|${savedPath ?? ''}|${sequence.join(',')}|${preferSyllables}`;
  const cached = cache.get(key);
  if (!fresh && cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.result;

  const localLyrics = await lookupSavedLocalLyrics(track.videoId, savedPath);
  if (localLyrics) {
    cache.set(key, { at: Date.now(), result: localLyrics });
    return localLyrics;
  }
  // One device asks the lyrics servers, not two: a connected phone answers
  // from its own lookup. A provider picked by hand is still asked from here, and so is a fresh
  // lookup (a batch), which wants this device's own answers.
  if (!only && !fresh && peerLyrics) {
    const shared = await peerLyrics(track).catch(() => undefined);
    if (shared !== undefined) {
      if (shared && shared.source !== 'local') onSource?.(shared.source, 'found');
      cache.set(key, { at: Date.now(), result: shared });
      return shared;
    }
  }
  if (!sequence.length) return null;
  // Offline mode's "Look up lyrics" switch: a provider picked by hand is still asked.
  if (!only && !mayLookUpLyrics(currentOfflinePolicy())) return null;

  const query: providers.LyricsQuery = {
    videoId: track.videoId,
    title: forLyricsSearch(track.title),
    artist: artistForLyricsSearch(track.artist),
    durationMs: track.durationMs,
    album: track.album,
    isrc: isrcs.get(track.videoId) ?? null,
  };
  let hit: providers.BiniHit | null = null;
  if (!query.isrc && sequence.includes('bini')) {
    hit = await withTimeout(providers.biniIdentify(query).catch(() => null), IDENTIFY_TIMEOUT_MS);
    if (hit?.isrc) {
      remember(track.videoId, hit.isrc);
      query.isrc = hit.isrc;
    }
  }

  const documents = new Map<string, Promise<string | null>>();
  const get: providers.SharedGet = (url) => {
    let pending = documents.get(url);
    if (!pending) {
      pending = lyricsGet(url);
      documents.set(url, pending);
    }
    return pending;
  };

  const fetchFrom = (source: LyricsSourceId): Promise<Parsed | null> => {
    switch (source) {
      case 'lrc-red':
        return providers.lrcRed(query, get);
      case 'bini':
        return providers.bini(query, get, hit).then((found) => {
          remember(track.videoId, found?.isrc);
          return found;
        });
      case 'better-lyrics':
        return providers.betterLyrics(query);
      case 'better-lyrics-portato':
        return providers.betterLyricsPortato(query);
      case 'lyrics-plus':
        return providers.lyricsPlus(query);
      case 'unison':
        return providers.unison(query);
      case 'youtube-captions':
        return providers.youtubeCaptions(query);
      case 'youtube-music':
        return providers.youtubeMusicLyrics(query);
      case 'kugou':
        return providers.kugou(query);
      case 'lrclib':
        return providers.lrclib(query);
      case 'genius':
        return providers.genius(query);
      case 'folder':
      case 'own':
        // The listener's own words are not looked up (auden/lyrics/own.ts).
        return Promise.resolve(null);
    }
  };

  /** Every answer that has arrived, for settling early on what is already in hand. */
  const finished = new Map<LyricsSourceId, LyricsResult | null>();
  const run = (source: LyricsSourceId) => {
    onSource?.(source, 'pending');
    return fetchFrom(source)
      .catch(() => null)
      .then((parsed) => {
        // An instrumental's notice is no lyrics, from whichever source relays it (QQ through Portato, KuGou).
        const result = parsed?.lines.some((l) => l.text.trim()) && !isInstrumentalNotice(parsed.lines) ? toResult(source, parsed) : null;
        finished.set(source, result);
        onSource?.(source, result ? 'found' : 'missing');
        return result;
      });
  };

  // Genius starts lazily: only if it's reached.
  const racing = sequence.map((source) => ({ source, job: source === 'genius' ? null : run(source) }));
  let lineSynced: LyricsResult | null = null;
  let plain: LyricsResult | null = null;
  let winner: LyricsResult | null = null;
  const timedOut = Symbol('settle');
  let settledEarly = false;
  const deadline =
    settleAfterMs !== undefined ? new Promise<typeof timedOut>((resolve) => setTimeout(() => resolve(timedOut), settleAfterMs)) : null;
  for (const entry of racing) {
    if (entry.source === 'genius' && (lineSynced || plain)) continue;
    const pending = entry.job ?? run(entry.source);
    const answer = deadline ? await Promise.race([pending, deadline]) : await pending;
    if (answer === timedOut) {
      // One slow provider must not cost the answers that already arrived: best of those, in order.
      const have = sequence.map((source) => finished.get(source)).filter((r): r is LyricsResult => !!r);
      winner = have.find((r) => r.wordSynced) ?? have.find((r) => r.synced) ?? have[0] ?? null;
      settledEarly = true;
      break;
    }
    const found = answer;
    if (!found) continue;
    if (found.wordSynced) {
      winner = found;
      break;
    }
    if (found.synced && !preferSyllables) {
      winner = found;
      break;
    }
    if (found.synced) lineSynced ??= found;
    else plain ??= found;
  }
  winner ??= lineSynced ?? plain;
  // An answer cut short by the deadline is not the final word: the panel, with no deadline, may do better.
  if (!settledEarly) cache.set(key, { at: Date.now(), result: winner });
  return winner;
}
