import { create } from 'zustand';
import { libraryRoots } from '../db/libraryDao';
import { requestPersistence } from '../db/persist';
import { knownFiles } from './scan/apply';
import { plausiblySameFolder } from './scan/diff';
import type { LibraryRootRow } from '../db/schema';
import { desktop } from '@/desktop';

/**
 * Folder access for this session. Chromium keeps a directory handle per root and re-asks permission with a
 * tap (`reconnect`, called from a click: requestPermission needs the gesture, so it runs before any await).
 * Firefox has no handles: a root there is a name plus the index it left, and its files exist only while
 * this page holds the `File`s the user picked (`sessionFiles`).
 */

export type RootAccess = 'granted' | 'prompt' | 'files' | 'offline';

/** Files picked with `<input webkitdirectory>` this session: rootId → relPath → File. */
export const sessionFiles = new Map<string, Map<string, File>>();

export const fsaSupported = (): boolean => !!desktop?.music || (typeof window !== 'undefined' && 'showDirectoryPicker' in window);

interface RootsState {
  roots: LibraryRootRow[];
  access: Record<string, RootAccess>;
  loaded: boolean;
}
export const useRoots = create<RootsState>(() => ({ roots: [], access: {}, loaded: false }));

type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission(d: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(d: { mode: 'read' }): Promise<PermissionState>;
};

/** Query only, never request: this runs without a gesture (a crossfade, a queue advance). */
export async function accessOf(root: LibraryRootRow): Promise<RootAccess> {
  if (root.kind === 'path') return root.folderId && (await desktop?.music?.there([root.folderId]).catch(() => null))?.[root.folderId] ? 'granted' : 'offline';
  if (root.kind === 'files') return sessionFiles.has(root.id) ? 'files' : 'offline';
  if (!root.handle) return 'offline';
  try {
    return (await (root.handle as PermissionHandle).queryPermission({ mode: 'read' })) === 'granted' ? 'granted' : 'prompt';
  } catch {
    return 'offline';
  }
}

const listeners = new Set<() => void>();
/** Fires after the roots or their access changed (the link index rebuilds its notion of "usable"). */
export function onRootsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function refreshRoots(): Promise<void> {
  const roots = await libraryRoots.all();
  const entries = await Promise.all(roots.map(async (r) => [r.id, await accessOf(r)] as const));
  useRoots.setState({ roots, access: Object.fromEntries(entries), loaded: true });
  listeners.forEach((l) => l());
}

/** Whether the root's files can be read right now. */
export function isUsable(rootId: string): boolean {
  const a = useRoots.getState().access[rootId];
  return a === 'granted' || a === 'files';
}

const newId = (): string => (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10));

/** Where the desktop app serves a song or picture of one of its folders (desktop/src/musicFolders.ts). */
export const musicUrl = (folderId: string, relPath: string): string => `/__music/${folderId}/${relPath.split('/').map(encodeURIComponent).join('/')}`;

/** The desktop app: the system's own dialog, and the app reads the folder itself. */
async function addDesktopFolder(music: NonNullable<NonNullable<typeof desktop>['music']>): Promise<LibraryRootRow | { duplicate: string } | null> {
  const picked = await music.pick();
  if (!picked) return null;
  const roots = await libraryRoots.all();
  if ('taken' in picked) {
    const there = roots.find((r) => r.folderId === picked.taken);
    if (there) return { duplicate: there.name };
    // Known to the app and to nobody here (a library that was replaced): forgotten, and chosen again.
    await music.remove(picked.taken);
    return addDesktopFolder(music);
  }
  // Added when the browser read the folders (Desktop 0.1.0): the same one goes on, with what was known of its songs.
  const before = roots.find((r) => r.kind === 'fsa' && r.name === picked.name);
  const same = before && (await isSameFolder(before.id, picked.id, music));
  const { handle: _handle, ...kept } = (same ? before : { id: newId(), name: picked.name, addedAt: Date.now() }) as LibraryRootRow;
  void _handle;
  const row: LibraryRootRow = { ...kept, kind: 'path', folderId: picked.id, scannedAt: null };
  await libraryRoots.put(row);
  void requestPersistence();
  await refreshRoots();
  return row;
}

async function isSameFolder(rootId: string, folderId: string, music: NonNullable<NonNullable<typeof desktop>['music']>): Promise<boolean> {
  const known = (await knownFiles(rootId)).map(([path]) => path);
  return plausiblySameFolder(known, ((await music.list(folderId))?.files ?? []).map((f) => f.relPath));
}

