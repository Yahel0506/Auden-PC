import { t } from '@/auden/backup/ui/i18n';

const KINDS: Record<string, string> = {
  album: 'detail_meta.kind_album',
  single: 'detail_meta.kind_single',
  ep: 'detail_meta.kind_ep',
  playlist: 'detail_meta.kind_playlist',
};

/** YouTube words a header's counts in English ("23 songs", "1 hour, 32 minutes"): said again in the UI language. Unknown text stays as it came. */
export function localizeDetailMeta(text: string): string {
  return text
    .split(' • ')
    .map((part) => {
      const trimmed = part.trim();
      const kind = KINDS[trimmed.toLowerCase()];
      if (kind) return t(kind);
      const songs = /^([\d,.]+)\s+(?:songs?|tracks?)$/i.exec(trimmed);
      if (songs) return t('detail_meta.songs', { count: Number(songs[1]!.replace(/[,.]/g, '')) });
      const time = /^(?:(\d+)\s+hours?)?(?:,?\s*(\d+)\s+minutes?)?$/i.exec(trimmed);
      if (time && trimmed && (time[1] || time[2])) {
        return [
          time[1] ? t('detail_meta.hours', { count: Number(time[1]) }) : '',
          time[2] ? t('detail_meta.minutes', { count: Number(time[2]) }) : '',
        ]
          .filter(Boolean)
          .join(', ');
      }
      return part;
    })
    .join(' • ');
}
