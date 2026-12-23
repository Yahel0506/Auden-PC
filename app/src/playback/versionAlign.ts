import { fetchTrackAudio } from './automix/fetchAudio';

/**
 * Smart audio alignment (VersionAudioAligner.kt): when YouTube gives no time map for a song/video switch, the two
 * cuts' loudness envelopes (40 ms windows every 10 ms) are cross-correlated over their opening 45 seconds, and the
 * lag of the best match, if it is convincing, is the shift to land by. Confidence below 0.40, or a peak pinned to the
 * edge of what could be searched, means no shift (the phone's own refusals).
 */
export const HOP_MS = 10;
export const WIN_MS = 40;
export const MAX_LAG_SEC = 40;
export const MIN_CONFIDENCE = 0.4;
const MIN_OVERLAP_FRAMES = 300;
const OPENING_SEC = 45;
/** Enough of a file's start for 45 s of any audio YouTube serves. */
const OPENING_BYTES = 2 * 1024 * 1024;

export function energyEnvelope(samples: Float32Array, sampleRate: number): Float32Array {
  const hop = Math.max(1, Math.floor((sampleRate * HOP_MS) / 1000));
  const win = Math.max(hop, Math.floor((sampleRate * WIN_MS) / 1000));
  const frames = Math.max(0, Math.floor((samples.length - win) / hop));
  const env = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let j = i * hop; j < i * hop + win; j++) sum += samples[j]! * samples[j]!;
    env[i] = Math.sqrt(sum / win);
  }
  return env;
}

export interface Correlation {
  lagFrames: number;
  confidence: number;
  floor: number;
  ceiling: number;
}

/** Normalised cross-correlation of the two envelopes at every lag; positive lag: the target's moment comes later. */
export function crossCorrelate(source: Float32Array, target: Float32Array): Correlation {
  if (!source.length || !target.length) return { lagFrames: 0, confidence: 0, floor: 0, ceiling: 0 };
  const maxLag = Math.floor((MAX_LAG_SEC * 1000) / HOP_MS);
  const floor = Math.max(-maxLag, -(source.length - MIN_OVERLAP_FRAMES));
  const ceiling = Math.min(maxLag, target.length - MIN_OVERLAP_FRAMES);
  let bestLag = 0;
  let best = -1;
  for (let lag = floor; lag <= ceiling; lag++) {
    const s0 = Math.max(0, -lag);
    const t0 = Math.max(0, lag);
    const n = Math.min(source.length - s0, target.length - t0);
    if (n < MIN_OVERLAP_FRAMES) continue;
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let i = 0; i < n; i++) {
      const a = source[s0 + i]!;
      const b = target[t0 + i]!;
      sa += a;
      sb += b;
      saa += a * a;
      sbb += b * b;
      sab += a * b;
    }
    const denom = Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n));
    if (denom > 1e-6) {
      const r = (sab - (sa * sb) / n) / denom;
      if (r > best) {
        best = r;
        bestLag = lag;
      }
    }
  }
  return { lagFrames: bestLag, confidence: best, floor, ceiling };
}

/** The shift in ms, or null when the match is not to be trusted. */
export function offsetFromEnvelopes(source: Float32Array, target: Float32Array): number | null {
  const c = crossCorrelate(source, target);
  if (c.confidence < MIN_CONFIDENCE) return null;
  if (c.lagFrames === c.floor || c.lagFrames === c.ceiling) return null;
  return c.lagFrames * HOP_MS;
}

const cache = new Map<string, number>();

async function openingEnvelope(videoId: string): Promise<Float32Array | null> {
  const { bytes } = await fetchTrackAudio(videoId, undefined, { maxBytes: OPENING_BYTES, allowLocal: true });
  const ctx = new OfflineAudioContext({ numberOfChannels: 1, length: 1, sampleRate: 11_025 });
  const buffer = await ctx.decodeAudioData(bytes.slice(0));
  const mono = buffer.getChannelData(0).subarray(0, Math.floor(OPENING_SEC * buffer.sampleRate));
  return mono.length ? energyEnvelope(mono, buffer.sampleRate) : null;
}

/** Measures how far into [targetId] the moment that is at the start of [sourceId] falls; cached both ways. */
export async function measureVersionOffsetMs(sourceId: string, targetId: string): Promise<number | null> {
  if (sourceId === targetId) return 0;
  const cached = cache.get(`${sourceId}>${targetId}`);
  if (cached !== undefined) return cached;
  try {
    const [a, b] = await Promise.all([openingEnvelope(sourceId), openingEnvelope(targetId)]);
    if (!a || !b) return null;
    const offset = offsetFromEnvelopes(a, b);
    if (offset === null) return null;
    cache.set(`${sourceId}>${targetId}`, offset);
    cache.set(`${targetId}>${sourceId}`, -offset);
    return offset;
  } catch {
    return null;
  }
}
