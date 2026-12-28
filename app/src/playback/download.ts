import { t as translateUi } from '@/auden/backup/ui/i18n';
import { create } from 'zustand';
import { proxied } from '@/addons/media';
import { addonStreamFor, isAddonKey, streamForKey, type ResolvedAddonStream } from '@/addons/resolve';
import { isLossless } from '@/addons/format';
import { fetchTrackLinks } from '@/data/music/api';
import type { Track } from '@/data/music/types';
import { desktop, type DownloadFolderStatus, type DownloadsStorage, type SetDownloadFolderResult } from '@/desktop';
import { queryClient } from '@/lib/queryClient';
import { writeLrc } from '@/lyrics/lrc';
import { lookupForSong } from '@/lyrics/favorite';
import type { LyricsResult } from '@/lyrics/repository';
import { useLyricsUi } from '@/lyrics/useLyrics';
import { fetchTrackAudio } from '@/playback/automix/fetchAudio';
import { fetchManifestAudio } from '@/playback/manifestFile';
import { downloadAnimatedCover, type DownloadedAnimatedArt } from '@/playback/animatedArtDownload';
import { fetchTrackCover, tagAudioFile } from '@/playback/mediaTagger';
import { premiumRouteActive } from '@/playback/youtube/premium';
import { trackLog } from '@/playback/trackLog';
import {
  hasLocalDownload,
  localDownloadUrlForPath,
  persistDownloaded,
  persistDownloadedMeta,
  recordDownloadedList,
  resolveLocalDownload,
  setDownloadedEntry,
  useDownloads,
  type CollectionDownload,
  type DownloadedTrackMeta,
  type ResolvedLocalDownload,
} from '@/playback/downloadedStore';
import { usePlayer } from '@/state/player';
import { toast } from '@/state/toast';

export {
  hasLocalDownload,
  localDownloadUrlForPath,
  resolveLocalDownload,
  useDownloads,
  type CollectionDownload,
  type DownloadedTrackMeta,
  type ResolvedLocalDownload,
};

/**
 * Saving a song for offline (the phone's Download row). On the desktop app,
 * songs land in `Music/BitChord/songs` and matching active-provider lyrics
 * land in `Music/BitChord/lyrics` (`.ttml` or `.lrc`); in a browser, the file
 * goes to its downloads.
 *
 * Quality:
 *  - Auto: an addon's copy when a download-allowed addon answers, else YouTube's best M4A.
 *  - Lossless: strictly a lossless addon copy (FLAC/ALAC/WAV), else YouTube's best M4A.
 *  - High: YouTube's highest-bitrate M4A audio (skips addons).
 *  - Standard: YouTube ~128 kbps M4A audio to save storage (skips addons).
 */
export type DownloadQuality = 'auto' | 'high' | 'lossless' | 'standard';

export interface DownloadSettings {
  quality: DownloadQuality;
  downloadLyrics: boolean;
  /** Each song's animated cover, and its Spotify Canvas, chosen apart (playback/clipDownloads.ts). */
  downloadAnimatedArt: boolean;
  downloadCanvas: boolean;
  /** How many songs of an album or playlist download at once (1-4). */
  concurrency: number;
  /** A downloaded playlist that gains songs in the library downloads them too (the phone's "sync downloaded playlists"). */
  syncDownloadedLists: boolean;
  /** Where a new download is filed inside the download folder (the phone's folder structure). */
  folderTemplate: string;
}

/** The phone's default: `Artist/Album/03 - Song.flac`. */
export const DEFAULT_FOLDER_TEMPLATE = '{albumArtist}/{album}/{track} - {title}';
/** The old flat naming. */
export const FLAT_FOLDER_TEMPLATE = '{artist} - {title}';
/** Named layouts offered in settings; anything else is a custom template. */
export const FOLDER_PRESETS = [DEFAULT_FOLDER_TEMPLATE, '{album}/{track} - {title}', FLAT_FOLDER_TEMPLATE] as const;

const TEMPLATE_TOKENS = new Set(['title', 'artist', 'albumArtist', 'album', 'year', 'track', 'disc', 'videoId']);
const SINGLES = 'Singles';
const UNKNOWN_ARTIST = 'Unknown Artist';
const MAX_SEGMENT = 100;
const MAX_NAME = 200;

