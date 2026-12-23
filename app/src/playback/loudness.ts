/**
 * Volume normalisation as the phone does it (PlaybackService.loudnessGainMb): YouTube's own loudness figure for the
 * track, in dB, turned into the gain that brings it to the reference, kept between -15 dB and +3 dB.
 */
export const MIN_LOUDNESS_GAIN_MB = -1500;
export const MAX_LOUDNESS_GAIN_MB = 300;

/** The linear gain for a track whose YouTube loudness is [loudnessDb]; exactly 1 when off or unknown. */
export function loudnessGain(loudnessDb: number | null | undefined, enabled: boolean): number {
  if (!enabled || loudnessDb == null || !Number.isFinite(loudnessDb)) return 1;
  const mb = Math.min(Math.max(Math.round(-loudnessDb * 100), MIN_LOUDNESS_GAIN_MB), MAX_LOUDNESS_GAIN_MB);
  return 10 ** (mb / 2000);
}
