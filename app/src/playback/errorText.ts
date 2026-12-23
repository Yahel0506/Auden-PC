import { t } from '@/auden/backup/ui/i18n';

/** The engine's own reasons (English, as they go to the log) and the message that says each one. */
const REASONS: [RegExp, string][] = [
  [/^This file isn’t available here/, 'file_unavailable'],
  [/^Downloaded file is missing/, 'download_missing'],
  [/^Couldn’t play downloaded file/, 'download_failed'],
  [/^The addon has no stream/, 'addon_no_stream'],
  [/^This track isn’t available in your country/, 'region'],
  [/^This track is private/, 'private'],
  [/^The channel behind this track was terminated/, 'terminated'],
  [/^This track needs YouTube Music Premium/, 'premium'],
  [/^This track was removed from YouTube/, 'removed'],
  [/^This clip is no longer available/, 'clip_gone'],
];

/** A playback error in the app's language; one it doesn't know (YouTube's own words) stays as it came. */
export function playbackErrorText(error: string | null): string | null {
  const known = error && REASONS.find(([pattern]) => pattern.test(error));
  return known ? t(`playback_error.${known[1]}` as Parameters<typeof t>[0]) : error;
}
