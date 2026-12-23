import type { MusicItem, Shelf, Track } from '@/data/music/types';
import { MOOD_CATEGORY_BROWSE_ID, type Mood } from './moods';

const MOOD_PLAYLISTS = 3;
const MOOD_QUEUE = 60;

/** The listener's scene, from the region of the system language (TopPicks.regionHints on the phone). */
export function regionHints(language: string = typeof navigator === 'undefined' ? '' : navigator.language): string[] {
  switch (language.split('-')[1]?.toUpperCase()) {
    case 'IN': return ['bollywood', 'indian', 'hindi', 'punjabi', 'desi'];
    case 'PK': return ['pakistani', 'urdu', 'punjabi'];
    case 'KR': return ['k-pop', 'korean'];
    case 'JP': return ['j-pop', 'japanese'];
    case 'BR': return ['brazil', 'sertanejo', 'funk'];
    case 'MX': case 'ES': case 'AR': case 'CO': case 'CL': case 'PE': return ['latin', 'latino', 'reggaeton'];
    default: return [];
  }
}

/**
 * The shelf of playlists that best suits [mood] and [hints] (a shelf naming the listener's own scene wins; ties are
 * drawn at random), and the playlists of it to mix. Null when the category has no playlists.
 */
export function chooseMoodPlaylists(
  shelves: readonly Shelf[],
  mood: Pick<Mood, 'words'>,
  hints: readonly string[],
  random: () => number = Math.random,
): MusicItem[] | null {
  const playlists = (shelf: Shelf) => shelf.items.filter((i) => i.kind === 'playlist');
  const candidates = shelves.filter((s) => playlists(s).length > 0);
  if (!candidates.length) return null;
  const score = (shelf: Shelf) => {
    const title = shelf.title.toLowerCase();
    return 2 * mood.words.filter((w) => title.includes(w)).length + hints.filter((h) => h.trim() && title.includes(h)).length;
  };
  const best = Math.max(...candidates.map(score));
  const tied = candidates.filter((s) => score(s) === best);
  const shelf = tied[Math.floor(random() * tied.length)]!;
  return [...playlists(shelf).slice(0, 6)].sort(() => random() - 0.5).slice(0, MOOD_PLAYLISTS);
}

/** A mood's queue: its own playlists played as they are and shuffled together, as the phone's mood station. */
export async function moodQueue(mood: Mood, hints: readonly string[] = regionHints()): Promise<Track[]> {
  const api = await import('@/data/music/api');
  const page = await api.fetchBrowse({ browseId: MOOD_CATEGORY_BROWSE_ID, params: mood.params });
  const chosen = chooseMoodPlaylists(page.shelves, mood, hints);
  if (!chosen) throw new Error(`no playlists for ${mood.id}`);
  const lists = await Promise.all(chosen.map(async (item) => (await api.fetchPlaylist(item.id)).page.tracks));
  const seen = new Set<string>();
  const songs = lists.flat().filter((t) => !seen.has(t.videoId) && seen.add(t.videoId));
  if (!songs.length) throw new Error(`${mood.id} playlists were empty`);
  return songs.sort(() => Math.random() - 0.5).slice(0, MOOD_QUEUE);
}
