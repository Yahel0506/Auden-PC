import { app, shell } from 'electron';
import { createReadStream, existsSync, lstatSync, mkdirSync, realpathSync, rmdirSync, statSync } from 'node:fs';
import { readdir, readFile, stat, statfs, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, normalize, relative, sep } from 'node:path';
import { Readable } from 'node:stream';
import { ensureAppFolders } from './appPaths';
import { configGet, configSet } from './configStore';
import { readEmbeddedCover, readMediaTags, type EmbeddedCover, type MediaFileTags } from './mediaTags';

/**
 * Saved songs land in `<root>/songs`, lyrics in `<root>/lyrics` and animated covers in `<root>/thumbnails`.
 * The root is `Music/BitChord` unless the listener picked another folder; every root ever used stays known
 * (listed, playable, deletable one file at a time), so changing the folder only affects new downloads.
 * The page sends a name that may hold folders (`Artist/Album/03 - Song`); every segment is sanitised here, the
 * result is resolved and has to stay inside a managed root (symlinks included), and only files inside those
 * folders can be read, revealed or removed.
 */
const MAX_BYTES = 1024 * 1024 * 1024;
const MAX_LYRICS_BYTES = 8 * 1024 * 1024;
const MAX_ANIMATED_ART_BYTES = 128 * 1024 * 1024;
const AUDIO_EXTENSIONS = new Set(['.flac', '.m4a', '.mp3', '.opus', '.ogg', '.webm', '.wav', '.aac', '.alac', '.mp4']);
const LYRICS_EXTENSIONS = new Set(['.ttml', '.lrc']);
const ANIMATED_ART_EXTENSIONS = new Set(['.mp4', '.m4v', '.mov', '.webm', '.ts']);
/** A song's Spotify Canvas is kept beside its animated cover, under this second extension: `03 - Song.canvas.mp4`. */
const CANVAS_MARK = '.canvas';
const MAX_FOLDER_DEPTH = 4;
const MAX_SEGMENT = 120;
const MAX_REL_LENGTH = 220;
const MAX_WALK_DEPTH = 6;

type Kind = 'songs' | 'lyrics' | 'thumbnails';

/** One managed library folder: the default `Music/BitChord`, or a folder the listener picked. */
export interface ManagedRoot {
  base: string;
  isDefault: boolean;
}

function samePath(a: string, b: string): boolean {
  const x = normalize(a);
  const y = normalize(b);
  return process.platform === 'win32' || process.platform === 'darwin' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/** Whether [base] is a folder that exists right now (an unplugged disk or a missing folder is not). */
function usable(base: string): boolean {
  try {
    return statSync(base).isDirectory();
  } catch {
    return false;
  }
}

function readConfig(): { current: string | null; used: string[] } {
  const config = configGet();
  const current = typeof config.downloadRoot === 'string' && isAbsolute(config.downloadRoot) ? config.downloadRoot : null;
  const used = Array.isArray(config.downloadRootsUsed)
    ? config.downloadRootsUsed.filter((p): p is string => typeof p === 'string' && isAbsolute(p))
    : [];
  return { current, used };
}

/** The default root first, then the picked folder and every earlier one, without repeats. */
export function managedRoots(): ManagedRoot[] {
  const defaultBase = ensureAppFolders();
  const roots: ManagedRoot[] = [{ base: defaultBase, isDefault: true }];
  const { current, used } = readConfig();
  for (const path of [...(current ? [current] : []), ...used]) {
    if (!roots.some((r) => samePath(r.base, path))) roots.push({ base: normalize(path), isDefault: false });
  }
  return roots;
}

function availableRoots(): ManagedRoot[] {
  return managedRoots().filter((r) => usable(r.base));
}

/** Where new downloads go: the picked folder, else the default root. */
function currentRoot(): ManagedRoot {
  const roots = managedRoots();
  const { current } = readConfig();
  return (current ? roots.find((r) => samePath(r.base, current)) : null) ?? roots[0]!;
}

function dirOf(root: ManagedRoot, kind: Kind): string {
  return join(root.base, kind);
}

export interface DownloadFolderInfo {
  path: string;
  available: boolean;
  isDefault: boolean;
  current: boolean;
}

export interface DownloadFolderStatus {
  defaultPath: string;
  currentPath: string;
  currentAvailable: boolean;
  folders: DownloadFolderInfo[];
}

/** The folder new downloads go to, and every folder used before, with whether each is reachable now. */
export function downloadFolderStatus(): DownloadFolderStatus {
  const roots = managedRoots();
  const now = currentRoot();
  return {
    defaultPath: roots[0]!.base,
    currentPath: now.base,
    currentAvailable: usable(now.base),
    folders: roots.map((r) => ({
      path: r.base,
      available: usable(r.base),
      isDefault: r.isDefault,
      current: r === now,
    })),
  };
}

export type SetFolderResult =
  | { ok: true; status: DownloadFolderStatus }
  | { ok: false; reason: 'invalid' | 'missing' | 'not-writable' };

/**
 * Makes [input] the folder for new downloads (a folder the listener picked with the system dialog), or the
 * default again for null. Nothing already saved is touched: the earlier folder stays in the used list.
 */
export function setDownloadFolder(input: unknown): SetFolderResult {
  if (input === null) {
    configSet({ downloadRoot: null });
    return { ok: true, status: downloadFolderStatus() };
  }
  if (typeof input !== 'string' || !isAbsolute(input) || input.includes('\0')) return { ok: false, reason: 'invalid' };
  let real: string;
  try {
    real = realpathSync(input);
    if (!statSync(real).isDirectory()) return { ok: false, reason: 'invalid' };
  } catch {
    return { ok: false, reason: 'missing' };
  }
  if (dirname(real) === real) return { ok: false, reason: 'invalid' }; // a drive or "/"
  const roots = managedRoots();
  const defaultBase = roots[0]!.base;
  // The folder has to be a library root, never one of the folders inside a root.
  for (const root of roots) {
    for (const kind of ['songs', 'lyrics', 'thumbnails'] as const) {
      if (samePath(real, dirOf(root, kind))) return { ok: false, reason: 'invalid' };
    }
  }
  if (samePath(real, defaultBase)) {
    configSet({ downloadRoot: null });
    return { ok: true, status: downloadFolderStatus() };
  }
  try {
    for (const kind of ['songs', 'lyrics', 'thumbnails'] as const) mkdirSync(join(real, kind), { recursive: true });
  } catch {
    return { ok: false, reason: 'not-writable' };
  }
  const { used } = readConfig();
  configSet({ downloadRoot: real, downloadRootsUsed: used.some((p) => samePath(p, real)) ? used : [...used, real] });
  return { ok: true, status: downloadFolderStatus() };
}

/** "AC/DC: Back in Black?" → "AC-DC- Back in Black", trimmed of what Windows refuses. */
export function cleanFileName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '-')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 150);
  // "CON" and "CON.flac" are both reserved on Windows.
  return /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(cleaned) || !cleaned ? 'Track' : cleaned;
}

