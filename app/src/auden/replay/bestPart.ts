/**
 * Where a song's best part starts, for the year story: the "Most replayed" curve, else the chorus in the
 * lyrics, else a fixed point. Worked out from what other people do with the song and from its words, never
 * from its audio. Pure: the phone's JSON walk over a YouTube answer is left to the caller, which hands in
 * the marker list.
 */

/** YouTube's "Most replayed" curve for a video: how much each [segmentMs] stretch is replayed, 0..1. */
export interface Heatmap {
  segmentMs: number;
  intensity: number[];
}

export const heatmapDurationMs = (heat: Heatmap): number => heat.segmentMs * heat.intensity.length;

export interface HeatMarker {
  startMillis: number;
  durationMillis: number;
  /** Normalised heat, 0..1. */
  intensityScoreNormalized: number;
}

/** A lyric line as the lyrics model has it; only the timing and text are read here. */
export interface TimedLine {
  timeMs: number;
  text: string;
}

export type BestPartSource = 'HEATMAP' | 'LYRICS' | 'FALLBACK';

export interface BestPartStart {
  startMs: number;
  source: BestPartSource;
}

/** Nothing in a song's opening seconds counts: everyone "replays" the start. */
export const SKIP_HEAD_MS = 5_000;
/** A best part needs some song left after it to be a clip at all. */
export const SKIP_TAIL_MS = 30_000;
/** Interludes and skits have no best part to skip to. */
export const MIN_SONG_MS = 60_000;

const MIN_MARKERS = 10;
const MIN_RISE = 0.08;
const MIN_LIFT = 0.03;
const SMOOTH_HALF_MS = 4_500;
const TREND_HALF_MS = 45_000;
const TREND_FLOOR = 0.05;
const FALLBACK_SHARE = 0.3;
const FALLBACK_MIN_MS = 20_000;
const FALLBACK_UNKNOWN_MS = 45_000;

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

/**
 * The heat curve from a video's heat markers, or null when there are too few to chart. The segments are
 * equal (a hundredth of the video each); the median length is taken in case the last one is cut short.
 */
export function heatmapFromMarkers(markers: readonly HeatMarker[]): Heatmap | null {
  if (markers.length < MIN_MARKERS) return null;
  const sorted = [...markers]
    .map((m) => ({ start: m.startMillis, length: m.durationMillis, heat: Math.min(1, Math.max(0, m.intensityScoreNormalized)) }))
    .sort((a, b) => a.start - b.start);
  const segment = median(sorted.map((m) => m.length));
  if (segment <= 0) return null;
  return { segmentMs: segment, intensity: sorted.map((m) => m.heat) };
}

/**
 * Where the most replayed stretch begins, in ms, for a song [durationMs] long (the curve's own length when 0).
 * Null when nothing stands out or the song is too short. The hottest moment is nearly always the opening,
 * since listeners drift off, so each moment is measured against the median of the curve around it.
 */
export function peakMs(heat: Heatmap, durationMs = 0): number | null {
  const n = heat.intensity.length;
  const seg = heat.segmentMs;
  const duration = durationMs > 0 ? durationMs : heatmapDurationMs(heat);
  if (duration < MIN_SONG_MS || n < MIN_MARKERS) return null;

  const half = Math.max(1, Math.round(SMOOTH_HALF_MS / seg));
  const smooth = Array.from({ length: n }, (_, i) => {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) {
      sum += heat.intensity[j] ?? 0;
      count++;
    }
    return sum / count;
  });
  const wide = Math.max(3, Math.round(TREND_HALF_MS / seg));
  const trend = Array.from({ length: n }, (_, i) => {
    // The opening segment is left out: its heat is everyone pressing play.
    const from = Math.max(i - wide, 1);
    const to = Math.min(i + wide, n - 1);
    const window = smooth.slice(from, to + 1).sort((a, b) => a - b);
    return window[Math.floor(window.length / 2)] ?? 0;
  });

  const rise = (i: number) => (smooth[i] ?? 0) / Math.max(trend[i] ?? 0, TREND_FLOOR) - 1;

  const head = Math.max(SKIP_HEAD_MS, 2 * seg);
  const candidates: number[] = [];
  for (let i = 0; i < n; i++) if (i * seg >= head && i * seg <= duration - SKIP_TAIL_MS) candidates.push(i);
  if (candidates.length === 0) return null;
  const candidateSet = new Set(candidates);
  let peak = candidates[0]!;
  for (const i of candidates) if (rise(i) > rise(peak)) peak = i;
  if (rise(peak) < MIN_RISE || (smooth[peak] ?? 0) - (trend[peak] ?? 0) < MIN_LIFT) return null;

  // Back from the peak to where the heat starts climbing towards it: half the peak's rise.
  const floor = rise(peak) * 0.5;
  let start = peak;
  while (candidateSet.has(start - 1) && rise(start - 1) >= floor) start--;
  // The smoothed curve climbs gradually; the raw segments say where it jumps.
  let jump = start;
  for (let i = start; i <= peak; i++) {
    if ((heat.intensity[i] ?? 0) / Math.max(trend[i] ?? 0, TREND_FLOOR) - 1 >= floor) {
      jump = i;
      break;
    }
  }
  return jump * seg;
}

