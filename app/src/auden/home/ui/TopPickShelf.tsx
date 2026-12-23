import { useEffect, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PrefetchLink } from '@/components/PrefetchLink';
import { PlayIcon } from '@/components/icons/Transport';
import { LogoMark } from '@/components/icons/LogoMark';
import { Artwork } from '@/components/music/Artwork';
import { playList } from '@/components/music/play';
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

/**
 * A list's card, as the phone's: a 3:4 portrait with the cover filling it, the brand mark top right, the small
 * "Made for You" line and the list's name on its foot, and a play button that starts it without opening it.
 */
function TopPickCard({ pick }: { pick: TopPick }) {
  const cover = useTopPickCover(pick);
  const name = topPickName(pick);
  const source = { title: name, type: 'playlist' as const, id: pick.kind };
  return (
    <div className="group/pick relative isolate aspect-[3/4] overflow-hidden squircle-[12px] bg-joe artwork-stroke">
      <Artwork src={cover} displayWidth={280} aspect={3 / 4} radius="0" className="absolute inset-0 h-full" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,transparent_45%,rgb(0_0_0/0.55)_100%)]" aria-hidden="true" />
      <PrefetchLink to={`/toppick/${pick.kind}`} className="absolute inset-0 z-1 outline-none" aria-label={name} />
      <LogoMark size={18} className="pointer-events-none absolute top-3 right-3 z-2 text-white" />
      <div className="pointer-events-none absolute right-16 bottom-4 left-4 z-2 flex min-w-0 flex-col text-white">
        <span className="truncate type-callout text-white/70">{translateUi('top_picks.made_for_you')}</span>
        <span className="line-clamp-2 type-title-3 group-hover/pick:underline group-has-[a:focus-visible]/pick:underline">{name}</span>
      </div>
      <button
        type="button"
        className="absolute right-3.5 bottom-3.5 z-3 grid size-10 place-items-center rounded-full bg-white text-black transition-transform duration-150 ease-panel hover:scale-105 focus-visible:scale-110 focus-visible:shadow-[0_0_0_3px_rgb(255_255_255/0.6)]"
        aria-label={`${translateUi('ui.play')} ${name}`}
        disabled={pick.songs.length === 0}
        onClick={() => playList(pick.songs, 0, { source })}
      >
        <PlayIcon size={20} />
      </button>
    </div>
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