/** A relative name like `Artist/Album/03 - Song` as safe path segments: sanitised, bounded, never "." or "..". */
export function safeSegments(name: string): string[] {
  const parts = name
    .split('/')
    .map((part) => cleanFileName(part).slice(0, MAX_SEGMENT).replace(/[. ]+$/g, '').trim() || 'Track');
  const file = parts.pop() ?? 'Track';
  const folders = parts.slice(0, MAX_FOLDER_DEPTH);
  let rel = [...folders, file];
  while (rel.join('/').length > MAX_REL_LENGTH && rel.length > 1) rel = [...rel.slice(0, -2), rel[rel.length - 1]!];
  if (rel.join('/').length > MAX_REL_LENGTH) rel = [rel[0]!.slice(0, MAX_REL_LENGTH - 10)];
  return rel;
}

/** Whether [target] (after resolving symlinks) is inside [parent] (also resolved). */
function realInside(parent: string, target: string): boolean {
  try {
    const rel = relative(realpathSync(parent), realpathSync(target));
    return Boolean(rel) && !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`);
  } catch {
    return false;
  }
}

/**
 * Creates [segments] below [base] one level at a time and refuses a symlink on the way, so a link inside a
 * managed folder can never make a write land elsewhere. Returns the final folder or null.
 */
function ensureFolder(base: string, segments: string[]): string | null {
  let current = base;
  try {
    if (!usable(base)) return null;
    for (const segment of segments) {
      current = join(current, segment);
      let info = null;
      try {
        info = lstatSync(current);
      } catch {
        mkdirSync(current);
        info = lstatSync(current);
      }
      if (info.isSymbolicLink() || !info.isDirectory()) return null;
    }
  } catch {
    return null;
  }
  return realInside(base, current) || current === base ? current : null;
}

/** A path for a new file named [segments] (extension on the last) in the [kind] folder of [root], or null. */
function newFilePath(root: ManagedRoot, kind: Kind, segments: string[], ext: string, numbered: boolean): string | null {
  if (!usable(root.base)) return null;
  const kindDir = dirOf(root, kind);
  if (!usable(kindDir)) {
    try {
      mkdirSync(kindDir);
    } catch {
      return null;
    }
  }
  const folders = segments.slice(0, -1);
  let stem = segments[segments.length - 1]!;
  let dir = ensureFolder(kindDir, folders);
  if (!dir) return null;
  // Windows stops at 260 characters in total.
  if (process.platform === 'win32') {
    const room = 250 - join(dir, '').length - ext.length - 6;
    if (room < 12) return null;
    stem = stem.slice(0, room);
  }
  dir = join(dir);
  let path = join(dir, stem + ext);
  if (numbered) for (let n = 2; existsSync(path); n++) path = join(dir, `${stem} (${n})${ext}`);
  return path;
}

/** The root and the kind folder that hold [target], when it's an existing file of an allowed type in one of them. */
function locate(kind: Kind, target: string, allowed: Set<string>): ManagedRoot | null {
  if (!isAbsolute(target)) return null;
  const ext = extname(target).toLowerCase();
  if (!allowed.has(ext)) return null;
  for (const root of managedRoots()) {
    const dir = dirOf(root, kind);
    const rel = relative(dir, target);
    if (!rel || isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) continue;
    if (usable(root.base) && existsSync(target) && realInside(dir, target)) return root;
  }
  return null;
}

/** The root whose [kind] folder lexically holds [target], even when its disk is not reachable now. */
function owningRoot(kind: Kind, target: string): ManagedRoot | null {
  if (!isAbsolute(target)) return null;
  for (const root of managedRoots()) {
    const rel = relative(dirOf(root, kind), target);
    if (rel && !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`)) return root;
  }
  return null;
}