const normalizeText = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The first time the chorus comes round, from timed lines: the earliest line of the most repeated lyric,
 * walked back over the lines of its block that come before it. Null when nothing repeats.
 */
export function chorusMs(lines: readonly TimedLine[], durationMs: number): number | null {
  if (durationMs >= 1 && durationMs < MIN_SONG_MS) return null;
  const timed = lines.filter((l) => l.timeMs >= 0 && l.text.trim() !== '');
  if (timed.length < 4) return null;
  const keys = timed.map((l) => normalizeText(l.text));
  const counts = new Map<string, number>();
  for (const k of keys) if (k.length >= 4) counts.set(k, (counts.get(k) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  if (most < 2) return null;
  const limit = durationMs > 0 ? durationMs - SKIP_TAIL_MS : Number.POSITIVE_INFINITY;
  const first = keys.findIndex(
    (k, i) => counts.get(k) === most && (timed[i]?.timeMs ?? -1) >= SKIP_HEAD_MS && (timed[i]?.timeMs ?? Infinity) <= limit,
  );
  if (first < 0) return null;
  // Walk back over lines that repeat about as often: they are the same block, and a chorus is heard from its first line.
  let start = first;
  while (start - 1 >= 0) {
    const count = counts.get(keys[start - 1] ?? '') ?? 0;
    if (count < 2 || count < most - 1) break;
    if ((timed[start - 1]?.timeMs ?? 0) < SKIP_HEAD_MS || first - start >= 4) break;
    start--;
  }
  return timed[start]?.timeMs ?? null;
}

/**
 * Pulls [targetMs] back to a natural start: a line beginning near it (just before, or a moment after), else a
 * second before it, so a clip does not open mid-word.
 */
export function snap(targetMs: number, lineStarts: readonly number[]): number {
  let best: number | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const t of lineStarts) {
    if (t < targetMs - 4_000 || t > targetMs + 1_500) continue;
    const cost = Math.abs(t - targetMs) + (t > targetMs ? 1_500 : 0);
    if (cost < bestCost) {
      best = t;
      bestCost = cost;
    }
  }
  if (best !== null) return Math.max(0, best - 250);
  return Math.max(0, targetMs - 1_000);
}

/** Somewhere past the intro for a song nothing else could place. */
export function fallbackMs(durationMs: number): number {
  if (durationMs <= 0) return FALLBACK_UNKNOWN_MS;
  if (durationMs < MIN_SONG_MS) return 0;
  return Math.min(Math.max(FALLBACK_MIN_MS, Math.floor(durationMs * FALLBACK_SHARE)), durationMs - SKIP_TAIL_MS);
}

/** The best part of a song: from its heat curve if it has one, else the chorus in its lines, else the fallback. */
export function pickBestPart(heat: Heatmap | null, lines: readonly TimedLine[], durationMs: number): BestPartStart {
  const lineStarts = lines.filter((l) => l.timeMs >= 0).map((l) => l.timeMs);
  const fromHeat = heat ? peakMs(heat, durationMs) : null;
  if (fromHeat !== null) return { startMs: snap(fromHeat, lineStarts), source: 'HEATMAP' };
  const fromLyrics = chorusMs(lines, durationMs);
  if (fromLyrics !== null) return { startMs: snap(fromLyrics, lineStarts), source: 'LYRICS' };
  return { startMs: fallbackMs(durationMs), source: 'FALLBACK' };
}
