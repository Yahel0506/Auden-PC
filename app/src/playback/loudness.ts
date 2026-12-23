/**
 * Volume normalisation as the phone does it (PlaybackService.loudnessGainMb): YouTube's own loudness figure for the
 * track, in dB, turned into the gain that brings it to the reference, kept between -15 dB and +3 dB.
 */
export const MIN_LOUDNESS_GAIN_MB = -1500;
export const MAX_LOUDNESS_GAIN_MB = 300;

interface LoudnessInfo {
  streaming_data?: { adaptive_formats?: { has_audio?: boolean; has_video?: boolean; bitrate?: number; loudness_db?: number }[] } | null;
  player_config?: { audio_config?: { loudness_db?: number } } | null;
}

/**
 * YouTube's loudness figure for a song: the best audio format's own, as the phone reads it, since most clients no longer
 * give one for the whole song. That one is what is left when no format carries its own.
 */
export function loudnessOf(info: LoudnessInfo): number | null {
  const own = (info.streaming_data?.adaptive_formats ?? [])
    .filter((f) => f.has_audio && !f.has_video && typeof f.loudness_db === 'number')
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]?.loudness_db;
  return own ?? info.player_config?.audio_config?.loudness_db ?? null;
}

/** The linear gain for a track whose YouTube loudness is [loudnessDb]; exactly 1 when off or unknown. */
export function loudnessGain(loudnessDb: number | null | undefined, enabled: boolean): number {
  if (!enabled || loudnessDb == null || !Number.isFinite(loudnessDb)) return 1;
  const mb = Math.min(Math.max(Math.round(-loudnessDb * 100), MIN_LOUDNESS_GAIN_MB), MAX_LOUDNESS_GAIN_MB);
  return 10 ** (mb / 2000);
}
