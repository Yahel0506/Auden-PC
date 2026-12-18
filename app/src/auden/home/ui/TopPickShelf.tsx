import { useEffect, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PrefetchLink } from '@/components/PrefetchLink';
import { Artwork } from '@/components/music/Artwork';
import { ShelfScroller, ShelfTitle } from '@/components/music/ShelfView';
import { shelfSection } from '@/components/shelf';
import { topPickCoverUrl } from '../topPickCover';
import { GeneratedKind, type TopPick } from '../topPicks';

/** A list's name on its card: the kind's own words, with the song, artist or genre it is about. */
export function topPickName(pick: TopPick): string {
  switch (pick.kind) {
    case GeneratedKind.IN_LOOP:
      return translateUi('top_picks.in_loop');
    case GeneratedKind.NEW_FOR_YOU:
      return translateUi('top_picks.new_for_you');
    case GeneratedKind.LIKES_MIX:
      return translateUi('top_picks.likes_mix');
    case GeneratedKind.BECAUSE_YOU_LIKE:
      return translateUi('top_picks.because_you_like', { title: pick.title });
    case GeneratedKind.GENRE_MIX:
      return translateUi('top_picks.genre_mix', { title: pick.title });
    case GeneratedKind.DEEP_CUTS:
      return translateUi('top_picks.deep_cuts', { artist: pick.title });
    case GeneratedKind.REDISCOVER:
      return translateUi('top_picks.rediscover');
    case GeneratedKind.ONE_YEAR_AGO:
      return translateUi('top_picks.one_year_ago');
  }
}

/** The line under a list's name: the artists it is made of, the year it is from, or how many songs it has. */
export function topPickSubtitle(pick: TopPick): string {
  if (pick.kind === GeneratedKind.ONE_YEAR_AGO) return pick.title;
  if (pick.kind === GeneratedKind.BECAUSE_YOU_LIKE || pick.kind === GeneratedKind.GENRE_MIX) return pick.subtitle;
  return translateUi('home_shelf_song_count', { count: pick.songs.length });
}

/** A list's cover address for its day, drawn once; null until it is drawn (or where it cannot be). */
export function useTopPickCover(pick: Pick<TopPick, 'kind' | 'day'> | null): string | null {
  const kind = pick?.kind;
  const day = pick?.day;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (kind === undefined || day === undefined) return;
    let alive = true;
    void topPickCoverUrl(kind, day).then((next) => {
      if (alive) setUrl(next);
    });
    return () => {
      alive = false;
    };
  }, [kind, day]);
  return kind === undefined ? null : url;
}

function TopPickCard({ pick }: { pick: TopPick }) {
  const cover = useTopPickCover(pick);
  return (
    <PrefetchLink to={`/toppick/${pick.kind}`} className="group/square flex min-w-0 flex-col gap-2.5">
      <Artwork src={cover} displayWidth={200} radius="var(--radius-artwork)" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate type-body group-hover/square:underline">{topPickName(pick)}</span>
        <span className="truncate type-callout text-secondary">{topPickSubtitle(pick)}</span>
      </span>
    </PrefetchLink>
  );
}

/** Home's Top Picks row: the day's lists as cover cards, each opening its page. */
export function TopPickShelf({ picks }: { picks: TopPick[] }) {
  const title = translateUi('top_picks.section');
  return (
    <section className={shelfSection} aria-label={title}>
      <ShelfTitle title={title} />
      <ShelfScroller kind="square">
        {picks.map((pick) => (
          <li key={pick.kind}>
            <TopPickCard pick={pick} />
          </li>
        ))}
      </ShelfScroller>
    </section>
  );
}