/** Writes [bytes] as [name].[extension] (name may hold folders) into the current root's `songs`; returns its full path, or null if refused. */
export async function saveDownload(name: unknown, extension: unknown, bytes: unknown): Promise<string | null> {
  if (typeof name !== 'string' || typeof extension !== 'string' || !(bytes instanceof Uint8Array)) return null;
  const ext = `.${extension.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  if (!AUDIO_EXTENSIONS.has(ext) || bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null;
  const path = newFilePath(currentRoot(), 'songs', safeSegments(name), ext, true);
  if (!path) return null;
  await writeFile(path, bytes);
  return path;
}

/** The sidecar position of a song: its folders and name below `songs`, without the extension. */
function sidecarSegments(songPath: unknown): { root: ManagedRoot; segments: string[] } | null {
  if (typeof songPath !== 'string' || !songPath) return null;
  const target = normalize(songPath);
  const root = locate('songs', target, AUDIO_EXTENSIONS);
  if (!root) return null;
  const rel = relative(dirOf(root, 'songs'), target);
  const ext = extname(rel);
  return { root, segments: rel.slice(0, rel.length - ext.length).split(sep) };
}

/** Writes [content] as [name].[extension] (`.ttml` or `.lrc`) into `lyrics`, next to the song's root when [songPath] is given. */
export async function saveLyrics(name: unknown, extension: unknown, content: unknown, songPath?: unknown): Promise<string | null> {
  if (typeof name !== 'string' || typeof extension !== 'string' || typeof content !== 'string') return null;
  const ext = `.${extension.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  if (!LYRICS_EXTENSIONS.has(ext) || !content.trim()) return null;
  const encoded = Buffer.from(content, 'utf8');
  if (encoded.byteLength > MAX_LYRICS_BYTES) return null;
  const song = sidecarSegments(songPath);
  const path = newFilePath(song?.root ?? currentRoot(), 'lyrics', song?.segments ?? safeSegments(name), ext, false);
  if (!path) return null;
  await writeFile(path, encoded);
  return path;
}

/** Writes [bytes] as [name].[extension] animated cover video into `thumbnails` (flat), or beside the song's name when [songPath] is given. */
export async function saveAnimatedArt(name: unknown, extension: unknown, bytes: unknown, songPath?: unknown): Promise<string | null> {
  if (typeof name !== 'string' || typeof extension !== 'string' || !(bytes instanceof Uint8Array)) return null;
  const ext = `.${extension.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  if (!ANIMATED_ART_EXTENSIONS.has(ext) || bytes.byteLength === 0 || bytes.byteLength > MAX_ANIMATED_ART_BYTES) {
    return null;
  }
  const song = sidecarSegments(songPath);
  const path = newFilePath(song?.root ?? currentRoot(), 'thumbnails', song?.segments ?? [cleanFileName(name)], ext, false);
  if (!path) return null;
  await writeFile(path, bytes);
  return path;
}

/** Writes [bytes] as the Spotify Canvas of the downloaded song at [songPath]; its full path, or null when refused. */
export async function saveCanvas(songPath: unknown, extension: unknown, bytes: unknown): Promise<string | null> {
  if (typeof extension !== 'string' || !(bytes instanceof Uint8Array)) return null;
  const ext = `.${extension.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const song = sidecarSegments(songPath);
  if (!song || !ANIMATED_ART_EXTENSIONS.has(ext) || bytes.byteLength === 0 || bytes.byteLength > MAX_ANIMATED_ART_BYTES) return null;
  const path = newFilePath(song.root, 'thumbnails', song.segments, CANVAS_MARK + ext, false);
  if (!path) return null;
  await writeFile(path, bytes);
  return path;
}

function canvasFile(root: ManagedRoot, rel: string): string | null {
  for (const ext of ANIMATED_ART_EXTENSIONS) {
    const path = join(dirOf(root, 'thumbnails'), rel + CANVAS_MARK + ext);
    if (existsSync(path) && locate('thumbnails', path, ANIMATED_ART_EXTENSIONS)) return path;
  }
  return null;
}

/** The saved Spotify Canvas of the downloaded song at [songPath], as an address the page can play. */
export function findCanvas(songPath: unknown): string | null {
  const song = sidecarSegments(songPath);
  const path = song && canvasFile(song.root, song.segments.join(sep));
  return path ? `bitchord-thumb://track/${encodeURIComponent(urlName(song.root, 'thumbnails', path))}` : null;
}

/** Shows [path] in the file manager, if it's a saved song, lyrics, or animated art file; otherwise opens the current `songs` folder. */
export function revealDownload(path: unknown): boolean {
  if (typeof path === 'string') {
    const target = normalize(path);
    if (
      locate('songs', target, AUDIO_EXTENSIONS) ||
      locate('lyrics', target, LYRICS_EXTENSIONS) ||
      locate('thumbnails', target, ANIMATED_ART_EXTENSIONS)
    ) {
      shell.showItemInFolder(target);
      return true;
    }
  }
  const songs = dirOf(currentRoot(), 'songs');
  if (usable(songs)) void shell.openPath(songs);
  return false;
}

/** Whether [path] still points to an existing downloaded song inside a managed `songs` folder. */
export function downloadExists(path: unknown): boolean {
  if (typeof path !== 'string') return false;
  return locate('songs', normalize(path), AUDIO_EXTENSIONS) !== null;
}

export interface ListedDownloadFile {
  path: string;
  fileName: string;
  stem: string;
  ext: string;
  sizeBytes: number;
  mtimeMs: number;
  lyricsExt: 'ttml' | 'lrc' | null;
  animatedArtExt: string | null;
  /** The song has its Spotify Canvas saved. */
  hasCanvas: boolean;
  title: string | null;
  artist: string | null;
  album: string | null;
  durationSec: number;
  hasCover: boolean;
  coverUrl: string | null;
}

export interface ResolvedLocalAudio {
  path: string;
  mime: string;
  sizeBytes: number;
}

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.alac': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.opus': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.webm': 'audio/webm',
  '.wav': 'audio/wav',
};

const THUMB_MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.ts': 'video/mp2t',
};

