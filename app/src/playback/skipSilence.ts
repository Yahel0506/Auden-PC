/**
 * Skip silence, with the phone's numbers (ExoPlayer's SilenceSkippingAudioProcessor as PlaybackService sets it up):
 * a level of 1024 on the 16-bit scale is silence, and only a run of a full second counts, so a rest inside a song is
 * left alone and the run-in and run-out of a track are collapsed. [SilenceSkipper] is fed one level per animation frame
 * and answers how fast to play now.
 */
export const SILENCE_THRESHOLD = 1024 / 32768;
export const MIN_SILENCE_MS = 1_000;
/** While skipping, the rate to play at: fast enough to pass the dead air in a blink, slow enough to catch the music coming back. */
export const SKIP_RATE = 4;

export class SilenceSkipper {
  private quietSince: number | null = null;

  /** [peak] is the loudest sample of the last frame (0 to 1), [nowMs] a monotonic clock. Returns the playback rate to use. */
  update(peak: number, nowMs: number): number {
    if (peak >= SILENCE_THRESHOLD) {
      this.quietSince = null;
      return 1;
    }
    this.quietSince ??= nowMs;
    return nowMs - this.quietSince >= MIN_SILENCE_MS ? SKIP_RATE : 1;
  }

  reset(): void {
    this.quietSince = null;
  }
}
