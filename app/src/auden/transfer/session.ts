import { create } from 'zustand';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Cancelled, runTransfer, type EngineDeps, type Progress, type UnitResult } from './engine';
import { selectedUnits, summarize, targetsFor, unitId, type Kind, type Offer, type SourceId, type Summary, type TargetId, type Unit } from './model';
import { clearResume, readResume, writeResume, type ResumeRecord } from './resume';

/**
 * "Transfer music" as one process-wide session: what a source offers, what the listener ticked, and the transfer
 * running. It goes on when the page is left. Nothing is written to the listener's account before `confirm()`, which
 * only works from the confirmation step (the page shows how many items go where, and asks).
 */

export interface TransferDeps extends EngineDeps {
  readOffer(source: Exclude<SourceId, 'files'>): Promise<Offer>;
}

export type Phase = 'idle' | 'loading' | 'choosing' | 'confirming' | 'running' | 'done' | 'failed';

interface TransferState {
  phase: Phase;
  source: SourceId | null;
  target: TargetId | null;
  offer: Offer | null;
  ticked: string[];
  summary: Summary | null;
  progress: Progress | null;
  results: UnitResult[];
  /** Units an earlier run had finished, left out of this one. */
  carried: number;
  /** Units an earlier run finished, to skip when the one on the confirmation step is confirmed. */
  carriedIds: string[];
  resumable: ResumeRecord | null;
  error: string | null;
  setRoute(source: SourceId, target: TargetId): void;
  open(): Promise<void>;
  openFiles(files: File[]): void;
  toggle(id: string): void;
  toggleAll(kind: Kind): void;
  review(): void;
  back(): void;
  confirm(): Promise<void>;
  cancel(): void;
  resume(): void;
  discardResume(): void;
  reset(): void;
}

let injected: TransferDeps | null = null;
/** Tests hand the session fakes here. */
export function setTransferDeps(deps: TransferDeps | null): void {
  injected = deps;
}
async function deps(): Promise<TransferDeps> {
  return injected ?? (await import('./realDeps')).realDeps;
}

let controller: AbortController | null = null;
let fileMap = new Map<string, File>();

const kindOfUnits = (offer: Offer, kind: Kind): Unit[] => (kind === 'playlist' || kind === 'file' ? offer.playlists : kind === 'album' ? offer.albums : kind === 'artist' ? offer.artists : []);

