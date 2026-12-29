import { create } from 'zustand';
import { libraryRoots } from '../../db/libraryDao';
import { folderArtKey, planGone, plausiblySameFolder, SCAN_VERSION } from './diff';
import { attachLyrics, tidyCovers } from './sidecars';
import { applyBatch, dropFiles, knownFiles, tellReaders } from './apply';
import type { ScanArt, ScanEntry, ScanMessage, ScanRequest, ScanSource, SongCover } from './protocol';
import type { LibraryRootRow } from '../../db/schema';
import { desktop } from '@/desktop';
import { musicUrl, sessionFiles, useRoots } from '../roots';
import { useJobs } from '../../jobs/jobs';
import { number, t as translateUi } from '../../backup/ui/i18n';

export interface ScanState {
  scanning: boolean;
  rootId: string | null;
  seen: number;
  parsed: number;
  error: string | null;
  /** The last finished scan: what it added, changed and removed. */
  last: { added: number; changed: number; removed: number; complete: boolean } | null;
}

export const useScan = create<ScanState>(() => ({ scanning: false, rootId: null, seen: 0, parsed: 0, error: null, last: null }));

let nextScanId = 1;
const running = new Map<string, Promise<void>>();

/** Whether a root can be scanned now: a granted handle, or files picked this session. */
async function sourceOf(rootId: string): Promise<{ source: ScanSource; lyrics?: Record<string, string[]> } | null> {
  const root = await libraryRoots.get(rootId);
  if (!root) return null;
  if (root.kind === 'path') {
    const listed = root.folderId ? await desktop?.music?.list(root.folderId) : null;
    if (!listed) return null;
    const at = (relPath: string) => musicUrl(root.folderId!, relPath);
    return {
      lyrics: listed.lyrics,
      source: {
        kind: 'urls',
        files: listed.files.map((f) => ({ ...f, url: at(f.relPath) })),
        covers: Object.fromEntries(Object.entries(listed.covers).map(([folder, c]) => [folder, { url: at(c.relPath), key: folderArtKey(rootId, c) }])),
        errors: listed.errors,
      },
    };
  }
  if (root.kind === 'fsa') return root.handle && useRoots.getState().access[rootId] === 'granted' ? { source: { kind: 'dir', handle: root.handle } } : null;
  const files = sessionFiles.get(rootId);
  return files ? { source: { kind: 'files', files: [...files].map(([relPath, file]) => ({ relPath, file })) } } : null;
}

/**
 * Scans a root incrementally. One scan per root at a time in this tab, and one across tabs (a Web Lock),
 * so two scans never race on the unique `localUri`. The walk reports batches that are written as they
 * arrive, so an interrupted scan resumes where it left off (the next diff sees what is already indexed).
 * [ofItself]: the app started it, not the listener; it takes nothing out of the library.
 */
export function scanRoot(rootId: string, { ofItself = false }: { ofItself?: boolean } = {}): Promise<void> {
  const existing = running.get(rootId);
  if (existing) return existing;
  const run = withLock(`auden-scan:${rootId}`, () => doScan(rootId, ofItself)).finally(() => running.delete(rootId));
  running.set(rootId, run);
  return run;
}

async function withLock(name: string, fn: () => Promise<void>): Promise<void> {
  const locks = (typeof navigator !== 'undefined' ? navigator.locks : undefined) as LockManager | undefined;
  if (!locks) return fn();
  return locks.request(name, { ifAvailable: true }, async (lock) => {
    if (lock) await fn(); // another tab is scanning this root: nothing to do
  });
}

/** Indexed by an app that read less of the files, or never to the end: every file is read again. */
export const isOutdated = (root: LibraryRootRow | undefined): boolean => !!root?.scannedAt && (root.scanVersion ?? 1) < SCAN_VERSION;

/** How long the result of an import stays on screen. */
const RESULT_MS = 8000;

