// The transitions the listener can ask for by name (the phone's 2.5.1, MixChoice.kt and CrossfadeController.kt's
// rideFallbackBassHandoff and rideEchoOut): which of them a pair can take, and the curves of the two that are not
// AutoMix's own, the bass swap and the echo.
import { MIX_CHOICES, type MixChoice } from '@/state/mixChoice';
import type { TrackAnalysis } from '../analysis/types';
import { BEATS_PER_BAR } from './grid';
import { pairStyle } from './transition-scheduler';

/** What a pair ends up with: every choice but AUTO, which is always answered with one of the others. */
export type MixMode = Exclude<MixChoice, 'AUTO'>;

const AS_MODE = { blend: 'BLEND', filter: 'FILTER', crossfade: 'CROSSFADE' } as const;

/**
 * The transition [choice] gives this pair. [from] is the analysis of the outgoing side (asOutgoing) and [loop] whether
 * their bars can be looped over each other. A pair that can't take the choice gets Automix's own.
 */
export function resolveMix(choice: MixChoice, from: TrackAnalysis | null, to: TrackAnalysis | null, loop: boolean): MixMode {
  if (choice === 'NONE') return 'NONE';
  if (!from || !to || choice === 'CROSSFADE') return 'CROSSFADE';
  const own = AS_MODE[pairStyle(from, to)];
  if (choice === 'BLEND' && own === 'BLEND') return 'BLEND';
  if ((choice === 'FILTER' || choice === 'BASS' || choice === 'ECHO') && own !== 'CROSSFADE') return choice;
  return loop ? 'LOOP' : own;
}

/** The choices this pair can take, for the overview's menu; the rest are shown dimmed there. */
export function availableMixes(from: TrackAnalysis | null, to: TrackAnalysis | null, loop: boolean): MixChoice[] {
  return MIX_CHOICES.filter((c) => c === 'AUTO' || (c === 'LOOP' ? loop : resolveMix(c, from, to, false) === c));
}

// ---- The curves -------------------------------------------------------------

const OPEN_HZ = 20_000;
const OFF_HZ = 20;
const BASS_SWAP_HZ = 200;
const SWAP_BEATS = 0.5;
const ENTRY_SHAPE = 0.35;
const BASS = { swapAt: 0.43, openBy: 0.38, entryHz: 900, floorHz: 1600, shape: 0.8 };
const ECHO = { at: 0.5, openBy: 0.52, entryHz: 1200, killBeats: 4, swapAt: 0.58 };
/** The longest beat an echo repeats at; a slower song's repeats come this often. */
export const MAX_ECHO_SEC = 1;

/** Geometric, since a cutoff moving in equal Hz steps lurches through the bottom of its range. */
const glide = (from: number, to: number, amount: number) => from * (to / from) ** Math.min(1, Math.max(0, amount));
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export interface Gesture {
  /** Where the low end changes hands, 0..1 of the overlap. */
  swapAt: number;
  /** Where the dry outgoing song stops feeding the echo, for ECHO. */
  echoAt: number | null;
  /** Where the send to the echo starts to open. */
  echoFrom: number | null;
  outGain: (p: number) => number;
  inGain: (p: number) => number;
  outHighpass: (p: number) => number;
  outLowpass: (p: number) => number;
  inHighpass: (p: number) => number;
}

/** The bass swap's or the echo's curves over an overlap of [bars], each a function of its progress 0..1. */
export function gestureOf(kind: 'BASS' | 'ECHO', bars: number): Gesture {
  const beats = Math.max(1, bars) * BEATS_PER_BAR;
  // Whatever happens happens on a bar, never at either end of the overlap.
  const onBar = (at: number) => (bars < 2 ? at : Math.min(bars - 1, Math.max(1, Math.round(at * bars))) / bars);
  const width = SWAP_BEATS / beats;
  const handover = (p: number, at: number) => clamp01((p - (at - width)) / width);
  const bass = (amount: number) => glide(OFF_HZ, BASS_SWAP_HZ, amount);
  const { openBy, entryHz } = kind === 'BASS' ? BASS : ECHO;
  const openAt = onBar(openBy);
  const entry = (p: number) => glide(OFF_HZ, entryHz, clamp01(1 - p / openAt) ** ENTRY_SHAPE);
  const inGain = (p: number) => Math.sin((clamp01(p) ** 0.8 * Math.PI) / 2);
  if (kind === 'BASS') {
    const at = onBar(BASS.swapAt);
    return {
      swapAt: at,
      echoAt: null,
      echoFrom: null,
      outGain: (p) => Math.cos((clamp01(p) ** 1.6 * Math.PI) / 2),
      inGain,
      outHighpass: (p) => bass(handover(p, at)),
      outLowpass: (p) => glide(OPEN_HZ, BASS.floorHz, clamp01((p - at) / (1 - at)) ** BASS.shape),
      inHighpass: (p) => Math.max(entry(p), bass(1 - handover(p, at))),
    };
  }
  const at = onBar(ECHO.at);
  const swapIn = onBar(ECHO.swapAt);
  return {
    swapAt: at,
    echoAt: at,
    echoFrom: Math.max(0, at - 1 / beats),
    // Whole until the echo's beat, then gone over a bar: from there only the repeats go on.
    outGain: (p) => 1 - clamp01(((p - at) * beats) / ECHO.killBeats),
    inGain,
    outHighpass: (p) => bass(handover(p, at)),
    outLowpass: () => OPEN_HZ,
    inHighpass: (p) => Math.max(entry(p), bass(1 - handover(p, swapIn))),
  };
}

/** [f] over the overlap as a value curve for an AudioParam. */
export function curveOf(f: (p: number) => number, points = 257): Float32Array<ArrayBuffer> {
  const out = new Float32Array(new ArrayBuffer(points * 4));
  for (let i = 0; i < points; i++) out[i] = f(i / (points - 1));
  return out;
}
