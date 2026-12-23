import { PrefetchLink } from '@/components/PrefetchLink';
import { Artwork } from '@/components/music/Artwork';
import { seeAllGrid } from '@/pages/pageStyles';
import type { Tile } from '../merge';

/** The Artists / Albums / Playlists grid of covers, the same look as the app's See All grids. */
export function CoverGrid({ tiles, label }: { tiles: Tile[]; label: string }) {
  return (
    <ul className={`${seeAllGrid} mt-6!`} aria-label={label}>
      {tiles.map((t) => {
        const body = (
          <>
            <Artwork src={t.thumbnail} displayWidth={280} radius={t.round ? '50%' : 'var(--radius-artwork-medium)'} />
            <span className={`mt-2 block min-w-0 ${t.round ? 'text-center' : ''}`}>
              <span className="block truncate type-body group-hover/tile:underline">{t.title}</span>
              {t.subtitle && <span className="block truncate type-callout text-secondary">{t.subtitle}</span>}
            </span>
          </>
        );
        return (
          <li key={t.key} className="min-w-0">
            {t.to ? (
              <PrefetchLink to={t.to} className="group/tile block squircle-[8px] outline-none focus-visible:bg-quinary focus-visible:[&_span>span:first-child]:underline">{body}</PrefetchLink>
            ) : (
              <button type="button" onClick={t.onOpen} className="group/tile block w-full squircle-[8px] text-start focus-visible:bg-quinary focus-visible:[&_span>span:first-child]:underline">{body}</button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
