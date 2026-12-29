import { t as translateUi } from '@/auden/backup/ui/i18n';

/**
 * The lyric providers, in default priority: LyricsSource.kt's declaration
 * order, minus its hidden entries (SimpMusic and Megalobiz). The user can
 * reorder and switch them off, as on the desktop (useLyricsSettings).
 */
export const LYRICS_SOURCES = [
  { id: 'lrc-red', label: 'lrc.red', detailKey: 'lyrics_source_lrc_red', wordSynced: true },
  { id: 'bini', label: 'BiniLyrics', detailKey: 'lyrics_source_bini', wordSynced: true },
  { id: 'better-lyrics', label: 'BetterLyrics', detailKey: 'lyrics_source_better_lyrics', wordSynced: true },
  { id: 'better-lyrics-portato', label: 'BetterLyrics Portato', detailKey: 'lyrics_source_better_lyrics_portato', wordSynced: true },
  { id: 'lyrics-plus', label: 'LyricsPlus', detailKey: 'lyrics_source_lyrics_plus', wordSynced: true },
  { id: 'unison', label: 'Unison', detailKey: 'lyrics_source_unison', wordSynced: true },
  { id: 'youtube-captions', label: translateUi('ui.youtube_captions'), labelKey: 'lyrics_source.youtube_captions_label', detailKey: 'lyrics_source_youtube_captions', wordSynced: false },
  { id: 'youtube-music', label: 'YouTube Music', detailKey: 'lyrics_source_youtube_music', wordSynced: false },
  { id: 'kugou', label: 'KuGou', detailKey: 'lyrics_source_kugou', wordSynced: false },
  { id: 'lrclib', label: 'LRCLIB', detailKey: 'lyrics_source_lrclib', wordSynced: false },
  { id: 'genius', label: 'Genius', detailKey: 'lyrics_source_genius', wordSynced: false },
] as const;

/**
 * The listener's own words for a song, which no lookup asks for: the file beside the song in their folder of music, and
 * the one they chose for it, kept with the song (auden/lyrics/own.ts).
 */
export const OWN_SOURCES = [
  { id: 'folder', label: 'File beside the song', labelKey: 'lyrics_source.folder_label', wordSynced: true },
  { id: 'own', label: 'Your own lyrics', labelKey: 'lyrics_source.own_label', wordSynced: true },
] as const;

/** Who is asked over the network. */
export type LyricsProviderId = (typeof LYRICS_SOURCES)[number]['id'];
/** Whose words a song shows. */
export type LyricsSourceId = LyricsProviderId | (typeof OWN_SOURCES)[number]['id'];

export const isOwnSource = (id: string | null | undefined): id is (typeof OWN_SOURCES)[number]['id'] => OWN_SOURCES.some((s) => s.id === id);

export type LyricsSource = (typeof LYRICS_SOURCES)[number] | (typeof OWN_SOURCES)[number];

export const sourceById = (id: string): LyricsSource | undefined => [...LYRICS_SOURCES, ...OWN_SOURCES].find((s) => s.id === id);

/** The provider's name for the panel, translated where the name is a word (YouTube captions), or nothing when there is no provider. */
export const sourceLabel = (source: LyricsSource | undefined): string =>
  !source ? '' : 'labelKey' in source ? translateUi(source.labelKey) : source.label;

/** What the provider is, in the app's language. */
export const sourceDetail = (source: LyricsSource | undefined): string => (!source || !('detailKey' in source) ? '' : translateUi(source.detailKey));

/**
 * A saved order brought up to date with this build (LyricsSource.ordered):
 * unknown ids dropped, and a source added since slotted in right after the
 * one it's declared behind, so it lands where a fresh install puts it.
 */
export function orderedSources(saved: readonly string[]): LyricsProviderId[] {
  const offered = LYRICS_SOURCES.map((s) => s.id);
  const result = [...new Set(saved)].filter((id): id is LyricsProviderId => (offered as readonly string[]).includes(id));
  offered.forEach((id, index) => {
    if (result.includes(id)) return;
    const before = offered.slice(0, index).reverse().find((b) => result.includes(b));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, id);
  });
  return result;
}

// ---- LyricsQuery.kt -------------------------------------------------------------------

const CREDITS = [
  /\s*[([]\s*(feat|ft|featuring|with)\b[^)\]]*[)\]]/gi,
  /\s+(feat|ft|featuring)\.?\s+.*$/gi,
  /\s*[([]\s*(official\s*)?(music\s*)?(video|audio|visuali[sz]er|lyrics?\s*video|lyrics?|m\/?v|hd|hq|4k|full\s*song)\s*[)\]]/gi,
  /\s*[([]\s*official\s*[)\]]/gi,
];

/** A YouTube title as a lyrics database indexed it: credits and packaging off, version words kept. */
export function forLyricsSearch(title: string): string {
  let name = title;
  for (const pattern of CREDITS) name = name.replace(pattern, ' ');
  const cleaned = name.replace(/\s+/g, ' ').trim().replace(/[,\-–—]+$/, '').trim();
  return cleaned || title.trim();
}

/** " - Topic" off an auto-generated channel name. */
export function artistForLyricsSearch(artist: string): string {
  return artist.replace(/ - Topic$/, '').trim() || artist.trim();
}
