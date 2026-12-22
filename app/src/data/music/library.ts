import { t as translateUi } from '@/auden/backup/ui/i18n';
/**
 * The library sections, signed in (prompt §5.3), in Apple's sidebar order
 * (report §1: Recently Added · Artists · Albums · Songs · Made for You). Each
 * is a YouTube Music library page; YouTube has no "recently added" view of its
 * own, so that slot is the listening history, which is what the clock means
 * there anyway.
 */
export const LIBRARY_SECTIONS = {
  recent: { title: translateUi('pc.recently_played'), browseId: 'FEmusic_history' },
  artists: { title: translateUi('pc.artists'), browseId: 'FEmusic_library_corpus_track_artists' },
  albums: { title: translateUi('pc.albums'), browseId: 'FEmusic_liked_albums' },
  songs: { title: translateUi('pc.songs'), browseId: 'FEmusic_liked_videos' },
  'made-for-you': { title: translateUi('pc.made_for_you'), browseId: 'FEmusic_mixed_for_you' },
  playlists: { title: translateUi('pc.all_playlists'), browseId: 'FEmusic_liked_playlists' },
} as const;

export type LibrarySection = keyof typeof LIBRARY_SECTIONS;

export function isLibrarySection(value: string): value is LibrarySection {
  return Object.hasOwn(LIBRARY_SECTIONS, value);
}

/** YouTube's "Liked Music" auto-playlist. */
export const LIKED_MUSIC_PLAYLIST = 'LM';
