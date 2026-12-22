import { qualityOf } from '@/shell/quality';
import type { StreamStats } from '@/playback/youtube/engine';

/**
 * The line Discord shows over the sleeve for a premium stream (DiscordAudioQuality.kt):
 * "Lossless · FLAC · 24-bit · 96 kHz · Stereo". An ordinary lossy stream gets none, so
 * the card only calls attention to a measured premium format.
 */
export function discordAudioQualityLine(
  stream: Pick<StreamStats, 'codec' | 'bitDepth' | 'sampleRateHz' | 'bitrateKbps' | 'channels'> | null | undefined,
): string | null {
  if (!stream) return null;
  const quality = qualityOf(stream, false);
  const label = quality === 'dolby' ? '◗◖ Dolby Atmos' : quality === 'hi-res' ? 'Hi-Res Lossless' : quality === 'lossless' ? 'Lossless' : null;
  if (!label) return null;
  const parts = [label];
  if (stream.codec) parts.push(stream.codec);
  if (stream.bitrateKbps && stream.bitrateKbps > 0) parts.push(`${Math.round(stream.bitrateKbps)} kbps`);
  if (stream.bitDepth && stream.bitDepth > 0) parts.push(`${stream.bitDepth}-bit`);
  if (stream.sampleRateHz && stream.sampleRateHz > 0) parts.push(`${(stream.sampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz`);
  if (stream.channels && stream.channels > 0) parts.push(stream.channels === 1 ? 'Mono' : stream.channels === 2 ? 'Stereo' : `${stream.channels} ch`);
  return parts.join(' · ');
}
