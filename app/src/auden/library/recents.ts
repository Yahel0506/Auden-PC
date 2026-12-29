import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { QueueEntry, QueueSource } from '@/playback/queue/timeline';
import { usePlayer } from '@/state/player';
import { GENERATED_KINDS } from '@/auden/home/topPicks';
import { LOCAL_PREFIX, PHONE_PREFIX } from '../backup/ids';
import { findList, type KnownList } from './listName';
import { startKnownLists, useKnownLists } from './lists';

/**
 * The bar's Recents: the albums, artists and playlists played lately, newest first. Only what was played from its own
 * page (or its own Play button) and has a page to go back to: never a song, a radio or a DJ session, and never the album
 * or the artist of a song that was played from somewhere else.
 */
export const MAX_RECENTS = 20;
export const RECENTS_SHOWN = 6;

const KINDS = ['album', 'artist', 'playlist', 'spotify', 'local', 'pick', 'device-album', 'device-artist'] as const;

export interface RecentList {
  /** `local` is a playlist (or saved album) kept here; `pick` a list made for the listener; `device-…` a group of the files' own. */
  kind: (typeof KINDS)[number];
  /** The list's own id (a Spotify list without its `spotify:` prefix; a device group's key). */
  id: string;
  title: string;
  thumbnail: string | null;
}

export const recentKey = (r: Pick<RecentList, 'kind' | 'id'>) => `${r.kind}:${r.id}`;

const isPick = (id: string) => (GENERATED_KINDS as readonly string[]).includes(id);

/** The page a recent opens, the same address its own page has, so the bar's selection comes down to it. */
export function recentHref({ kind, id }: Pick<RecentList, 'kind' | 'id'>): string {
  const path = encodeURIComponent(id);
  switch (kind) {
    case 'album': return `/album/${path}`;
    case 'artist': return `/artist/${path}`;
    case 'spotify': return `/spotify/playlist/${path}`;
    case 'local': return `/local/playlist/${path}`;
    case 'pick': return `/toppick/${path}`;
    case 'device-album': return `/library/albums?${new URLSearchParams({ group: id })}`;
    case 'device-artist': return `/library/artists?${new URLSearchParams({ group: id })}`;
    default: return `/playlist/${path}`;
  }
}

/** The album, artist or playlist a queue source stands for, or null for anything else. */
export function recentOf(source: QueueSource | null | undefined, cover: string | null): RecentList | null {
  if (!source?.id || !source.title) return null;
  const { id, title, type } = source;
  // A blob address dies with the window: better no picture than a broken one.
  const thumbnail = cover?.startsWith('blob:') ? null : cover;
  if (type === 'album') return { kind: 'album', id, title, thumbnail };
  // The source's title is "<artist>: Top Songs"; without the plain name there is nothing right to call it.
  if (type === 'artist') return source.name ? { kind: 'artist', id, title: source.name, thumbnail: source.image ?? null } : null;
  if (type === 'playlist') {
    if (id.startsWith('spotify:')) return { kind: 'spotify', id: id.slice(8), title, thumbnail };
    return { kind: isPick(id) ? 'pick' : 'playlist', id, title, thumbnail };
  }
  if (type === 'library') {
    // The device's own groups: `local:<tab>:<key>`. Genres and folders are not lists of this kind.
    const group = /^local:(albums|artists|genres|folders):(.+)$/s.exec(id);
    if (group) return group[1] === 'albums' ? { kind: 'device-album', id: group[2]!, title, thumbnail } : group[1] === 'artists' ? { kind: 'device-artist', id: group[2]!, title, thumbnail } : null;
    // The Recently Played page is a history of songs, not a playlist.
    return id === 'recent' ? null : { kind: 'local', id, title, thumbnail };
  }
  return null;
}

/** What the playing entry adds: a song queued on its own, or one Autoplay chose, was not played from its list. */
export const recentOfEntry = (entry: QueueEntry | undefined): RecentList | null =>
  entry?.tier === 'context' ? recentOf(entry.source, entry.track.thumbnail) : null;

/** [list] first, a repeat dropped, twenty kept. */
export function withRecent(list: readonly RecentList[], next: RecentList): RecentList[] {
  return [next, ...list.filter((r) => recentKey(r) !== recentKey(next))].slice(0, MAX_RECENTS);
}

/** An older version also kept radios, DJ sessions and the songs' history: they go. */
export function cleanRecents(lists: unknown): RecentList[] {
  if (!Array.isArray(lists)) return [];
  return (lists as RecentList[])
    .filter((r) => r && (KINDS as readonly string[]).includes(r.kind) && !(r.kind === 'local' && (r.id === 'recent' || /^local:(albums|artists|genres|folders):/.test(r.id))))
    .map((r) => (r.kind === 'playlist' && isPick(r.id) ? { ...r, kind: 'pick' } : r));
}

export const useRecents = create<{ lists: RecentList[]; add: (list: RecentList) => void }>()(
  persist((set) => ({ lists: [], add: (list) => set((s) => ({ lists: withRecent(s.lists, list) })) }), {
    name: 'auden-recents',
    version: 1,
    migrate: (old) => ({ lists: cleanRecents((old as { lists?: unknown } | null)?.lists) }) as never,
    partialize: (s) => ({ lists: s.lists }),
  }),
);

/**
 * Desktop 0.2.0 took the phone's name for a list of the library for another list, and left it here as one: each becomes
 * the list it was, or goes when that one isn't in the library. Only these entries are touched, never a list.
 */
export function withoutPhoneCopies(recents: readonly RecentList[], lists: readonly KnownList[]): RecentList[] {
  const isPhonePage = (r: RecentList) => r.kind === 'local' && (r.id.startsWith(LOCAL_PREFIX + PHONE_PREFIX) || r.id.startsWith('local:offline:'));
  if (!recents.some(isPhonePage)) return recents as RecentList[];
  const seen = new Set<string>();
  return recents.flatMap((r) => {
    const mine = isPhonePage(r) ? findList(lists, r) : null;
    if (isPhonePage(r) && !mine) return [];
    const kept = mine ? { ...r, id: mine.id, title: mine.title } : r;
    const key = recentKey(kept);
    if (seen.has(key)) return [];
    seen.add(key);
    return [kept];
  });
}

let started = false;
/** Notes each list as it starts playing, signed in or not, online or not. Once per app. */
export function startRecording() {
  if (started) return;
  started = true;
  startKnownLists();
  const tidy = (lists: KnownList[] | null) => {
    if (!lists) return;
    const { lists: recents } = useRecents.getState();
    const next = withoutPhoneCopies(recents, lists);
    if (next !== recents) useRecents.setState({ lists: next });
  };
  tidy(useKnownLists.getState().lists);
  useKnownLists.subscribe((s) => tidy(s.lists));
  let last = '';
  usePlayer.subscribe((state) => {
    if (!state.nowPlaying) return;
    const list = recentOfEntry(state.queue[state.index]);
    if (!list) return;
    const key = recentKey(list);
    if (key === last) return;
    last = key;
    useRecents.getState().add(list);
  });
}
