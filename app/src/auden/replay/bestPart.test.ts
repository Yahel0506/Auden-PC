import { describe, expect, it } from 'vitest';
import {
  chorusMs,
  fallbackMs,
  heatmapFromMarkers,
  peakMs,
  pickBestPart,
  snap,
  type Heatmap,
  type TimedLine,
} from './bestPart';

/** A four-minute song in YouTube's hundred equal segments. */
const segment = 2_400;

/** How a real curve looks: hot at the very start, sagging, with the chorus standing up out of the sag. */
function decaying(bumpFrom?: number, bumpTo?: number): Heatmap {
  return {
    segmentMs: segment,
    intensity: Array.from({ length: 100 }, (_, i) => {
      const base = i === 0 ? 1 : 0.6 - 0.003 * i;
      const bump = bumpFrom !== undefined && bumpTo !== undefined && i >= bumpFrom && i <= bumpTo ? 0.25 : 0;
      return base + bump;
    }),
  };
}

describe('the heat curve', () => {
  it('is read from the markers, each segment of the same length', () => {
    const markers = decaying(40, 50).intensity.map((heat, i) => ({
      startMillis: i * segment,
      durationMillis: segment,
      intensityScoreNormalized: heat,
    }));
    const heat = heatmapFromMarkers(markers);
    expect(heat).not.toBeNull();
    expect(heat!.segmentMs).toBe(segment);
    expect(heat!.intensity).toHaveLength(100);
    expect(heat!.intensity[0]).toBe(1);
  });

  it('a video with too few markers has no curve', () => {
    expect(heatmapFromMarkers(Array.from({ length: 6 }, (_, i) => ({ startMillis: i, durationMillis: segment, intensityScoreNormalized: 0.5 })))).toBeNull();
  });

  it('heat is kept within 0..1 and markers are put in time order', () => {
    const heat = heatmapFromMarkers([
      ...Array.from({ length: 9 }, (_, i) => ({ startMillis: (i + 1) * segment, durationMillis: segment, intensityScoreNormalized: 0.5 })),
      { startMillis: 0, durationMillis: segment, intensityScoreNormalized: 7 },
    ]);
    expect(heat!.intensity[0]).toBe(1);
    expect(heat!.intensity.every((v) => v >= 0 && v <= 1)).toBe(true);
  });
});

describe('the best part from the curve', () => {
  it('the chorus bump wins over the hot opening, starting where the bump climbs', () => {
    const start = peakMs(decaying(40, 50), 240_000);
    expect(start).not.toBeNull();
    expect(start!).toBeGreaterThanOrEqual(38 * segment);
    expect(start!).toBeLessThanOrEqual(41 * segment);
  });

  it('a flat curve has no best part', () => {
    expect(peakMs({ segmentMs: segment, intensity: Array.from({ length: 100 }, () => 0.4) }, 240_000)).toBeNull();
  });

  it('a short song has no best part', () => {
    expect(peakMs(decaying(40, 50), 50_000)).toBeNull();
  });

  it('a bump in the last half minute does not count', () => {
    // 97..99 is the final seven seconds of a four-minute song.
    expect(peakMs(decaying(97, 99), 240_000)).toBeNull();
  });
});

const lyrics: TimedLine[] = [
  { timeMs: 10_000, text: 'Woke up early in the morning' },
  { timeMs: 14_000, text: 'Coffee on the window sill' },
  { timeMs: 18_000, text: 'Every road is getting longer' },
  { timeMs: 22_000, text: '' },
  { timeMs: 30_000, text: 'Hold on to me' },
  { timeMs: 34_000, text: 'Never let go' },
  { timeMs: 50_000, text: 'Streetlights humming out of tune' },
  { timeMs: 54_000, text: 'Somebody singing on the bus' },
  { timeMs: 70_000, text: 'Hold on to me' },
  { timeMs: 74_000, text: 'Never let go' },
  { timeMs: 110_000, text: 'Hold on, to me!' },
  { timeMs: 114_000, text: 'Never let go' },
];

describe('the best part from the words', () => {
  it('the chorus is where the most repeated lines first come', () => {
    expect(chorusMs(lyrics, 180_000)).toBe(30_000);
  });

  it('words that never repeat have no chorus', () => {
    const verses = lyrics.filter((l) => !l.text.includes('Hold') && !l.text.includes('Never'));
    expect(chorusMs(verses, 180_000)).toBeNull();
  });

  it('a song shorter than a minute has no chorus', () => {
    expect(chorusMs(lyrics, 50_000)).toBeNull();
  });

  it('the start is pulled back to a line beginning, preferring the earlier line', () => {
    expect(snap(96_000, [95_200, 96_500])).toBe(94_950);
    // No line nearby: a second early.
    expect(snap(96_000, [10_000, 200_000])).toBe(95_000);
  });
});

describe('picking the best part', () => {
  it('the curve is trusted before the words, and the words before the fallback', () => {
    expect(pickBestPart(decaying(40, 50), lyrics, 240_000).source).toBe('HEATMAP');
    expect(pickBestPart(null, lyrics, 240_000).source).toBe('LYRICS');
    expect(pickBestPart({ segmentMs: segment, intensity: Array.from({ length: 100 }, () => 0.4) }, lyrics, 240_000).source).toBe('LYRICS');
    const nothing = pickBestPart(null, [], 200_000);
    expect(nothing).toEqual({ startMs: 60_000, source: 'FALLBACK' });
  });

  it('the fallback is past the intro and before the last half minute', () => {
    expect(fallbackMs(0)).toBe(45_000);
    expect(fallbackMs(40_000)).toBe(0);
    // A minute-long song: 30% would be inside the intro, so it is held at 20 seconds.
    expect(fallbackMs(61_000)).toBe(20_000);
    // A long one: 30% in, still well clear of the last half minute.
    expect(fallbackMs(300_000)).toBe(90_000);
  });
});
