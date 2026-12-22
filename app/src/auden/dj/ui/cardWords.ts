import { t as translateUi } from '@/auden/backup/ui/i18n';
import type { DjMood } from '../model';
import type { DjSetCard } from '../shelves';

const moodName = (mood: DjMood | undefined) => translateUi(`dj_shelves.mood_${(mood ?? 'ACOUSTIC').toLowerCase()}`);
/** "the 90s", "the 2000s": a century's decades by their last two digits, the new ones whole. */
const decade = (n: number) => translateUi('dj_shelves.decade', { decade: n >= 2000 ? String(n) : String(n % 100) });

/** A set's title and the reason it is offered (DjScreen.kt cardWords). */
export function cardWords(card: DjSetCard): [title: string, reason: string] {
  const n = card.number ?? 0;
  const subject = card.subject ?? '';
  const w = (key: string, values?: Record<string, string | number>) => translateUi(`dj_shelves.${key}`, values);
  switch (card.kind) {
    case 'FOR_YOU': return [w('for_you'), w('for_you_reason')];
    case 'SURPRISE': return [w('surprise'), w('surprise_reason')];
    case 'MOOD': return [moodName(card.mood), w('songs', { count: card.songs })];
    case 'FAVORITES': return [w('favorites'), w('favorites_reason', { count: card.songs })];
    case 'TOP_ARTIST': return [subject, w('plays_month', { count: n })];
    case 'HABITUAL_GENRE': return [w('habitual', { subject }), w('habitual_reason')];
    case 'LOST_SONGS': return [w('lost_songs'), w('lost_songs_reason', { count: n })];
    case 'LOST_ARTIST': return [subject, w('lost_artist_reason', { count: n })];
    case 'LOST_ALBUM': return [subject, w('lost_album_reason', { count: n })];
    case 'DISCOVER_NEAR': return [w('discover_near'), w('discover_near_reason')];
    case 'DISCOVER_ARTIST': return [w('discover_artist', { subject }), w('discover_artist_reason')];
    case 'DISCOVER_FAR': return [w('discover_far'), w('discover_far_reason')];
    case 'MOMENT': return [moodName(card.mood), w(`moment_${n}`)];
    case 'TOP_ALBUM': return [subject, w('plays_month', { count: n })];
    case 'TOP_DECADE': return [decade(n), w('top_decade_reason')];
    case 'THEME_DECADE': return [decade(n), w('yours', { count: card.songs })];
    case 'THEME_ARTIST':
    case 'THEME_GENRE':
    case 'THEME_ALBUM': return [subject, w('yours', { count: card.songs })];
  }
}