/** A template that would produce nothing useful is replaced by the default (the phone's rules). */
export function validFolderTemplate(template: string): boolean {
  const tokens = [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
  return (
    tokens.every((t) => TEMPLATE_TOKENS.has(t)) &&
    (template.includes('{title}') || template.includes('{videoId}')) &&
    !template.startsWith('/') &&
    !template.includes('..') &&
    !template.endsWith('/') &&
    !template.includes('\\')
  );
}

export interface FolderInfo {
  title: string;
  artist: string;
  album?: string | null;
  albumArtist?: string | null;
  year?: number | null;
  track?: number | null;
  disc?: number | null;
  videoId?: string;
}

const pad2 = (n: number | null | undefined) => (n && n > 0 ? String(n).padStart(2, '0') : '');

/**
 * The path below the download folder for a track, with `/` between folders and no extension (the desktop app adds
 * it and sanitises every segment again before writing). Same rules as the phone's DownloadLayout.relativeName.
 */
export function relativeTrackName(template: string, info: FolderInfo): string {
  const use = validFolderTemplate(template) ? template : DEFAULT_FOLDER_TEMPLATE;
  const videoId = info.videoId ?? '';
  const artist = info.artist.trim() || UNKNOWN_ARTIST;
  const values: Record<string, string> = {
    title: info.title.trim() || videoId,
    artist,
    albumArtist: info.albumArtist?.trim() || artist,
    album: info.album?.trim() || SINGLES,
    year: info.year ? String(info.year) : '',
    track: pad2(info.track),
    disc: pad2(info.disc),
    videoId,
  };
  for (const key of Object.keys(values)) values[key] = values[key]!.replace(/\//g, ' ');
  const fill = (segment: string) =>
    segment
      .replace(/\{(\w+)\}/g, (_, token: string) => values[token] ?? '')
      .replace(/[\\:*?"<>|\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[ \-_.,]+/, '')
      .replace(/[ \-_.,]+$/, '')
      .trim()
      .slice(0, MAX_SEGMENT)
      .trim();
  const parts = use.split('/');
  const folders = parts.slice(0, -1).map(fill).filter(Boolean);
  const stem = fill(parts[parts.length - 1]!) || videoId || 'track';
  const name = [...folders, stem].join('/');
  return name.length <= MAX_NAME ? name : [...folders.slice(0, 2), stem.slice(0, MAX_SEGMENT)].join('/');
}

/** A track as the settings preview shows it. */
export function previewFolderTemplate(template: string): string {
  return `${relativeTrackName(template, { title: 'Song Title', artist: 'Artist', album: 'Album Name', albumArtist: 'Artist', year: 2021, track: 3, disc: 1 })}.flac`;
}

const PREFS_KEY = 'bitchord:downloads';

export const DEFAULT_CONCURRENCY = 2;

/** A saved or typed value to 1-4, the phone's range; anything else is today's default. */
export function clampConcurrency(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(4, Math.max(1, Math.round(value))) : DEFAULT_CONCURRENCY;
}

function loadSettings(): DownloadSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<DownloadSettings>;
    const quality =
      saved.quality === 'high' || saved.quality === 'lossless' || saved.quality === 'standard'
        ? saved.quality
        : 'auto';
    return {
      quality,
      downloadLyrics: typeof saved.downloadLyrics === 'boolean' ? saved.downloadLyrics : true,
      downloadAnimatedArt: typeof saved.downloadAnimatedArt === 'boolean' ? saved.downloadAnimatedArt : false,
      // One switch had both.
      downloadCanvas: typeof saved.downloadCanvas === 'boolean' ? saved.downloadCanvas : saved.downloadAnimatedArt === true,
      concurrency: clampConcurrency(saved.concurrency),
      syncDownloadedLists: typeof saved.syncDownloadedLists === 'boolean' ? saved.syncDownloadedLists : true,
      folderTemplate:
        typeof saved.folderTemplate === 'string' && validFolderTemplate(saved.folderTemplate)
          ? saved.folderTemplate
          : DEFAULT_FOLDER_TEMPLATE,
    };
  } catch {
    return { quality: 'auto', downloadLyrics: true, downloadAnimatedArt: false, downloadCanvas: false, concurrency: DEFAULT_CONCURRENCY, syncDownloadedLists: true, folderTemplate: DEFAULT_FOLDER_TEMPLATE };
  }
}

export const useDownloadSettings = create<DownloadSettings>()(() => loadSettings());

export function setDownloadSettings(change: Partial<DownloadSettings>): void {
  useDownloadSettings.setState(change);
  localStorage.setItem(PREFS_KEY, JSON.stringify(useDownloadSettings.getState()));
}

export type { DownloadFolderStatus, DownloadsStorage };
export type SetFolderResult = SetDownloadFolderResult;

/** The desktop's downloads bridge, when running in the desktop app. */
export function folderBridge() {
  return desktop?.downloads ?? null;
}

const sameSeparators = (path: string) => path.replace(/\\/g, '/').toLowerCase();

/** Whether [path] is inside one of the folders that can't be reached right now (an unplugged disk). */
export function isUnderAny(path: string, folders: string[]): boolean {
  const p = sameSeparators(path);
  return folders.some((f) => p.startsWith(`${sameSeparators(f).replace(/\/+$/, '')}/`));
}

/** Folders used before that are not reachable now. Empty when unknown. */
async function unavailableFolders(): Promise<string[]> {
  const status = await folderBridge()?.folderStatus?.().catch(() => null);
  return status?.folders.filter((f) => !f.available).map((f) => f.path) ?? [];
}

const controllers = new Map<string, AbortController>();
const collectionControllers = new Map<string, { abort: AbortController; trackIds: string[] }>();

/** Overall fraction `[0, 1]` across all tracks queued in an album batch. */
export function collectionDownloadProgress(
  batch: CollectionDownload | undefined,
  active: Record<string, number>,
): number {
  if (!batch || batch.total <= 0) return 0;
  let inFlight = 0;
  for (const id of batch.trackIds) {
    if (id in active) inFlight += active[id]!;
  }
  return Math.max(0, Math.min(1, (batch.completed + inFlight) / batch.total));
}

const setCollectionBatch = (albumId: string, batch: CollectionDownload | null) =>
  useDownloads.setState((s) => {
    const collections = { ...s.collections };
    if (!batch) delete collections[albumId];
    else collections[albumId] = batch;
    return { collections };
  });

const setProgress = (videoId: string, fraction: number | null, track?: Track) =>
  useDownloads.setState((s) => {
    const active = { ...s.active };
    const activeMeta = { ...s.activeMeta };
    if (fraction === null) {
      delete active[videoId];
      delete activeMeta[videoId];
    } else {
      active[videoId] = Math.max(0, Math.min(1, fraction));
      if (track) activeMeta[videoId] = track;
    }
    return { active, activeMeta };
  });

const setFailure = (videoId: string, reason: string | null) =>
  useDownloads.setState((s) => {
    const failed = { ...s.failed };
    if (reason === null) delete failed[videoId];
    else failed[videoId] = reason;
    return { failed };
  });

export function cancelDownload(videoId: string): void {
  controllers.get(videoId)?.abort();
}

export function cancelAlbumDownload(albumId: string): void {
  const entry = collectionControllers.get(albumId);
  if (!entry) return;
  entry.abort.abort();
  for (const id of entry.trackIds) controllers.get(id)?.abort();
  setCollectionBatch(albumId, null);
}

export function clearDownloadFailure(videoId: string): void {
  if (videoId in useDownloads.getState().failed) setFailure(videoId, null);
}

export async function verifyDownloadedTrack(videoId: string): Promise<void> {
  const savedPath = useDownloads.getState().downloaded[videoId];
  if (!savedPath || !desktop?.downloads?.exists) return;
  const stillThere = await desktop.downloads.exists(savedPath).catch(() => true);
  // A song on a disk that is not plugged in is not gone: its record stays.
  if (!stillThere && !isUnderAny(savedPath, await unavailableFolders())) setDownloadedEntry(videoId, null);
}

/** Removes multiple downloaded tracks and their lyrics/animated-art sidecars cleanly. */
export async function removeDownloadsByIds(videoIds: string[], toastMessage?: string): Promise<void> {
  const uniqueIds = Array.from(new Set(videoIds.filter(Boolean)));
  const current = useDownloads.getState().downloaded;
  const away = await unavailableFolders();
  const all = uniqueIds.filter((id) => id in current).map((id) => ({ id, path: current[id]! }));
  // A song on a folder that can't be reached can't be deleted: it keeps its record and says why.
  const targets = all.filter(({ path }) => !isUnderAny(path, away));
  if (all.length > targets.length) toast(translateUi('set.folder_unavailable_toast'));
  if (!targets.length) return;

  useDownloads.setState((s) => {
    const downloaded = { ...s.downloaded };
    const meta = { ...s.meta };
    for (const { id } of targets) {
      delete downloaded[id];
      delete meta[id];
    }
    persistDownloaded(downloaded);
    persistDownloadedMeta(meta);
    return { downloaded, meta };
  });

  const remove = desktop?.downloads?.remove;
  if (remove) {
    await Promise.all(targets.map(({ path }) => remove(path).catch(() => false)));
  }
  if (toastMessage) toast(toastMessage);
}

export async function removeDownloadedTrack(videoId: string): Promise<void> {
  await removeDownloadsByIds([videoId], translateUi('dl.removed', { count: 1 }));
}

/** Removes all downloaded files belonging to an album without per-track toast spam. */
export async function removeAlbumDownloads(albumTitle: string, tracks: Track[]): Promise<void> {
  await removeDownloadsByIds(
    tracks.map((t) => t.videoId),
    translateUi('dl.removed_album', { title: albumTitle }),
  );
}

/** Reconciles the Downloads store against actual audio files stored in `Music/BitChord/songs`. */
export async function syncDownloadsWithDisk(): Promise<void> {
  const bridge = folderBridge();
  if (!desktop?.downloads?.list) return;
  const listed = bridge?.listWithStatus
    ? await bridge.listWithStatus().catch(() => null)
    : await desktop.downloads.list().then((files) => ({ files, unavailable: [] as string[] }), () => null);
  if (!listed) return;
  const { files, unavailable } = listed;

  const { downloaded, meta } = useDownloads.getState();
  const byPath = new Map<string, string>();
  for (const [id, path] of Object.entries(downloaded)) byPath.set(path, id);

  const nextDownloaded: Record<string, string> = {};
  const nextMeta: Record<string, DownloadedTrackMeta> = {};

  // Songs on a folder that can't be reached stay exactly as they were: their records are never dropped.
  for (const [id, path] of Object.entries(downloaded)) {
    if (!isUnderAny(path, unavailable)) continue;
    nextDownloaded[id] = path;
    if (meta[id]) nextMeta[id] = meta[id]!;
  }

  for (const file of files) {
    const knownId = byPath.get(file.path) ?? `disk:${file.fileName}`;
    const existing = meta[knownId];
    const splitAt = file.stem.indexOf(' - ');
    const nameArtist = splitAt > 0 ? file.stem.slice(0, splitAt).trim() : '';
    const nameTitle = splitAt > 0 ? file.stem.slice(splitAt + 3).trim() : file.stem;
    const title = file.title?.trim() || existing?.track?.title || nameTitle || file.stem;
    const artistText = file.artist?.trim() || nameArtist;
    const artists = existing?.track?.artists?.length
      ? existing.track.artists
      : artistText
        ? artistText
            .split(/,\s*/)
            .filter(Boolean)
            .map((name) => ({ id: null, name }))
        : [];
    const albumName = file.album?.trim() || existing?.track?.album?.name || null;
    const album = albumName ? { id: existing?.track?.album?.id ?? null, name: albumName } : null;
    const durationSec =
      (file.durationSec && file.durationSec > 0 ? file.durationSec : 0) || existing?.track?.durationSec || 0;
    const thumbnail = file.coverUrl ?? existing?.track?.thumbnail ?? null;

    const track: Track = {
      videoId: knownId,
      title,
      artists,
      album,
      durationSec,
      explicit: existing?.track?.explicit ?? false,
      thumbnail,
      index: existing?.track?.index ?? null,
      plays: existing?.track?.plays ?? null,
    };
    nextDownloaded[knownId] = file.path;
    nextMeta[knownId] = {
      track,
      ext: file.ext,
      sizeBytes: file.sizeBytes,
      downloadedAt: existing?.downloadedAt ?? file.mtimeMs,
      lyricsExt: file.lyricsExt,
      animatedArtExt: file.animatedArtExt,
      hasCanvas: file.hasCanvas ?? false,
    };
  }

  useDownloads.setState({ downloaded: nextDownloaded, meta: nextMeta });
  persistDownloaded(nextDownloaded);
  persistDownloadedMeta(nextMeta);
}

const ADDON_FILE_LIMIT = 1024 * 1024 * 1024;

function extensionFor(mime: string | null, codec: string | null): string {
  switch (codec) {
    case 'flac':
      return 'flac';
    case 'alac':
    case 'aac':
    case 'he-aac':
    case 'm4a':
    case 'mp4':
      return 'm4a';
    case 'mp3':
      return 'mp3';
    case 'opus':
      return mime?.includes('ogg') ? 'opus' : 'webm';
    case 'wav':
      return 'wav';
  }
  if (!mime) return 'm4a';
  if (mime.includes('flac')) return 'flac';
  if (mime.includes('mpeg')) return 'mp3';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'opus';
  if (mime.includes('wav')) return 'wav';
  return 'm4a';
}

/** Inspects container magic bytes so addon FLAC / M4A files never trust missing headers alone. */
export function probeAudioExtension(bytes: Uint8Array, fallback: string): string {
  if (bytes.byteLength >= 4) {
    if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) return 'flac';
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return 'opus';
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0)
    ) {
      return 'mp3';
    }
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'webm';
  }
  if (bytes.byteLength >= 8) {
    if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return 'm4a';
  }
  if (bytes.byteLength >= 12) {
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x41 &&
      bytes[10] === 0x56 &&
      bytes[11] === 0x45
    ) {
      return 'wav';
    }
  }
  return fallback;
}

