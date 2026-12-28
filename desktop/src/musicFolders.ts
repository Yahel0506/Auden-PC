import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';

/**
 * The folders of music the listener keeps on this computer, read by the app itself. The browser's own folder access left
 * songs out without a word (AUD-80): folders reached by a link, any name with a character Windows doesn't take ("R.E.M.",
 * "Debut?"), and in a session with no UTF-8 locale every name with an accent, where it never ended. Here a folder is read
 * as it is. The page only ever names a folder the listener chose in the system's dialog, by the id it was given.
 */

const AUDIO = new Set(['.mp3', '.m4a', '.m4b', '.aac', '.flac', '.ogg', '.oga', '.opus', '.wav', '.weba', '.webm', '.wma', '.aif', '.aiff', '.alac', '.mka']);
const PICTURES = new Set(['.jpg', '.jpeg', '.png', '.webp']);
/** What an album's picture is called, the likeliest first. */
const COVER_NAMES = ['cover', 'folder', 'front', 'album', 'portada', 'artwork'];
const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.m4b': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg',
  '.opus': 'audio/ogg', '.wav': 'audio/wav', '.weba': 'audio/webm', '.webm': 'audio/webm', '.wma': 'audio/x-ms-wma', '.aif': 'audio/aiff', '.aiff': 'audio/aiff',
  '.alac': 'audio/mp4', '.mka': 'audio/x-matroska', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};

export interface ListedMusic {
  files: { relPath: string; size: number; modifiedAt: number }[];
  /** The picture of each folder that has one, by the folder's path (empty for the chosen folder itself). */
  covers: Record<string, string>;
  /** What could not be read. */
  errors: string[];
}

const nameOf = (error: unknown): string => (error as NodeJS.ErrnoException).code ?? String(error);

/** Every song under [root], its folders and what they link to; a folder is entered once, however it is reached. */
export async function listMusic(root: string): Promise<ListedMusic> {
  const out: ListedMusic = { files: [], covers: {}, errors: [] };
  const entered = new Set<string>();
  const walk = async (dir: string, rel: string): Promise<void> => {
    let entries;
    try {
      const real = await realpath(dir);
      if (entered.has(real)) return;
      entered.add(real);
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      out.errors.push(`${rel || '/'}: ${nameOf(error)}`);
      return;
    }
    const pictures: string[] = [];
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      // Hidden: a bin, a sync tool's folder, the "._" twin a Mac leaves beside each song.
      if (entry.name.startsWith('.')) continue;
      const full = join(dir, entry.name);
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      const ext = extname(entry.name).toLowerCase();
      const song = AUDIO.has(ext);
      const picture = PICTURES.has(ext);
      if (entry.isDirectory()) {
        await walk(full, relPath);
        continue;
      }
      if (!song && !picture && !entry.isSymbolicLink()) continue;
      try {
        const info = await stat(full);
        if (info.isDirectory()) await walk(full, relPath);
        else if (!info.isFile()) continue;
        else if (song) out.files.push({ relPath, size: info.size, modifiedAt: Math.round(info.mtimeMs) });
        else if (picture) pictures.push(entry.name);
      } catch (error) {
        // A link to something that isn't there any more is nobody's song.
        if (!(entry.isSymbolicLink() && nameOf(error) === 'ENOENT')) out.errors.push(`${relPath}: ${nameOf(error)}`);
      }
    }
    const stem = (name: string) => name.slice(0, name.length - extname(name).length).toLowerCase();
    const cover = COVER_NAMES.map((wanted) => pictures.find((p) => stem(p) === wanted)).find(Boolean) ?? (pictures.length === 1 ? pictures[0] : undefined);
    if (cover) out.covers[rel] = rel ? `${rel}/${cover}` : cover;
  };
  await walk(root, '');
  return out;
}

export type PickedFolder = { id: string; name: string } | { taken: string };

/** The chosen folders, kept in [file]: id → path. */
export class MusicFolders {
  private folders: Record<string, string> | null = null;
  constructor(private readonly file: () => string) {}

  private all(): Record<string, string> {
    if (!this.folders) {
      try {
        const saved = JSON.parse(readFileSync(this.file(), 'utf8')) as unknown;
        this.folders = saved && typeof saved === 'object' ? Object.fromEntries(Object.entries(saved).filter(([, path]) => typeof path === 'string')) : {};
      } catch {
        this.folders = {};
      }
    }
    return this.folders;
  }

  private save(): void {
    const file = this.file();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(this.all(), null, 2));
    renameSync(`${file}.tmp`, file);
  }

  /** [path], as the listener chose it. One inside or around another ([taken], its id) would have every song twice. */
  async add(path: string, id: string): Promise<PickedFolder> {
    const real = await realpath(path);
    for (const [other, there] of Object.entries(this.all())) {
      const known = await realpath(there).catch(() => resolve(there));
      if (known === real || known.startsWith(real + sep) || real.startsWith(known + sep)) return { taken: other };
    }
    this.all()[id] = path;
    this.save();
    return { id, name: basename(path) || path };
  }

  remove(id: string): void {
    if (!(id in this.all())) return;
    delete this.all()[id];
    this.save();
  }

  /** Whether each folder can be read now: a drive that isn't plugged in is not. */
  async there(ids: readonly string[]): Promise<Record<string, boolean>> {
    const out: Record<string, boolean> = {};
    for (const id of ids) {
      const path = this.all()[id];
      out[id] = !!path && (await stat(path).then((s) => s.isDirectory(), () => false));
    }
    return out;
  }

  async list(id: string): Promise<ListedMusic | null> {
    const path = this.all()[id];
    return path ? listMusic(path) : null;
  }

  /** The song or picture at [name], `<id>/<path inside the folder>`; null for anything else. */
  async fileAt(name: string): Promise<{ path: string; mime: string; sizeBytes: number } | null> {
    const slash = name.indexOf('/');
    const root = this.all()[name.slice(0, slash)];
    if (slash < 1 || !root) return null;
    const path = resolve(root, name.slice(slash + 1));
    const inside = relative(root, path);
    const mime = MIME[extname(path).toLowerCase()];
    if (!inside || inside.startsWith('..') || resolve(root, inside) !== path || !mime) return null;
    const info = await stat(path).catch(() => null);
    return info?.isFile() ? { path, mime, sizeBytes: info.size } : null;
  }
}

/** Where the page reads them from, on its own address. */
export const MUSIC_PATH = '/__music/';
