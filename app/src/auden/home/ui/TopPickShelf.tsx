import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PrefetchLink } from '@/components/PrefetchLink';
import { MdPlayArrow } from '@/components/icons/mobile';
import { LogoMark } from '@/components/icons/LogoMark';
import { playList } from '@/components/music/play';
import { ShelfScroller, ShelfTitle } from '@/components/music/ShelfView';
import { shelfSection } from '@/components/shelf';
import { mixEyebrow } from '../mixCovers';
import { GeneratedKind, type TopPick } from '../topPicks';
import { MixCover } from './MixCover';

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

/** The line under a list's name on its page: the phone's own words for the kind, or the artists it is made of. */
export function topPickSubtitle(pick: TopPick): string {
  switch (pick.kind) {
    case GeneratedKind.IN_LOOP:
      return translateUi('top_picks.in_loop_sub');
    case GeneratedKind.NEW_FOR_YOU:
      return translateUi('top_picks.new_for_you_sub');
    case GeneratedKind.LIKES_MIX:
      return translateUi('top_picks.likes_mix_sub');
    case GeneratedKind.DEEP_CUTS:
      return translateUi('top_picks.deep_cuts_sub');
    case GeneratedKind.REDISCOVER:
      return translateUi('top_picks.rediscover_sub');
    case GeneratedKind.ONE_YEAR_AGO:
      return translateUi('top_picks.one_year_ago_sub', { year: pick.title });
    default:
      return pick.subtitle;
  }
}

/**
 * A list's card, as the phone's (TopPickCard): a 3:4 portrait with the moving cover filling it, the brand mark top
 * right, the small "Made for You" line in the cover's colour and the list's name on its foot, and a play button that
 * starts it without opening it.
 */
function TopPickCard({ pick }: { pick: TopPick }) {
  const name = topPickName(pick);
  const source = { title: name, type: 'playlist' as const, id: pick.kind };
  return (
    <div className="relative isolate aspect-[3/4] overflow-hidden rounded-[12px] bg-black artwork-stroke">
      <div data-cover="" className="absolute inset-0 rounded-inherit">
        <MixCover pick={pick} className="absolute inset-0 size-full" />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,transparent_45%,rgb(0_0_0/0.62)_100%)]" aria-hidden="true" />
      <PrefetchLink to={`/toppick/${pick.kind}`} className="absolute inset-0 z-1 outline-none" aria-label={name} />
      <LogoMark size={15} className="pointer-events-none absolute top-2.5 right-2.5 z-2 text-white" />
      <div className="pointer-events-none absolute right-14 bottom-3 left-3 z-2 flex min-w-0 flex-col">
        <span className="truncate text-[11px] leading-[14px]" style={{ color: mixEyebrow(pick.kind, pick.title) }}>{translateUi('top_picks.made_for_you')}</span>
        <span className="line-clamp-2 text-[14px] leading-[18px] font-semibold text-white">{name}</span>
      </div>
      <button
        type="button"
        className="absolute right-2.5 bottom-2.5 z-3 grid size-[34px] place-items-center rounded-full bg-white text-black"
        aria-label={`${translateUi('ui.play')} ${name}`}
        disabled={pick.songs.length === 0}
        onClick={() => playList(pick.songs, 0, { source })}
      >
        <MdPlayArrow size={21} />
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
      {/* The phone's card at the size of the shelves under it: at its own 280 the row took most of the window. */}
      <ShelfScroller kind="square" className="!auto-cols-[min(45%,200px)] !gap-x-3.5">
        {picks.map((pick) => (
          <li key={pick.kind}>
            <TopPickCard pick={pick} />
          </li>
        ))}
      </ShelfScroller>
    </section>
  );
}