async function doScan(rootId: string, ofItself: boolean): Promise<void> {
  // Said before anything is read: a big folder takes a while, and must not look like a button that did nothing.
  useScan.setState({ scanning: true, rootId, seen: 0, parsed: 0, error: null });
  const from = await sourceOf(rootId);
  if (!from) {
    useScan.setState({ scanning: false, error: 'The folder isn’t connected.' });
    return;
  }
  const scanned = await libraryRoots.get(rootId);
  const known = await knownFiles(rootId);
  const scanId = nextScanId++;
  const jobId = `scan:${rootId}`;
  let shown = false;
  const cancel = () => worker.postMessage({ type: 'cancel', scanId });
  /** The progress banner, on every page. A folder already indexed that has nothing new is checked without a word. */
  const show = () => {
    if (shown) return;
    shown = true;
    useJobs.getState().start({ id: jobId, title: scanned?.name ?? '', total: 0, cancel });
  };
  const end = (detail: string | null) => {
    if (!shown) return;
    if (detail === null) useJobs.getState().dismiss(jobId);
    else {
      useJobs.getState().finish(jobId, detail);
      setTimeout(() => {
        // Unless the same folder is being scanned again by then.
        if (useJobs.getState().jobs.some((j) => j.id === jobId && j.finished)) useJobs.getState().dismiss(jobId);
      }, RESULT_MS);
    }
  };
  const worker = new Worker(new URL('./indexer.worker.ts', import.meta.url), { type: 'module' });
  let added = 0;
  let changed = 0;
  if (!scanned?.scannedAt || isOutdated(scanned)) show();
  try {
    const finished = await new Promise<Extract<ScanMessage, { type: 'done' }>>((resolve, reject) => {
      let writes: Promise<unknown> = Promise.resolve();
      const entries: ScanEntry[] = [];
      const art: ScanArt[] = [];
      const covers: SongCover[] = [];
      worker.onmessage = (event: MessageEvent<ScanMessage>) => {
        const msg = event.data;
        if (msg.scanId !== scanId) return;
        if (msg.type === 'progress') {
          useScan.setState({ seen: msg.seen, parsed: msg.parsed });
          if (msg.parsed) show();
          if (shown) {
            useJobs.getState().update(
              jobId,
              msg.total === null
                ? { detail: translateUi('local_library_page.index_progress', { seen: number(msg.found) }) }
                : { done: msg.seen, total: msg.total, detail: translateUi('pages_locallibrarypage_indexing') },
            );
          }
        } else if (msg.type === 'batch') {
          // Reading is faster than saving: what arrived meanwhile is saved together.
          entries.push(...msg.entries);
          art.push(...msg.art);
          covers.push(...msg.covers);
          writes = writes
            .then(async () => {
              if (!entries.length && !covers.length) return;
              const r = await applyBatch(rootId, entries.splice(0), art.splice(0), covers.splice(0));
              added += r.added;
              changed += r.changed;
            })
            .catch(reject);
        } else writes.then(() => resolve(msg), reject);
      };
      worker.onerror = (e) => reject(new Error(e.message || 'The indexer stopped.'));
      const request: ScanRequest = { type: 'scan', scanId, source: from.source, known, reread: isOutdated(scanned) };
      worker.postMessage(request);
    });
    const root = await libraryRoots.get(rootId);
    const knownPaths = known.map((k) => k.relPath);
    // A picked folder (no handle) is tied to its root by name alone: see plausiblySameFolder.
    const sameFolder = root?.kind !== 'files' || plausiblySameFolder(knownPaths, finished.seen);
    // A walk that finds nothing where there was music is a drive that isn't there, not a library emptied (planGone).
    const trusted = finished.complete && sameFolder && (finished.seen.length > 0 || !knownPaths.length);
    // Nobody asked for this one: it reads again what is there, and leaves what it misses to a scan the listener starts.
    const gone = ofItself ? [] : planGone(knownPaths, finished.seen, trusted);
    const removed = await dropFiles(rootId, gone);
    // Read to the end but for a folder or two that can't be: it is not all to be read again at each start.
    const read = !finished.cancelled && sameFolder && finished.seen.length > 0;
    if (from.lyrics && read) await attachLyrics(rootId, from.lyrics);
    if (root && trusted) {
      await libraryRoots.put({ ...root, scannedAt: Date.now(), scanVersion: SCAN_VERSION });
      await tidyCovers();
    } else if (root?.scannedAt && read) await libraryRoots.put({ ...root, scanVersion: SCAN_VERSION });
    useScan.setState({
      last: { added, changed, removed, complete: trusted },
      error: finished.cancelled
        ? null
        : !finished.complete
          ? `Some files couldn’t be read (${finished.errors.length}); nothing was removed.`
          : !sameFolder
            ? 'This doesn’t look like the folder that was indexed, so nothing was removed. Use Reconnect folder on the original one, or remove it first.'
            : null,
    });
    end(finished.cancelled ? null : finished.seen.length ? translateUi('group_list.song_count', { count: finished.seen.length }) : translateUi('pages_locallibrarypage_no_songs_found_yet'));
  } catch (error) {
    end(translateUi('local_library_page.scan_failed'));
    useScan.setState({ error: error instanceof Error ? error.message : String(error) });
  } finally {
    worker.terminate();
    tellReaders();
    useScan.setState({ scanning: false });
  }
}