function normMeta(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Every file of [allowed] types below [dir], at most [MAX_WALK_DEPTH] folders deep; symlinks are never followed. */
async function walk(dir: string, allowed: Set<string>, depth = 0): Promise<{ full: string; rel: string }[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: { full: string; rel: string }[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (depth < MAX_WALK_DEPTH) {
        for (const inner of await walk(full, allowed, depth + 1)) out.push({ full: inner.full, rel: `${entry.name}/${inner.rel}` });
      }
    } else if (entry.isFile() && allowed.has(extname(entry.name).toLowerCase())) {
      out.push({ full, rel: entry.name });
    }
  }
  return out;
}

/**
 * Resolves what a `bitchord-local://` / `bitchord-thumb://` / `bitchord-cover://` URL names: an absolute path
 * inside a managed folder, or a bare file name (flat files of any root first, then the first match below them).
 */
async function resolveManaged(kind: Kind, allowed: Set<string>, name: unknown): Promise<string | null> {
  if (typeof name !== 'string' || !name || name.includes('\0')) return null;
  if (isAbsolute(name)) return locate(kind, normalize(name), allowed) ? normalize(name) : null;
  if (basename(name) !== name || name.includes('\\') || name === '..' || name === '.') return null;
  const roots = availableRoots();
  for (const root of roots) {
    const flat = join(dirOf(root, kind), name);
    if (locate(kind, flat, allowed)) return flat;
  }
  for (const root of roots) {
    const hit = (await walk(dirOf(root, kind), allowed)).find((f) => basename(f.full) === name);
    if (hit && locate(kind, hit.full, allowed)) return hit.full;
  }
  return null;
}

async function resolveLocalDirFile(
  kind: Kind,
  allowedExtensions: Set<string>,
  mimeByExt: Record<string, string>,
  fileName: unknown,
): Promise<ResolvedLocalAudio | null> {
  const target = await resolveManaged(kind, allowedExtensions, fileName);
  if (!target) return null;
  const info = await stat(target).catch(() => null);
  if (!info?.isFile()) return null;
  return {
    path: target,
    mime: mimeByExt[extname(target).toLowerCase()] ?? 'application/octet-stream',
    sizeBytes: info.size,
  };
}

