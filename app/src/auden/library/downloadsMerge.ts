import type { Track } from '@/data/music/types';

export type DownloadsSource = 'all' | 'downloads' | 'device';

/** What Descargas needs of a song kept on the device. */
export interface DeviceSong {
  videoId: string | null;
  track: Track;
  localUri: string | null;
  sizeBytes: number | null;
  addedAt: number;
}

export interface MergedEntry {
  videoId: string;
  path: string;
  track: Track;
  ext: string;
  sizeBytes: number;
  downloadedAt: number;
  lyricsExt: 'ttml' | 'lrc' | null;
  animatedArtExt: string | null;
  hasCanvas: boolean;
}

/**
 * Mobile's local:downloads as one list: the downloads, then the device's own songs, as the filter says. A song held both
 * ways (a file linked to the YouTube song that was also downloaded) appears once, as the download.
 */
export function mergeDownloads<E extends MergedEntry>(
  downloads: readonly E[],
  device: readonly DeviceSong[],
  downloaded: Record<string, string>,
  source: DownloadsSource,
): MergedEntry[] {
  const out: MergedEntry[] = source === 'device' ? [] : [...downloads];
  if (source === 'downloads') return out;
  for (const item of device) {
    if (source === 'all' && item.videoId && downloaded[item.videoId]) continue;
    const name = item.localUri ?? '';
    out.push({
      videoId: item.track.videoId,
      path: name,
      track: item.track,
      ext: /\.([a-z0-9]{2,5})$/i.exec(name)?.[1]?.toLowerCase() ?? '',
      sizeBytes: item.sizeBytes ?? 0,
      downloadedAt: item.addedAt,
      lyricsExt: null,
      animatedArtExt: null,
      hasCanvas: false,
    });
  }
  return out;
}

/** Only a download can be removed from Descargas; a device file stays where it is. */
export const deletableIds = (selected: Iterable<string>, downloaded: Record<string, string>): string[] =>
  [...selected].filter((id) => downloaded[id]);
