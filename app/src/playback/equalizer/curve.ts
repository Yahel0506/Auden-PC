// The phone's equaliser curve (shared/.../EqualizerCurve.kt and EqualizerPreset.kt): seven manual bands, a tone pad
// of three more filters, and the preamp that keeps boosts from clipping. Pure numbers; the Web Audio stage reads them.

export type FilterKind = 'bell' | 'lowShelf' | 'highShelf';
export interface FilterSlot {
  kind: FilterKind;
  hz: number;
}

export const MANUAL_BANDS_HZ = [60, 150, 400, 1_000, 2_500, 6_000, 14_000] as const;
export const MANUAL_Q = 1.0;
export const MANUAL_COUNT = 7;
export const TONE_LOW = 7;
export const TONE_MID = 8;
export const TONE_HIGH = 9;
export const SLOTS = 10;
export const MANUAL_RANGE_DB = 12;
export const TONE_STEPS = 5;
export const TONE_DB_PER_STEP = 1.2;

/** Slots 0-6: the manual bands (shelf at each end, bells between); 7-9: the tone pad's low shelf, mid bell and high shelf. */
export const LAYOUT: readonly FilterSlot[] = [
  ...MANUAL_BANDS_HZ.map((hz, i): FilterSlot => ({ kind: i === 0 ? 'lowShelf' : i === MANUAL_BANDS_HZ.length - 1 ? 'highShelf' : 'bell', hz })),
  { kind: 'lowShelf', hz: 250 },
  { kind: 'bell', hz: 1_000 },
  { kind: 'highShelf', hz: 4_000 },
];

export interface EqCurve {
  gainsDb: number[];
  qs: number[];
  preampDb: number;
}

const DEFAULT_Q = 0.707;
const MAKEUP_FRACTION = 0.5;
const RESPONSE_POINTS = 96;

/** The gain of one filter at [hz], in dB: the cookbook responses the phone's biquads have. */
export function sectionGainDb(slot: FilterSlot, gainDb: number, q: number, hz: number): number {
  if (Math.abs(gainDb) < 0.01) return 0;
  const a = 10 ** (gainDb / 40);
  const a2 = a * a;
  const x2 = (hz / slot.hz) ** 2;
  const qq = q * q;
  let magnitude: number;
  if (slot.kind === 'bell') {
    const flat = (1 - x2) * (1 - x2);
    magnitude = Math.sqrt((flat + (x2 * a2) / qq) / (flat + x2 / (a2 * qq)));
  } else {
    const common = (x2 * a) / qq;
    const top = slot.kind === 'lowShelf' ? (a - x2) * (a - x2) + common : (1 - a * x2) * (1 - a * x2) + common;
    const bottom = slot.kind === 'lowShelf' ? (1 - a * x2) * (1 - a * x2) + common : (a - x2) * (a - x2) + common;
    magnitude = a * Math.sqrt(top / bottom);
  }
  return 20 * Math.log10(magnitude);
}

/** Half the tallest boost, taken off: the phone's makeup, so a bass-heavy preset does not clip. */
export function preampFor(gainsDb: number[], qs: number[]): number {
  let peak = 0;
  for (let point = 0; point < RESPONSE_POINTS; point++) {
    const hz = 20 * 1_000 ** (point / (RESPONSE_POINTS - 1));
    let sum = 0;
    for (let slot = 0; slot < SLOTS; slot++) sum += sectionGainDb(LAYOUT[slot]!, gainsDb[slot]!, qs[slot]!, hz);
    if (sum > peak) peak = sum;
  }
  return -peak * MAKEUP_FRACTION;
}

const curveOf = (gainsDb: number[], qs: number[]): EqCurve => ({ gainsDb, qs, preampDb: preampFor(gainsDb, qs) });
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export const FLAT_CURVE: EqCurve = curveOf(new Array<number>(SLOTS).fill(0), new Array<number>(SLOTS).fill(DEFAULT_Q));

/** The seven sliders' curve. */
export function manualCurve(bandsDb: readonly number[]): EqCurve {
  const gains = new Array<number>(SLOTS).fill(0);
  const qs = new Array<number>(SLOTS).fill(DEFAULT_Q);
  for (let band = 0; band < MANUAL_COUNT; band++) {
    gains[band] = clamp(bandsDb[band] ?? 0, -MANUAL_RANGE_DB, MANUAL_RANGE_DB);
    qs[band] = MANUAL_Q;
  }
  return curveOf(gains, qs);
}

/** The tone pad's curve: tilt across (x), contour in the middle (y), wide or focused. */
export function toneCurve(x: number, y: number, focused: boolean): EqCurve {
  const gains = new Array<number>(SLOTS).fill(0);
  const qs = new Array<number>(SLOTS).fill(DEFAULT_Q);
  const tilt = clamp(x, -TONE_STEPS, TONE_STEPS) * TONE_DB_PER_STEP;
  const contour = clamp(y, -TONE_STEPS, TONE_STEPS) * TONE_DB_PER_STEP;
  gains[TONE_LOW] = -tilt;
  gains[TONE_HIGH] = tilt;
  gains[TONE_MID] = contour;
  const shelfQ = focused ? 0.9 : 0.5;
  qs[TONE_LOW] = shelfQ;
  qs[TONE_HIGH] = shelfQ;
  qs[TONE_MID] = focused ? 2.2 : 0.7;
  return curveOf(gains, qs);
}

export const PRESETS = {
  FLAT: [0, 0, 0, 0, 0, 0, 0],
  ACOUSTIC: [3, 1.5, 0, 1.5, 2.5, 2, 1],
  BASS_BOOST: [6, 4, 1.5, 0, 0, 0, 0],
  BASS_CUT: [-6, -4, -1.5, 0, 0, 0, 0],
  VOCAL: [-3, -1.5, 1, 3.5, 3, 1, -1],
  TREBLE_BOOST: [0, 0, 0, 0, 1.5, 3.5, 5],
  TREBLE_CUT: [0, 0, 0, 0, -1.5, -3.5, -5],
  LOUDNESS: [6, 3.5, 0, -1.5, -1, 2, 5],
  SPOKEN_WORD: [-5, -2.5, 1.5, 4, 3.5, 1.5, -2],
  ELECTRONIC: [5, 3, -1, 0, 1, 3, 4],
  ROCK: [4, 2.5, -1, -1.5, 1, 3, 3.5],
  HIP_HOP: [6, 4, 0.5, -1, 0.5, 2, 2.5],
  JAZZ: [3, 1.5, 0, 1, 1.5, 2, 2.5],
  CLASSICAL: [3, 2, 0, 0, 1, 2.5, 3],
  SMALL_SPEAKERS: [5, 4, 2, 0.5, 0, -1, -2],
  LATE_NIGHT: [3, 1, 0, 1.5, 1, -1, -3],
} as const;
export type EqPresetName = keyof typeof PRESETS | 'CUSTOM';
export const PRESET_NAMES = Object.keys(PRESETS) as (keyof typeof PRESETS)[];

/** Which preset [bands] are, or CUSTOM: the phone's tolerance of 0.05 dB. */
export function presetMatching(bands: readonly number[]): EqPresetName {
  return PRESET_NAMES.find((name) => PRESETS[name].every((v, i) => Math.abs(v - (bands[i] ?? NaN)) < 0.05)) ?? 'CUSTOM';
}