/** Fetches an addon stream — assembling DASH/HLS manifests into `.flac`/`.m4a` or reading plain files with progress. */
async function fetchAddonAudio(
  stream: ResolvedAddonStream,
  signal: AbortSignal,
  onProgress: (f: number) => void,
): Promise<{ bytes: Uint8Array; ext: string }> {
  if (stream.transport === 'dash' || stream.transport === 'hls') {
    const assembled = await fetchManifestAudio(stream.url, stream.transport, stream.format.codec, onProgress);
    const ext = probeAudioExtension(assembled.bytes, assembled.ext);
    return { bytes: assembled.bytes, ext };
  }
  const response = await fetch(proxied(stream.url), { signal, credentials: 'omit' });
  if (!response.ok || !response.body) throw new Error(`addon file HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || 0;
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    read += value.byteLength;
    if (read > ADDON_FILE_LIMIT) throw new Error('the addon file is too large');
    if (total) onProgress(read / total);
  }
  const bytes = new Uint8Array(read);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  const ext = probeAudioExtension(bytes, extensionFor(response.headers.get('content-type'), stream.format.codec));
  return { bytes, ext };
}

const DOWNLOADABLE_SEGMENTED_CODECS = new Set(['flac', 'alac', 'aac', 'he-aac', 'm4a', 'mp4']);

async function addonCopy(
  track: Track,
  quality: DownloadQuality,
  signal: AbortSignal,
): Promise<ResolvedAddonStream | null> {
  if (isAddonKey(track.videoId)) return streamForKey(track.videoId, { fresh: true, forDownload: true });
  if (quality === 'high' || quality === 'standard') return null;
  const stream = await addonStreamFor(
    {
      title: track.title,
      artist: track.artists.map((a) => a.name).join(', '),
      album: track.album?.name ?? null,
      durationSec: track.durationSec,
    },
    signal,
    { forDownload: true, requireLossless: quality === 'lossless' },
  );
  if (!stream) return null;
  // A segmented (DASH/HLS) copy is only assembled into a file for these codecs: anything else is left to YouTube's copy.
  if (stream.transport && !DOWNLOADABLE_SEGMENTED_CODECS.has(stream.format.codec ?? '')) return null;
  return quality === 'lossless' && isLossless(stream.format) !== true ? null : stream;
}

function baseNameOfPath(path: string, fallback: string): string {
  const file = path.split(/[/\\]/).pop() ?? '';
  const dot = file.lastIndexOf('.');
  return dot > 0 ? file.slice(0, dot) : fallback;
}

const METADATA_TIMEOUT_MS = 4_000;

function mergeTrackMeta(base: Track, patch: Partial<Track> | null | undefined): Track {
  if (!patch) return base;
  return {
    ...base,
    artists: base.artists.length ? base.artists : (patch.artists?.length ? patch.artists : base.artists),
    album: base.album?.name ? base.album : (patch.album ?? base.album),
    thumbnail: base.thumbnail ?? patch.thumbnail ?? null,
    durationSec: base.durationSec || patch.durationSec || 0,
    index: base.index ?? patch.index ?? null,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

async function enrichTrackMetadata(track: Track): Promise<Track> {
  const np = usePlayer.getState().nowPlaying;
  let resolved =
    np && (np.videoId === track.videoId || np.aliasVideoIds?.includes(track.videoId))
      ? mergeTrackMeta(track, np)
      : track;

  if ((!resolved.album?.name || !resolved.thumbnail || !resolved.artists.length) && !isAddonKey(track.videoId)) {
    const linked = await withTimeout(fetchTrackLinks(track.videoId).catch(() => null), METADATA_TIMEOUT_MS, null);
    resolved = mergeTrackMeta(resolved, linked);
  }
  return resolved;
}

async function resolveActiveLyrics(track: Track): Promise<LyricsResult | null> {
  const np = usePlayer.getState().nowPlaying;
  const pickedMap = useLyricsUi.getState().picked;
  const only =
    pickedMap[track.videoId] ??
    (np && (np.videoId === track.videoId || np.aliasVideoIds?.includes(track.videoId)) ? pickedMap[np.videoId] : undefined);
  const artist = track.artists.map((a) => a.name).join(', ');
  const durationSec = track.durationSec || (np?.videoId === track.videoId ? np.durationSec : 0);
  return withTimeout(
    lookupForSong(
      {
        videoId: track.videoId,
        title: track.title,
        artist,
        durationMs: Math.round((durationSec || 0) * 1000),
        album: track.album?.name ?? null,
      },
      { ...(only && { only }), ignoreLocal: true },
    ),
    METADATA_TIMEOUT_MS,
    null,
  );
}

async function saveResolvedLyrics(
  track: Track,
  lyrics: LyricsResult | null,
  savedPath: string,
  fallbackName: string,
): Promise<'ttml' | 'lrc' | null> {
  const saveLyrics = desktop?.downloads?.saveLyrics;
  if (!saveLyrics || !lyrics || !lyrics.lines.length) return null;
  try {
    const useTtml = lyrics.rawFormat === 'ttml' || (!lyrics.lrc && Boolean(lyrics.ttml));
    const ext: 'ttml' | 'lrc' = useTtml ? 'ttml' : 'lrc';
    const content = useTtml ? lyrics.ttml : (lyrics.lrc ?? writeLrc(lyrics.lines));
    if (!content.trim()) return null;
    const baseName = baseNameOfPath(savedPath, fallbackName);
    const lyricsPath = await saveLyrics(baseName, ext, content, savedPath);
    if (lyricsPath) {
      trackLog.i(`download: saved lyrics (${lyrics.label}, .${ext})`, track.videoId);
      return ext;
    }
  } catch (error) {
    trackLog.w(`download: lyrics sidecar skipped: ${String(error)}`, track.videoId);
  }
  return null;
}

type ResolvedAnimatedArtSidecar =
  | { kind: 'downloaded'; art: DownloadedAnimatedArt; albumName: string | null }
  | { kind: 'existing'; ext: string };

const inFlightAlbumArt = new Map<string, Promise<DownloadedAnimatedArt | null>>();

function albumArtKey(track: Track): string | null {
  const album = track.album?.name?.trim().toLowerCase().replace(/\s+/g, ' ');
  return album || null;
}

/** The animated cover of a song that is saved already, saved with it; its extension, or null when it has none. */
export async function saveCoverForDownloaded(track: Track, songPath: string, signal: AbortSignal): Promise<string | null> {
  return saveAnimatedArtSidecar(track, await resolveAnimatedArtSidecar(track, signal), songPath, track.title);
}

async function resolveAnimatedArtSidecar(
  track: Track,
  signal: AbortSignal,
): Promise<ResolvedAnimatedArtSidecar | null> {
  const albumName = track.album?.name?.trim() || null;
  const artist = track.artists.map((a) => a.name).join(', ');

  // Reuse an already-saved album (or single) animated cover on disk before downloading again.
  const existing = await desktop?.downloads
    ?.findAnimatedArt?.({ songPath: null, title: track.title, artist, album: albumName })
    .catch(() => null);
  if (existing) return { kind: 'existing', ext: existing.ext };
  if (signal.aborted) return null;

  const key = albumArtKey(track);
  if (key) {
    let pending = inFlightAlbumArt.get(key);
    if (!pending) {
      pending = downloadAnimatedCover(track, signal).finally(() => {
        if (inFlightAlbumArt.get(key) === pending) inFlightAlbumArt.delete(key);
      });
      inFlightAlbumArt.set(key, pending);
    }
    const art = await pending;
    return art ? { kind: 'downloaded', art, albumName } : null;
  }

  const art = await downloadAnimatedCover(track, signal);
  return art ? { kind: 'downloaded', art, albumName: null } : null;
}

async function saveAnimatedArtSidecar(
  track: Track,
  resolved: ResolvedAnimatedArtSidecar | null,
  savedPath: string,
  fallbackName: string,
): Promise<string | null> {
  if (!resolved) return null;
  if (resolved.kind === 'existing') return resolved.ext;

  const saveArt = desktop?.downloads?.saveAnimatedArt;
  const { art, albumName } = resolved;
  if (!saveArt || !art.bytes.byteLength) return null;
  try {
    const artist = track.artists.map((a) => a.name).join(', ');
    if (albumName) {
      // Another concurrent download for the same album may have finished writing first.
      const existing = await desktop?.downloads
        ?.findAnimatedArt?.({ songPath: null, title: track.title, artist, album: albumName })
        .catch(() => null);
      if (existing) return existing.ext;
    }

    const baseName = albumName
      ? (artist ? `${artist} - ${albumName}` : albumName)
      : baseNameOfPath(savedPath, fallbackName);
    const bytes = tagAudioFile(art.bytes, art.ext, {
      title: albumName || track.title,
      artist,
      album: albumName,
      albumArtist: artist || null,
    });
    const savedArtPath = await (albumName ? saveArt(baseName, art.ext, bytes) : saveArt(baseName, art.ext, bytes, savedPath));
    if (savedArtPath) {
      trackLog.i(`download: saved animated art (.${art.ext})`, track.videoId);
      void queryClient.invalidateQueries({ queryKey: ['apple', 'motion'] });
      return art.ext;
    }
  } catch (error) {
    trackLog.w(`download: animated art skipped: ${String(error)}`, track.videoId);
  }
  return null;
}

async function save(
  name: string,
  ext: string,
  bytes: Uint8Array,
  track: Track,
  lyrics: LyricsResult | null,
  animatedArt: ResolvedAnimatedArtSidecar | null,
  silent = false,
): Promise<void> {
  const now = Date.now();
  if (desktop?.downloads) {
    const path = await desktop.downloads.save(name, ext, bytes);
    if (!path) throw new Error('the app refused the file');
    const [lyricsExt, animatedArtExt] = await Promise.all([
      saveResolvedLyrics(track, lyrics, path, name),
      saveAnimatedArtSidecar(track, animatedArt, path, name),
    ]);
    setDownloadedEntry(track.videoId, path, {
      track,
      ext,
      sizeBytes: bytes.byteLength,
      downloadedAt: now,
      lyricsExt,
      animatedArtExt,
    });
    if (!silent) {
      toast(`${translateUi('ui.downloaded')}${name.split('/').pop()}”`, { label: translateUi('ui.show'), run: () => void desktop!.downloads!.reveal(path) }, 5000);
    }
    return;
  }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.${ext}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  setDownloadedEntry(track.videoId, link.download, {
    track,
    ext,
    sizeBytes: bytes.byteLength,
    downloadedAt: now,
  });
  if (!silent) toast(`${translateUi('ui.downloaded')}${name}”`);
}

export interface DownloadTrackOptions {
  signal?: AbortSignal;
  silent?: boolean;
}

const STANDARD_MAX_BITRATE = 160_000;
const ANIMATED_ART_TIMEOUT_MS = 35_000;

export async function downloadTrack(track: Track, options?: DownloadTrackOptions): Promise<boolean> {
  const id = track.videoId;
  const silent = Boolean(options?.silent);
  if (options?.signal?.aborted) return false;
  if (id in useDownloads.getState().active) {
    if (!silent) toast(translateUi('ui.already_downloading'));
    return false;
  }
  // The chosen folder is on a disk that is not there: say so now, never fall back to another folder in silence.
  if (desktop?.downloads) {
    const folder = await folderBridge()?.folderStatus?.().catch(() => null);
    if (folder && !folder.currentAvailable) {
      setFailure(id, translateUi('set.folder_unavailable_toast'));
      toast(translateUi('set.folder_unavailable_toast'));
      return false;
    }
  }
  const abort = new AbortController();
  const onParentAbort = () => abort.abort();
  options?.signal?.addEventListener('abort', onParentAbort, { once: true });
  controllers.set(id, abort);
  const { quality, downloadLyrics, downloadAnimatedArt } = useDownloadSettings.getState();
  const initialArtists = track.artists.map((a) => a.name).join(', ');
  const fallbackName = initialArtists ? `${initialArtists} - ${track.title}` : track.title;
  setFailure(id, null);
  setProgress(id, 0, track);
  if (!silent) toast(`${translateUi('ui.downloading')}${track.title}”…`);

  // Fetch metadata, cover art, optional lyrics, and optional animated art alongside audio transfer.
  const enrichedPromise = enrichTrackMetadata(track).catch(() => track);
  const coverPromise = enrichedPromise.then((t) => fetchTrackCover(t.thumbnail).catch(() => null));
  const lyricsPromise = downloadLyrics
    ? enrichedPromise.then((t) => resolveActiveLyrics(t).catch(() => null))
    : Promise.resolve(null);
  const animatedArtPromise =
    downloadAnimatedArt && desktop?.downloads?.saveAnimatedArt
      ? enrichedPromise.then((t) =>
          withTimeout(
            resolveAnimatedArtSidecar(t, abort.signal).catch((error) => {
              trackLog.w(`download: animated art failed: ${String(error)}`, id);
              return null;
            }),
            ANIMATED_ART_TIMEOUT_MS,
            null,
          ),
        )
      : Promise.resolve(null);

  try {
    let file: { bytes: Uint8Array; ext: string } | null = null;
    const stream = await addonCopy(track, quality, abort.signal).catch((error: unknown) => {
      if (abort.signal.aborted || isAddonKey(id)) throw error;
      trackLog.w(`download: addon lookup failed: ${String(error)}`, id);
      return null;
    });
    if (stream) {
      trackLog.i(`download: from ${stream.sourceName}`, id);
      file = await fetchAddonAudio(stream, abort.signal, (f) => setProgress(id, f)).catch((error: unknown) => {
        if (abort.signal.aborted || isAddonKey(id)) throw error;
        trackLog.w(`download: ${stream.sourceName} transfer failed, falling back to YouTube: ${String(error)}`, id);
        return null;
      });
    }
    if (!file) {
      if (isAddonKey(id)) throw new Error('this addon couldn’t download this track');
      if (quality === 'lossless') trackLog.i('download: no lossless copy; saving YouTube M4A', id);
      const audio = await fetchTrackAudio(id, abort.signal, {
        maxBytes: Number.POSITIVE_INFINITY,
        premium: premiumRouteActive(),
        preferM4a: true,
        allowLocal: false,
        maxBitrate: quality === 'standard' ? STANDARD_MAX_BITRATE : undefined,
        onProgress: (read, total) => total && setProgress(id, read / total),
      });
      const bytes = new Uint8Array(audio.bytes);
      file = { bytes, ext: probeAudioExtension(bytes, extensionFor(audio.mime, null)) };
    }
    setProgress(id, 1);

    const [enriched, cover, resolvedLyrics, animatedArt] = await Promise.all([
      enrichedPromise,
      coverPromise,
      lyricsPromise,
      animatedArtPromise,
    ]);
    if (abort.signal.aborted) return false;

    const artist = enriched.artists.map((a) => a.name).join(', ') || initialArtists;
    const flatName = artist ? `${artist} - ${enriched.title}` : fallbackName;
    // On the desktop the folder structure applies; a browser download is one flat name.
    const fileName = desktop?.downloads
      ? relativeTrackName(useDownloadSettings.getState().folderTemplate, {
          title: enriched.title,
          artist,
          album: enriched.album?.name ?? null,
          albumArtist: enriched.artists[0]?.name ?? null,
          track: enriched.index,
          videoId: enriched.videoId,
        })
      : flatName;
    const plainLyrics = resolvedLyrics?.lines.length
      ? (resolvedLyrics.lrc ?? writeLrc(resolvedLyrics.lines))
      : null;

    const taggedBytes = tagAudioFile(file.bytes, file.ext, {
      title: enriched.title,
      artist,
      album: enriched.album?.name ?? null,
      albumArtist: artist || null,
      trackNumber: enriched.index,
      lyrics: plainLyrics,
      cover: cover?.bytes ?? null,
      coverIsPng: cover?.isPng ?? false,
    });

    await save(fileName, file.ext, taggedBytes, enriched, resolvedLyrics, animatedArt, silent);
    trackLog.i(`download: saved ${(taggedBytes.byteLength / 1048576).toFixed(1)} MB .${file.ext}`, id);
    return true;
  } catch (error) {
    if (abort.signal.aborted) {
      trackLog.i('download cancelled', id);
      return false;
    }
    const reason = error instanceof Error ? error.message : String(error);
    trackLog.e(`download failed: ${reason}`, id);
    setFailure(id, reason.includes('does not allow downloads') ? reason : translateUi('dl.failed'));
    if (!silent) toast(reason.includes('does not allow downloads') ? reason : translateUi('ui.couldn_t_download_this_song'));
    return false;
  } finally {
    options?.signal?.removeEventListener('abort', onParentAbort);
    controllers.delete(id);
    setProgress(id, null);
  }
}

function listSourceOf(id: string): 'playlist' | 'youtube' | 'spotify' | 'album' {
  if (id.startsWith('local:playlist:')) return 'playlist';
  if (id.startsWith('spotify:')) return 'spotify';
  return id.startsWith('MPREb') || id.startsWith('OLAK') ? 'album' : 'youtube';
}

/** The whole list is on this computer: remember it, so a list that gains songs can be brought up to date. */
function recordWholeList(id: string, title: string, tracks: Track[]): void {
  const have = useDownloads.getState().downloaded;
  if (!tracks.length || !tracks.every((t) => t.videoId in have)) return;
  recordDownloadedList({
    id,
    title,
    source: listSourceOf(id),
    trackIds: tracks.map((t) => t.videoId),
    completedAt: Date.now(),
  });
}

/**
 * Downloads all missing playable tracks of an album concurrently with batch
 * cancellation and live collection progress tracking.
 */
export async function downloadAlbum(albumId: string, albumTitle: string, tracks: Track[]): Promise<void> {
  if (collectionControllers.has(albumId) || albumId in useDownloads.getState().collections) return;

  const seen = new Set<string>();
  const unique: Track[] = [];
  for (const track of tracks) {
    if (track.unavailable || !track.videoId || seen.has(track.videoId)) continue;
    seen.add(track.videoId);
    unique.push(track);
  }
  if (!unique.length) return;

  await Promise.all(unique.map((t) => verifyDownloadedTrack(t.videoId)));

  const downloadedNow = useDownloads.getState().downloaded;
  const pending = unique.filter((t) => !(t.videoId in downloadedNow));
  if (!pending.length) {
    recordWholeList(albumId, albumTitle, unique);
    toast(translateUi('dl.already', { title: albumTitle }));
    return;
  }

  const batchAbort = new AbortController();
  const trackIds = pending.map((t) => t.videoId);
  collectionControllers.set(albumId, { abort: batchAbort, trackIds });
  setCollectionBatch(albumId, {
    albumId,
    title: albumTitle,
    total: pending.length,
    completed: 0,
    failed: 0,
    trackIds,
  });
  toast(translateUi('dl.album_start', { title: albumTitle, count: pending.length }));

  let nextIndex = 0;
  let completed = 0;
  let failed = 0;

  const worker = async () => {
    while (!batchAbort.signal.aborted) {
      const idx = nextIndex++;
      if (idx >= pending.length) return;
      const track = pending[idx]!;
      const alreadyDone = track.videoId in useDownloads.getState().downloaded;
      const ok = alreadyDone ? true : await downloadTrack(track, { signal: batchAbort.signal, silent: true });
      if (batchAbort.signal.aborted) return;
      if (ok) completed++;
      else failed++;
      setCollectionBatch(albumId, {
        albumId,
        title: albumTitle,
        total: pending.length,
        completed,
        failed,
        trackIds,
      });
    }
  };

  try {
    const workerCount = Math.min(useDownloadSettings.getState().concurrency, pending.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  } finally {
    collectionControllers.delete(albumId);
    setCollectionBatch(albumId, null);
  }

  if (batchAbort.signal.aborted) {
    toast(`${translateUi('ui.cancelled_download_for')}${albumTitle}”`);
    return;
  }
  if (failed === 0) {
    recordWholeList(albumId, albumTitle, unique);
    toast(`${translateUi('ui.downloaded')}${albumTitle}”`);
    return;
  }
  toast(translateUi('dl.album_partial', { done: completed, total: pending.length, title: albumTitle }));
}

// Keep downloaded lists in sync (playback/downloadSync.ts): started with the app, loaded on demand so the two
// modules never wait on each other while loading.
if (typeof window !== 'undefined' && desktop?.downloads && import.meta.env.MODE !== 'test') {
  void import('./downloadSync').then((m) => m.startDownloadListSync());
}