/** Chromium: pick a folder. Must be called straight from a click. Null when cancelled; `failed` when the browser would not give it. */
export async function addFolder(): Promise<LibraryRootRow | { duplicate: string } | { failed: string } | null> {
  if (desktop?.music) {
    try {
      return await addDesktopFolder(desktop.music);
    } catch (error) {
      return { failed: error instanceof Error ? error.message : String(error) };
    }
  }
  const picker = (window as unknown as { showDirectoryPicker(o?: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
  let handle: FileSystemDirectoryHandle;
  try {
    handle = await picker.call(window, { id: 'auden-music', mode: 'read' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null; // cancelled
    console.error('Auden: the folder could not be opened', error);
    return { failed: error instanceof Error ? error.message : String(error) };
  }
  // The same folder twice, or a folder inside / around another, would index every song twice.
  for (const root of await libraryRoots.all()) {
    if (root.kind !== 'fsa' || !root.handle) continue;
    if (await root.handle.isSameEntry(handle)) return { duplicate: root.name };
    if ((await root.handle.resolve(handle)) || (await handle.resolve(root.handle))) return { duplicate: root.name };
  }
  const row: LibraryRootRow = { id: newId(), name: handle.name, kind: 'fsa', handle, addedAt: Date.now(), scannedAt: null };
  await libraryRoots.put(row);
  void requestPersistence();
  await refreshRoots();
  return row;
}

/** Desktop app, at start: the folders already in the library are readable again without a tap (desktop/src/folderAccess.ts). */
export async function restoreAccess(): Promise<void> {
  const w = window as unknown as { bitchordDesktop?: { folders?: { restore(): Promise<unknown> } }; __audenRestoreFolders?: () => Promise<void> };
  const restore = w.bitchordDesktop?.folders?.restore;
  if (!restore) return;
  const roots = await libraryRoots.all();
  const waiting: PermissionHandle[] = [];
  for (const root of roots) if (root.handle && (await accessOf(root)) === 'prompt') waiting.push(root.handle as PermissionHandle);
  if (!waiting.length) return;
  // Asked all at once: the click's rights last a few seconds. One that is refused stays with its "Reconnect" button.
  w.__audenRestoreFolders = async () => void (await Promise.allSettled(waiting.map((h) => h.requestPermission({ mode: 'read' }))));
  await restore().catch(() => {});
  delete w.__audenRestoreFolders;
}

/** Chromium: the "Reconectar carpeta" tap. */
export async function reconnect(root: LibraryRootRow): Promise<boolean> {
  if (root.kind !== 'fsa' || !root.handle) return false;
  const result = await (root.handle as PermissionHandle).requestPermission({ mode: 'read' });
  await refreshRoots();
  return result === 'granted';
}

/**
 * Firefox: the files of a picked folder. Reconnecting binds the pick to an existing root, but only when the
 * folder has the same name (a different folder is refused). Adding never joins a root by name: that would let
 * any other folder called "Music" take over an existing index; a name already in use asks for Reconnect instead.
 */
export async function adoptPickedFiles(files: File[], reconnectRootId?: string): Promise<LibraryRootRow | { duplicate: string } | null> {
  const top = files[0]?.webkitRelativePath.split('/')[0];
  if (!top) return null;
  const roots = await libraryRoots.all();
  let root: LibraryRootRow | undefined;
  if (reconnectRootId) {
    root = roots.find((r) => r.id === reconnectRootId);
    if (!root || root.name !== top) return null;
  } else {
    const same = roots.find((r) => r.kind === 'files' && r.name === top);
    if (same) return { duplicate: same.name };
    root = { id: newId(), name: top, kind: 'files', addedAt: Date.now(), scannedAt: null };
    await libraryRoots.put(root);
    void requestPersistence();
  }
  const map = new Map<string, File>();
  for (const file of files) {
    const rel = file.webkitRelativePath.split('/').slice(1).join('/');
    if (rel) map.set(rel, file);
  }
  sessionFiles.set(root.id, map);
  await refreshRoots();
  return root;
}

export async function removeFolder(rootId: string): Promise<void> {
  sessionFiles.delete(rootId);
  const folderId = (await libraryRoots.get(rootId))?.folderId;
  await libraryRoots.remove(rootId);
  if (folderId) await desktop?.music?.remove(folderId);
  await refreshRoots();
}
