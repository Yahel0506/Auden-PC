import { create } from 'zustand';
import type { QueueSource } from '@/playback/queue/timeline';
import { usePlayer } from '@/state/player';
import { playlists } from '../db/dao';
import { subscribeToStores } from '../db/notify';
import { findList, type KnownList } from './listName';

/** The library's lists, kept in memory to be asked at any moment. Null until they are read. */
export const useKnownLists = create<{ lists: KnownList[] | null }>()(() => ({ lists: null }));
export const knownLists = (): KnownList[] => useKnownLists.getState().lists ?? [];

let started = false;
/** Reads the lists and follows their changes. Once per app. */
export function startKnownLists(): void {
  if (started) return;
  started = true;
  let turn = 0;
  const read = async () => {
    const mine = ++turn;
    const rows = await playlists.all().catch(() => null);
    if (rows && mine === turn) useKnownLists.setState({ lists: rows.map(({ id, title, sourceId }) => ({ id, title, sourceId })) });
  };
  subscribeToStores((stores) => void (stores.includes('playlist') && read()));
  void read();
}

const sourceNow = (s: ReturnType<typeof usePlayer.getState>): QueueSource | null => (s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null);

/** The id of the library's list that is playing, here or on the device this one controls; null when it is none. */
export function usePlayingListId(): string | null {
  const lists = useKnownLists((s) => s.lists);
  return usePlayer((s) => {
    const source = sourceNow(s);
    if (!lists || !source?.id || !['library', 'playlist', 'album'].includes(source.type)) return null;
    return findList(lists, source)?.id ?? null;
  });
}