export const useTransfer = create<TransferState>()((set, get) => {
  const run = async (source: SourceId, target: TargetId, units: Unit[], done: Set<string>): Promise<void> => {
    controller = new AbortController();
    const signal = controller.signal;
    const persist = source !== 'files';
    if (persist) writeResume({ source, target, units, done: [...done] });
    set({ phase: 'running', progress: null, results: [], carried: done.size, error: null });
    try {
      const d = await deps();
      const results = await runTransfer(d, {
        source,
        target,
        units,
        skip: done,
        files: fileMap,
        signal,
        note: translateUi('transfer.account_note'),
        onProgress: (progress) => set({ progress }),
        onUnit: (r) => {
          for (const id of r.covers ?? [r.unit.id]) done.add(id);
          if (persist) writeResume({ source, target, units, done: [...done] });
        },
      });
      if (units.every((u) => done.has(u.id))) clearResume();
      set({ phase: 'done', results, progress: null, resumable: readResume() });
    } catch (error) {
      if (error instanceof Cancelled || signal.aborted) set({ phase: 'idle', progress: null, resumable: readResume(), offer: null, ticked: [], summary: null, carriedIds: [] });
      else set({ phase: 'failed', progress: null, error: error instanceof Error ? error.message : 'failed', resumable: readResume() });
    } finally {
      controller = null;
    }
  };

  return {
    phase: 'idle',
    source: null,
    target: null,
    offer: null,
    ticked: [],
    summary: null,
    progress: null,
    results: [],
    carried: 0,
    carriedIds: [],
    resumable: readResume(),
    error: null,

    setRoute: (source, target) => {
      if (get().phase !== 'idle' || !targetsFor(source).includes(target)) return;
      set({ source, target });
    },

    open: async () => {
      const { source, target, phase } = get();
      if (phase !== 'idle' || !source || !target || source === 'files') return;
      set({ phase: 'loading', error: null, offer: null, ticked: [] });
      try {
        const offer = await (await deps()).readOffer(source);
        // Nothing was readable at all: say so rather than show an empty chooser.
        const empty = !offer.likes && !offer.playlists.length && !offer.albums.length && !offer.artists.length;
        if (empty && offer.unreadable.size >= 1) set({ phase: 'failed', error: 'unreadable' });
        else if (get().phase === 'loading') set({ phase: 'choosing', offer });
      } catch (error) {
        set({ phase: 'failed', error: error instanceof Error ? error.message : 'failed' });
      }
    },

    openFiles: (files) => {
      if (get().phase !== 'idle' || !files.length) return;
      fileMap = new Map();
      const units: Unit[] = files.map((f, i) => {
        const id = unitId('file', `${i}:${f.name}`);
        fileMap.set(id, f);
        return { id, kind: 'file', title: f.name.replace(/\.(auden\.json|m3u8?|xspf|json)$/i, ''), ref: f.name };
      });
      set({ source: 'files', target: 'device', offer: { likes: false, playlists: units, albums: [], artists: [], unreadable: new Set() }, ticked: units.map((u) => u.id), phase: 'choosing' });
    },

    toggle: (id) => {
      if (get().phase !== 'choosing') return;
      set((s) => ({ ticked: s.ticked.includes(id) ? s.ticked.filter((t) => t !== id) : [...s.ticked, id] }));
    },

    toggleAll: (kind) => {
      const { offer, phase } = get();
      if (phase !== 'choosing' || !offer) return;
      const ids = kind === 'likes' ? [unitId('likes', 'liked')] : kindOfUnits(offer, kind).map((u) => u.id);
      set((s) => (ids.every((i) => s.ticked.includes(i)) ? { ticked: s.ticked.filter((t) => !ids.includes(t)) } : { ticked: [...new Set([...s.ticked, ...ids])] }));
    },

    review: () => {
      const { phase, offer, target, ticked } = get();
      if (phase !== 'choosing' || !offer || !target) return;
      const units = selectedUnits(offer, new Set(ticked));
      if (!units.length) return;
      set({ phase: 'confirming', summary: summarize(target, units) });
    },

    back: () => {
      const { phase } = get();
      if (phase === 'confirming') set({ phase: 'choosing', summary: null });
      else if (phase === 'choosing' || phase === 'failed') set({ phase: 'idle', offer: null, ticked: [], summary: null, error: null, carriedIds: [] });
    },

    confirm: async () => {
      const { phase, offer, source, target, ticked } = get();
      if (phase !== 'confirming' || !offer || !source || !target) return;
      await run(source, target, selectedUnits(offer, new Set(ticked)), new Set(get().carriedIds));
    },

    cancel: () => {
      if (get().phase === 'running') controller?.abort();
    },

    // Taking a stop up again asks again: it goes through the same confirmation, with only what is left.
    resume: () => {
      const record = get().resumable ?? readResume();
      const { phase } = get();
      if (!record || (phase !== 'idle' && phase !== 'done')) return;
      const offer: Offer = {
        likes: record.units.some((u) => u.kind === 'likes'),
        playlists: record.units.filter((u) => u.kind === 'playlist'),
        albums: record.units.filter((u) => u.kind === 'album'),
        artists: record.units.filter((u) => u.kind === 'artist'),
        unreadable: new Set(),
      };
      const left = record.units.filter((u) => !record.done.includes(u.id));
      set({
        phase: 'confirming',
        source: record.source,
        target: record.target,
        offer,
        ticked: record.units.map((u) => u.id),
        carriedIds: record.done,
        summary: summarize(record.target, left),
        results: [],
        error: null,
      });
    },

    discardResume: () => {
      clearResume();
      set({ resumable: null });
    },

    reset: () => {
      if (get().phase === 'running') return;
      set({ phase: 'idle', source: null, target: null, offer: null, ticked: [], summary: null, progress: null, results: [], carried: 0, carriedIds: [], error: null, resumable: readResume() });
    },
  };
});