/** Validates and resolves a downloaded audio file inside a managed `songs` folder for streaming playback. */
export function resolveLocalAudioFile(fileName: unknown): Promise<ResolvedLocalAudio | null> {
  return resolveLocalDirFile('songs', AUDIO_EXTENSIONS, AUDIO_MIME_BY_EXT, fileName);
}

function parseByteRange(header: string, sizeBytes: number): { start: number; end: number } | 'unsatisfiable' | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  let start: number;
  let end: number;
  if (!rawStart) {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'unsatisfiable';
    start = Math.max(0, sizeBytes - suffix);
    end = sizeBytes - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd ? Math.min(sizeBytes - 1, Number(rawEnd)) : sizeBytes - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= sizeBytes || end < start) {
    return 'unsatisfiable';
  }
  return { start, end };
}

/** Serves a validated local file with HTTP 200/206 byte ranges and CORS headers. */
export async function serveRangeRequest(
  request: Request,
  resolve: (fileName: string) => Promise<ResolvedLocalAudio | null>,
): Promise<Response> {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Content-Type, Accept-Ranges',
    'Accept-Ranges': 'bytes',
  };
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, HEAD', 'Access-Control-Allow-Headers': 'Range' },
    });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: cors });
  }

  let fileName = '';
  try {
    fileName = decodeURIComponent(new URL(request.url).pathname.replace(/^\/+/, ''));
  } catch {
    return new Response(null, { status: 400, headers: cors });
  }
  const file = await resolve(fileName);
  if (!file) return new Response(null, { status: 404, headers: cors });

  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    const parsed = parseByteRange(rangeHeader, file.sizeBytes);
    if (parsed === 'unsatisfiable') {
      return new Response(null, {
        status: 416,
        headers: { ...cors, 'Content-Range': `bytes */${file.sizeBytes}` },
      });
    }
    if (parsed) {
      const length = parsed.end - parsed.start + 1;
      const headers = {
        ...cors,
        'Content-Type': file.mime,
        'Content-Length': String(length),
        'Content-Range': `bytes ${parsed.start}-${parsed.end}/${file.sizeBytes}`,
      };
      if (request.method === 'HEAD') return new Response(null, { status: 206, headers });
      const body = Readable.toWeb(createReadStream(file.path, { start: parsed.start, end: parsed.end })) as ReadableStream;
      return new Response(body, { status: 206, headers });
    }
  }

  const headers = {
    ...cors,
    'Content-Type': file.mime,
    'Content-Length': String(file.sizeBytes),
  };
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers });
  const body = Readable.toWeb(createReadStream(file.path)) as ReadableStream;
  return new Response(body, { status: 200, headers });
}

/** Handles `bitchord-local://track/<fileName>` with HTTP Range support and CORS headers. */
export function handleLocalAudioRequest(request: Request): Promise<Response> {
  return serveRangeRequest(request, resolveLocalAudioFile);
}

/** Handles `bitchord-thumb://track/<fileName>` for saved animated cover art videos. */
export function handleLocalThumbRequest(request: Request): Promise<Response> {
  return serveRangeRequest(request, (name) =>
    resolveLocalDirFile('thumbnails', ANIMATED_ART_EXTENSIONS, THUMB_MIME_BY_EXT, name),
  );
}

export interface AnimatedArtLookupQuery {
  songPath?: string | null;
  title?: string | null;
  artist?: string | null;
  album?: string | null;
}

export interface FoundAnimatedArt {
  fileName: string;
  ext: string;
  url: string;
}

interface IndexedThumb {
  fileName: string;
  fullPath: string;
  stem: string;
  ext: string;
  root: ManagedRoot;
  tags: MediaFileTags;
}

/** Name a URL uses for [full]: the bare file name for a flat file of the default root (as before), else the full path. */
function urlName(root: ManagedRoot, kind: Kind, full: string): string {
  return root.isDefault && dirname(full) === dirOf(root, kind) ? basename(full) : full;
}

async function indexThumbnails(): Promise<IndexedThumb[]> {
  const items: IndexedThumb[] = [];
  for (const root of availableRoots()) {
    const dir = dirOf(root, 'thumbnails');
    for (const file of await walk(dir, ANIMATED_ART_EXTENSIONS)) {
      if (!locate('thumbnails', file.full, ANIMATED_ART_EXTENSIONS)) continue;
      const extDot = extname(file.rel).toLowerCase();
      // A Canvas belongs to its one song, and is nobody's cover.
      if (file.rel.slice(0, file.rel.length - extDot.length).endsWith(CANVAS_MARK)) continue;
      items.push({
        fileName: file.rel,
        fullPath: file.full,
        stem: file.rel.slice(0, file.rel.length - extDot.length),
        ext: extDot.slice(1),
        root,
        tags: await readMediaTags(file.full),
      });
    }
  }
  return items;
}

