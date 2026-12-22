import { create } from 'zustand';
import type { Track } from '@/data/music/types';
import { loadDjPool } from '../dj/loadPool';
import { leadOf } from '../dj/model';
import { discoverFrom, familiesOf, interleave, knownIds, moodIds, tasteOf, type MoodId } from './mood';

/** How often the chips are made again. */
const FRESH_MS = 10 * 60_000;

interface MoodState {
  chips: MoodId[];
  selected: MoodId | null;
  loading: boolean;
  builtAt: number;
  refresh: () => Promise<void>;
  setSelected: (id: MoodId | null) => void;
  setLoading: (loading: boolean) => void;
}

/** Deezer gives no CORS, so only a song's own tag says its genre here. */
const noArtistGenres = () => [] as string[];

export const useMoods = create<MoodState>()((set, get) => ({
  chips: [],
  selected: null,
  loading: false,
  builtAt: 0,
  refresh: async () => {
    if (get().builtAt && Date.now() - get().builtAt < FRESH_MS) return;
    set({ builtAt: Date.now() });
    try {
      const pool = await loadDjPool();
      const chips = moodIds(pool.tracks, tasteOf(pool.tracks, noArtistGenres));
      set((s) => ({ chips, selected: s.selected && chips.includes(s.selected) ? s.selected : null }));
    } catch {
      set({ builtAt: 0 });
    }
  },
  setSelected: (selected) => set({ selected }),
  setLoading: (loading) => set({ loading }),
}));

const names = (t: Track) => t.artists.map((a) => a.name).join(', ');
const pick = <T>(list: readonly T[], n: number): T[] => [...list].sort(() => Math.random() - 0.5).slice(0, n);

/** The songs [chip] would queue after [seed], none of them in [exclude]: three times [limit], for the station filter. */
export async function songsFor(chip: MoodId, seed: Track, exclude: ReadonlySet<string>, limit: number): Promise<Track[]> {
  const pool = await loadDjPool();
  const { fetchRadio, searchSongs } = await import('@/data/music/api');
  const radioOf = async (id: string) => (await fetchRadio(id).catch(() => null))?.candidates.filter((c) => !c.isVideo).map((c) => c.track) ?? [];
  const own = (ids: readonly string[]) => ids.flatMap((id) => pool.playable.get(id) ?? []);
  const artists = tasteOf(pool.tracks, noArtistGenres).artists;
  const top = [...pool.tracks].filter((t) => t.plays > 0 && !t.localUri).sort((a, b) => b.plays - a.plays).slice(0, 12);

  let songs: Track[];
  if (chip === 'known') songs = own(knownIds(pool.tracks, leadOf(names(seed)), Date.now()));
  else if (chip === 'popular') {
    const lists = await Promise.all(artists.slice(0, 10).map((a) => searchSongs(a).catch(() => [])));
    songs = interleave(lists, names, 2);
  } else if (chip === 'discover' || chip === 'obscure') {
    const radios = await Promise.all([seed.videoId, ...pick(top, 4).map((t) => t.id)].map(radioOf));
    songs = discoverFrom(radios, pool.tracks, exclude, names, chip === 'obscure');
  } else {
    const genre = chip.slice('genre:'.length);
    const mine = pool.tracks.filter((t) => familiesOf(t, noArtistGenres).includes(genre));
    const radios = await Promise.all(pick(mine.filter((t) => !t.localUri), 4).map((t) => radioOf(t.id)));
    songs = interleave([own(pick(mine, limit).map((t) => t.id)), ...radios], names, 3);
  }
  return songs.filter((t) => !exclude.has(t.videoId)).slice(0, limit * 3);
}

