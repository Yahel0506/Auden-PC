import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** LocalMusicSort (AppSettings.kt): Title either way, Date added and Date modified newest or oldest first. */
export type LocalSort = 'title-asc' | 'title-desc' | 'added' | 'added-oldest' | 'modified' | 'modified-oldest';

export const LOCAL_SORTS: readonly LocalSort[] = ['title-asc', 'title-desc', 'added', 'added-oldest', 'modified', 'modified-oldest'];

export interface Sortable {
  title: string;
  addedAt?: number | null;
  modifiedAt?: number | null;
}

const byTitle = (a: Sortable, b: Sortable) => {
  const x = a.title.toLowerCase();
  const y = b.title.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
};

/** A song with no date goes last, whichever way the dates run; ties fall back to title (LocalGroups.kt sortedForLibrary). */
const byDate = (read: (s: Sortable) => number | null | undefined, newestFirst: boolean) => (a: Sortable, b: Sortable) => {
  const x = read(a);
  const y = read(b);
  if (x == null || y == null) return x == null && y == null ? byTitle(a, b) : x == null ? 1 : -1;
  return x === y ? byTitle(a, b) : newestFirst ? y - x : x - y;
};

export function sortedForLibrary<T extends Sortable>(songs: readonly T[], order: LocalSort): T[] {
  const added = (s: Sortable) => s.addedAt;
  const modified = (s: Sortable) => s.modifiedAt;
  const compare = {
    'title-asc': byTitle,
    'title-desc': (a: Sortable, b: Sortable) => byTitle(b, a),
    added: byDate(added, true),
    'added-oldest': byDate(added, false),
    modified: byDate(modified, true),
    'modified-oldest': byDate(modified, false),
  }[order];
  return [...songs].sort(compare);
}

type SortState = { sort: LocalSort; setSort: (sort: LocalSort) => void };

/** Remembered between visits. */
function createSortStore(name: string) {
  return create<SortState>()(
    persist(
      (set) => ({ sort: 'title-asc', setSort: (sort) => set({ sort }) }),
      {
        name,
        partialize: (s) => ({ sort: s.sort }),
        merge: (saved, current) => {
          const sort = (saved as { sort?: LocalSort } | undefined)?.sort;
          return { ...current, sort: sort && LOCAL_SORTS.includes(sort) ? sort : current.sort };
        },
      },
    ),
  );
}

/** AppSettings.localMusicSort: the order of the device's folders and groups. */
export const useLocalSort = createSortStore('auden-local-sort');
/** AppSettings.downloadedMusicSort: the order of the Downloads list. */
export const useDownloadedSort = createSortStore('auden-downloaded-sort');
