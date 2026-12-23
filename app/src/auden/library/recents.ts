import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { QueueSource } from '@/playback/queue/timeline';
import { usePlayer } from '@/state/player';
import { useDjSets } from '@/auden/dj/savedSets';

/** Library's recents (LibraryScreen.kt): the lists played lately, newest first. The PC kept no such record, so this is it. */
export const MAX_RECENTS = 20;
export const RECENTS_SHOWN = 6;

export interface RecentList {
  kind: 'album' | 'playlist' | 'spotify' | 'local' | 'radio' | 'dj';
  /** The list's own id (a Spotify list without its `spotify:` prefix; a radio's seed song; a DJ set's id). */
  id: string;
  title: string;
  thumbnail: string | null;
}

export const recentKey = (r: Pick<RecentList, 'kind' | 'id'>) => `${r.kind}:${r.id}`;

/** The list a queue source stands for, or null for a loose song, a search, a radio or a group of files. */
export function recentOf(source: QueueSource | null | undefined, thumbnail: string | null): RecentList | null {
  if (!source?.id || !source.title) return null;
  const base = { title: source.title, thumbnail };
  // A song's radio (YouTube Music's RDAMVM mix) is replayed from its seed song: /radio/<videoId>.
  if (source.type === 'radio' && source.id.startsWith('RDAMVM')) return { kind: 'radio', id: source.id.slice(6), ...base };
  if (source.type === 'album') return { kind: 'album', id: source.id, ...base };
  if (source.type === 'playlist') {
    return source.id.startsWith('spotify:') ? { kind: 'spotify', id: source.id.slice(8), ...base } : { kind: 'playlist', id: source.id, ...base };
  }
  // A playlist kept on this device is played as a 'library' source; the device's own groups carry a `local:` id.
  if (source.type === 'library' && !source.id.startsWith('local')) return { kind: 'local', id: source.id, ...base };
  return null;
}

/** [list] first, a repeat dropped, twenty kept. */
export function withRecent(list: readonly RecentList[], next: RecentList): RecentList[] {
  return [next, ...list.filter((r) => recentKey(r) !== recentKey(next))].slice(0, MAX_RECENTS);
}

export const useRecents = create<{ lists: RecentList[]; add: (list: RecentList) => void }>()(
  persist((set) => ({ lists: [], add: (list) => set((s) => ({ lists: withRecent(s.lists, list) })) }), { name: 'auden-recents', partialize: (s) => ({ lists: s.lists }) }),
);

let started = false;
/** Notes each list as it starts playing, signed in or not, online or not. Once per app. */
export function startRecording() {
  if (started) return;
  started = true;
  let last = '';
  // A DJ session, once it starts: reopened from the DJ page, where the recent and saved sessions are kept.
  let lastDj = '';
  useDjSets.subscribe((state) => {
    const set = state.current;
    if (!set || set.id === lastDj) return;
    lastDj = set.id;
    useRecents.getState().add({ kind: 'dj', id: set.id, title: set.title ?? 'DJ', thumbnail: set.covers?.[0] ?? null });
  });
  usePlayer.subscribe((state) => {
    if (!state.nowPlaying) return;
    const entry = state.queue[state.index];
    const list = recentOf(entry?.source, entry?.track.thumbnail ?? null);
    if (!list) return;
    const key = recentKey(list);
    if (key === last) return;
    last = key;
    useRecents.getState().add(list);
  });
}