function matchAlbumThumb(thumbs: IndexedThumb[], album: string, artist: string): IndexedThumb | null {
  const wantAlbum = normMeta(album);
  if (!wantAlbum) return null;
  const wantArtist = normMeta(artist);
  const albumStem = normMeta(cleanFileName(album));
  const fullStem = artist ? normMeta(cleanFileName(`${artist} - ${album}`)) : '';

  let fallback: IndexedThumb | null = null;
  for (const item of thumbs) {
    const tagAlbum = normMeta(item.tags.album);
    const tagArtist = normMeta(item.tags.artist);
    const stemNorm = normMeta(item.stem);
    const albumMatches =
      tagAlbum === wantAlbum ||
      stemNorm === albumStem ||
      (fullStem !== '' && stemNorm === fullStem) ||
      stemNorm.endsWith(` - ${albumStem}`);
    if (!albumMatches) continue;
    if (wantArtist && (tagArtist === wantArtist || (fullStem !== '' && stemNorm === fullStem))) {
      return item;
    }
    fallback ??= item;
  }
  return fallback;
}

/** Looks up saved animated cover art by track stem or embedded/named album metadata in `BitChord/thumbnails`. */
export async function findAnimatedArt(query: unknown): Promise<FoundAnimatedArt | null> {
  if (!query || typeof query !== 'object') return null;
  const q = query as AnimatedArtLookupQuery;
  const thumbs = await indexThumbnails();
  if (!thumbs.length) return null;

  let songStem = '';
  let album = typeof q.album === 'string' ? q.album.trim() : '';
  let artist = typeof q.artist === 'string' ? q.artist.trim() : '';
  let title = typeof q.title === 'string' ? q.title.trim() : '';

  if (typeof q.songPath === 'string' && q.songPath) {
    const target = normalize(q.songPath);
    const song = sidecarSegments(target);
    if (song) {
      songStem = normMeta(song.segments.join('/'));
      const direct = thumbs.find((t) => t.root === song.root && normMeta(t.stem) === songStem);
      if (direct) {
        return {
          fileName: direct.fileName,
          ext: direct.ext,
          url: `bitchord-thumb://track/${encodeURIComponent(urlName(direct.root, 'thumbnails', direct.fullPath))}`,
        };
      }
      if (!album || !artist || !title) {
        const songTags = await readMediaTags(target);
        if (!album && songTags.album) album = songTags.album;
        if (!artist && songTags.artist) artist = songTags.artist;
        if (!title && songTags.title) title = songTags.title;
      }
    }
  }

  if (album) {
    const albumHit = matchAlbumThumb(thumbs, album, artist);
    if (albumHit) {
      return {
        fileName: albumHit.fileName,
        ext: albumHit.ext,
        url: `bitchord-thumb://track/${encodeURIComponent(urlName(albumHit.root, 'thumbnails', albumHit.fullPath))}`,
      };
    }
  }

  if (title) {
    const wantTitle = normMeta(title);
    const titleStem = normMeta(cleanFileName(title));
    const fullTitleStem = artist ? normMeta(cleanFileName(`${artist} - ${title}`)) : '';
    const titleHit = thumbs.find(
      (item) =>
        normMeta(item.tags.title) === wantTitle ||
        normMeta(item.stem) === titleStem ||
        (fullTitleStem !== '' && normMeta(item.stem) === fullTitleStem),
    );
    if (titleHit) {
      return {
        fileName: titleHit.fileName,
        ext: titleHit.ext,
        url: `bitchord-thumb://track/${encodeURIComponent(urlName(titleHit.root, 'thumbnails', titleHit.fullPath))}`,
      };
    }
  }

  return null;
}

/** Reads embedded cover art for a file inside a managed `songs` folder (a bare name or a full path). */
export async function readDownloadCover(fileName: unknown): Promise<EmbeddedCover | null> {
  const target = await resolveManaged('songs', AUDIO_EXTENSIONS, fileName);
  return target ? readEmbeddedCover(target) : null;
}

export interface ListedDownloads {
  files: ListedDownloadFile[];
  /** Folders used before that can't be reached now (an unplugged disk): their songs are not in [files] but still exist. */
  unavailable: string[];
}

function sidecarExt(lyrics: string, rel: string): 'ttml' | 'lrc' | null {
  for (const ext of ['ttml', 'lrc'] as const) {
    const path = join(lyrics, `${rel}.${ext}`);
    if (existsSync(path) && locate('lyrics', path, LYRICS_EXTENSIONS)) return ext;
  }
  return null;
}

function shortHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

/** Lists every audio file stored in every managed `songs` folder with embedded tags, duration, cover, and sidecar flags. */
export async function listDownloadsWithStatus(): Promise<ListedDownloads> {
  const roots = managedRoots();
  const thumbs = await indexThumbnails();
  const thumbByStem = new Map<string, IndexedThumb>();
  for (const t of thumbs) thumbByStem.set(`${t.root.base}|${normMeta(t.stem)}`, t);
  const files: ListedDownloadFile[] = [];
  for (const root of roots.filter((r) => usable(r.base))) {
    const songsRoot = dirOf(root, 'songs');
    const lyrics = dirOf(root, 'lyrics');
    const found = await walk(songsRoot, AUDIO_EXTENSIONS);
    const items = await Promise.all(
      found.map(async (file): Promise<ListedDownloadFile | null> => {
        if (!locate('songs', file.full, AUDIO_EXTENSIONS)) return null;
        const extDot = extname(file.rel).toLowerCase();
        const [info, tags] = await Promise.all([stat(file.full).catch(() => null), readMediaTags(file.full)]);
        if (!info) return null;
        const relNoExt = file.rel.slice(0, file.rel.length - extDot.length);
        const thumbMatch =
          thumbByStem.get(`${root.base}|${normMeta(relNoExt)}`) ??
          (tags.album ? matchAlbumThumb(thumbs, tags.album, tags.artist ?? '') : null);
        const name = urlName(root, 'songs', file.full);
        return {
          path: file.full,
          fileName: root.isDefault ? file.rel : `@${shortHash(root.base)}/${file.rel}`,
          stem: basename(file.rel, extDot),
          ext: extDot.slice(1),
          sizeBytes: info.size,
          mtimeMs: info.mtimeMs,
          lyricsExt: sidecarExt(lyrics, relNoExt),
          animatedArtExt: thumbMatch?.ext ?? null,
          hasCanvas: canvasFile(root, relNoExt) !== null,
          title: tags.title,
          artist: tags.artist,
          album: tags.album,
          durationSec: tags.durationSec,
          hasCover: tags.hasCover,
          coverUrl: tags.hasCover ? `bitchord-cover://track/${encodeURIComponent(name)}` : null,
        };
      }),
    );
    for (const item of items) if (item) files.push(item);
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return { files, unavailable: roots.filter((r) => !usable(r.base)).map((r) => r.base) };
}

export async function listDownloads(): Promise<ListedDownloadFile[]> {
  return (await listDownloadsWithStatus()).files;
}

/** Reads sidecar lyrics (`.ttml` or `.lrc`) saved alongside a downloaded song, in the lyrics folder of the song's root. */
export async function readLyrics(songPath: unknown): Promise<{ ext: 'ttml' | 'lrc'; content: string } | null> {
  const song = sidecarSegments(songPath);
  if (!song) return null;
  const lyrics = dirOf(song.root, 'lyrics');
  for (const ext of ['ttml', 'lrc'] as const) {
    const sidecar = join(lyrics, `${song.segments.join(sep)}.${ext}`);
    if (!locate('lyrics', sidecar, LYRICS_EXTENSIONS)) continue;
    const content = await readFile(sidecar, 'utf8').catch(() => '');
    if (content.trim()) return { ext, content };
  }
  return null;
}

/** Removes empty folders from [dir] up to (not including) [stop]; `rmdir` refuses a folder that holds anything. */
function pruneEmpty(dir: string, stop: string): void {
  let current = dir;
  while (current !== stop && relative(stop, current) && !relative(stop, current).startsWith('..')) {
    try {
      rmdirSync(current);
    } catch {
      return;
    }
    current = dirname(current);
  }
}

/**
 * Deletes the one file [path] (inside a managed `songs` folder that can be reached) along with its own lyrics and
 * animated-art sidecars; an album-shared animated cover stays until no remaining song shares the album.
 * A song on a disk that is not there returns false and nothing is touched.
 */
export async function deleteDownload(path: unknown): Promise<boolean> {
  if (typeof path !== 'string') return false;
  const target = normalize(path);
  const root = locate('songs', target, AUDIO_EXTENSIONS);
  if (!root) return false;
  const song = sidecarSegments(target);
  if (!song) return false;
  const deletedTags = await readMediaTags(target).catch(() => null);
  await unlink(target);
  pruneEmpty(dirname(target), dirOf(root, 'songs'));
  const rel = song.segments.join(sep);
  const removeSidecars = async (kind: Kind, extensions: Set<string>) => {
    for (const ext of extensions) {
      const sidecar = join(dirOf(root, kind), rel + ext);
      if (locate(kind, sidecar, extensions)) await unlink(sidecar).catch(() => {});
    }
    pruneEmpty(dirname(join(dirOf(root, kind), rel)), dirOf(root, kind));
  };
  const canvas = canvasFile(root, rel);
  if (canvas) await unlink(canvas).catch(() => {});
  await removeSidecars('lyrics', LYRICS_EXTENSIONS);
  await removeSidecars('thumbnails', ANIMATED_ART_EXTENSIONS);

  // Clean up an album-shared animated cover only once no remaining song shares that album.
  const deletedAlbum = deletedTags?.album?.trim();
  if (deletedAlbum) {
    let albumStillUsed = false;
    for (const other of availableRoots()) {
      for (const file of await walk(dirOf(other, 'songs'), AUDIO_EXTENSIONS)) {
        const tags = await readMediaTags(file.full).catch(() => null);
        if (tags?.album && normMeta(tags.album) === normMeta(deletedAlbum)) {
          albumStillUsed = true;
          break;
        }
      }
      if (albumStillUsed) break;
    }
    if (!albumStillUsed) {
      const thumbs = await indexThumbnails();
      const shared = matchAlbumThumb(thumbs, deletedAlbum, deletedTags?.artist ?? '');
      if (shared) await unlink(shared.fullPath).catch(() => {});
    }
  }
  return true;
}

export interface DownloadsStorage {
  songs: number;
  songCount: number;
  lyrics: number;
  animatedCovers: number;
  /** The app's own cache folder. */
  caches: number;
  /** What the window keeps in the profile folder: the covers and pages it cached, its databases, and the rest. */
  images: number;
  database: number;
  appData: number;
  /** The disk new downloads go to; 0 when it can't be asked. */
  diskTotal: number;
  diskFree: number;
}

async function sizeOf(dir: string, allowed: Set<string> | null): Promise<{ bytes: number; count: number }> {
  let bytes = 0;
  let count = 0;
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const inner = await sizeOf(full, allowed);
      bytes += inner.bytes;
      count += inner.count;
    } else if (entry.isFile() && (!allowed || allowed.has(extname(entry.name).toLowerCase()))) {
      bytes += (await stat(full).catch(() => null))?.size ?? 0;
      count++;
    }
  }
  return { bytes, count };
}

/** Sizes by type, over every managed folder that can be reached. */
export async function downloadsStorage(): Promise<DownloadsStorage> {
  const out: DownloadsStorage = { songs: 0, songCount: 0, lyrics: 0, animatedCovers: 0, caches: 0, images: 0, database: 0, appData: 0, diskTotal: 0, diskFree: 0 };
  for (const root of availableRoots()) {
    const songs = await sizeOf(dirOf(root, 'songs'), AUDIO_EXTENSIONS);
    out.songs += songs.bytes;
    out.songCount += songs.count;
    out.lyrics += (await sizeOf(dirOf(root, 'lyrics'), LYRICS_EXTENSIONS)).bytes;
    out.animatedCovers += (await sizeOf(dirOf(root, 'thumbnails'), ANIMATED_ART_EXTENSIONS)).bytes;
  }
  const own = ensureAppFolders();
  out.caches = (await sizeOf(join(own, 'cache'), null)).bytes;
  const profile = app.getPath('userData');
  for (const entry of await readdir(profile, { withFileTypes: true }).catch(() => [])) {
    const full = join(profile, entry.name);
    const bytes = entry.isDirectory() ? (await sizeOf(full, null)).bytes : entry.isFile() ? ((await stat(full).catch(() => null))?.size ?? 0) : 0;
    if (entry.name === 'Cache') out.images += bytes;
    else if (entry.name === 'IndexedDB') out.database += bytes;
    else out.appData += bytes;
  }
  const disk = await statfs(currentRoot().base).catch(() => statfs(own).catch(() => null));
  if (disk) {
    out.diskTotal = disk.blocks * disk.bsize;
    out.diskFree = disk.bavail * disk.bsize;
  }
  return out;
}

/**
 * Empties the app's own `cache` folder (plain files only, never a folder or a link): data that is fetched again
 * when needed. Never touches songs, lyrics, covers, playlists, history or settings.
 */
export async function clearCacheFolder(): Promise<number> {
  const dir = join(ensureAppFolders(), 'cache');
  let freed = 0;
  try {
    if (lstatSync(dir).isSymbolicLink()) return 0;
  } catch {
    return 0;
  }
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isFile()) continue;
    const full = join(dir, entry.name);
    const size = (await stat(full).catch(() => null))?.size ?? 0;
    if (await unlink(full).then(() => true, () => false)) freed += size;
  }
  return freed;
}
