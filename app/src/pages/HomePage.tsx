import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Fragment, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { ShelfView, TrackShelf } from '@/components/music/ShelfView';
import { EmptyState, LoadError, LoadMoreError, NeedsExtension, stateStyles } from '@/components/music/States';
import { useNewPlaylistFlow } from '@/auden/playlists/ui/newPlaylistFlow';
import { useHome, useLibrary, useYouTubeReady } from '@/data/music/queries';
import type { Shelf, Track } from '@/data/music/types';
import { HomeSkeleton } from '@/skeletons/PageSkeletons';
import { ShelfSkeleton } from '@/skeletons/ShelfSkeleton';
import { compose, type HomeEntry } from '@/auden/home/composer';
import { isRecentShelf, RECENT_TITLE, withoutVideos } from '@/auden/home/filter';
import { LOCAL_SHELF_KINDS } from '@/auden/home/shelves';
import { useHomeSettings } from '@/auden/home/settings';
import { DjCard } from '@/auden/dj/ui/DjCard';
import { useLocalHome } from '@/auden/home/useLocalHome';
import { useTopPicks } from '@/auden/home/useTopPicks';
import { LocalShelfView } from '@/auden/home/ui/LocalShelfView';
import { MoodShelf } from '@/auden/home/ui/MoodShelf';
import { TopPickShelf } from '@/auden/home/ui/TopPickShelf';
import { GENERATED_KINDS, type TopPick } from '@/auden/home/topPicks';
import { useHasReplay } from '@/auden/replay/ui/useReplaySummary';
import { ReplayChip, ReplayYearBanner, replaySeasonOn, replaySeasonYear } from '@/auden/replay/ui/HomeReplay';
import { useOnline } from '@/lib/useOnline';

const RECENT_LIMIT = 20;
const RECENT_SOURCE = { title: RECENT_TITLE, type: 'home' as const };

/**
 * The account's listening history, newest first, one row per song
 * (YtMusicRepository.recentlyPlayed): the first 20, signed in only. The same
 * query as Library's Recently Played, so either page warms the other.
 */
function useRecentlyPlayed(): Track[] {
  const history = useLibrary('recent');
  const first = history.data?.pages[0]?.data.tracks ?? [];
  const seen = new Set<string>();
  return first.filter((t) => !seen.has(t.videoId) && seen.add(t.videoId)).slice(0, RECENT_LIMIT);
}

type Remote = { kind: 'recent'; tracks: Track[] } | { kind: 'feed'; shelf: Shelf };

/** The lists of the day in the order of Home's row: a new order each time Home is opened, as on the phone. */
function shuffledPicks(picks: readonly TopPick[]): TopPick[] {
  const rank = new Map(GENERATED_KINDS.map((kind) => [kind, Math.random()] as const));
  return [...picks].sort((a, b) => (rank.get(a.kind) ?? 0) - (rank.get(b.kind) ?? 0));
}

/**
 * Home: the listener's own shelves (history, library, playlists) mixed with YouTube Music's feed by the weight in
 * Settings. With no extension or no network it is the listener's own; it is never empty. Top Picks lead the page, then
 * Recently Played (the feed's first shelf, so a high weight can put the listener's own above it).
 */
export default function HomePage() {
  const { missing } = useYouTubeReady();
  const online = useOnline();
  const home = useHome();
  const recent = useRecentlyPlayed();
  const local = useLocalHome();
  const topPicks = useTopPicks();
  const picks = useMemo(() => shuffledPicks(topPicks.picks), [topPicks.picks]);
  const weight = useHomeSettings((s) => s.localWeight);
  const enabledMap = useHomeSettings((s) => s.enabled);
  const hideRecents = useHomeSettings((s) => s.hideRecents);
  const hideVideos = useHomeSettings((s) => s.hideVideos);
  const hideTopPicks = useHomeSettings((s) => s.hideTopPicks);
  const hideMoods = useHomeSettings((s) => s.hideMoods);
  const sentinel = useRef<HTMLDivElement>(null);
  const remoteActive = !missing && online;
  // Replay's year story is on offer in December: its banner leads the page, and the Replay chip sits in the header otherwise.
  const location = useLocation();
  const now = new Date();
  const hasReplay = useHasReplay();
  const replaySeason = hasReplay && replaySeasonOn(now, location.search);
  const replayChip = replaySeason || !hasReplay ? null : <ReplayChip />;

  // Loads the next shelves before the bottom comes into view; after a failed
  // page it waits for Try Again rather than retrying on every scroll.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !home.hasNextPage || home.isFetchNextPageError) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !home.isFetchingNextPage) void home.fetchNextPage();
      },
      { root: document.getElementById('scrollable-page'), rootMargin: '600px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [home.hasNextPage, home.isFetchingNextPage, home.isFetchNextPageError, home.fetchNextPage]);

  // Waiting for the feed's first page (and for the listener's own) before composing, so nothing jumps when it lands.
  if (local.loading || (remoteActive && home.isPending)) return <HomeSkeleton />;

  // YouTube's feed can carry its own, older Recently Played; the history wins, as on the phone.
  // Hide Recents takes the feed's own copy off too (otherwise it would come back when ours goes); Hide videos drops the feed's.
  const allFeed = home.data?.pages.flatMap((page) => page.data) ?? [];
  const feed = hideVideos ? withoutVideos(allFeed) : allFeed;
  const showRecent = !hideRecents && recent.length > 0;
  const remote: Remote[] = remoteActive
    ? [
        ...(showRecent ? [{ kind: 'recent', tracks: recent } as Remote] : []),
        ...feed.filter((shelf) => !((showRecent || hideRecents) && isRecentShelf(shelf))).map((shelf): Remote => ({ kind: 'feed', shelf })),
      ]
    : [];
  const enabled = new Set(LOCAL_SHELF_KINDS.filter((k) => enabledMap[k]));
  let entries: HomeEntry<Remote>[] = compose(remote, local.shelves, { enabled, localWeight: weight }, remoteActive, (r) =>
    r.kind === 'recent' ? r.tracks.length > 0 : r.shelf.items.length > 0,
  );
  // While more feed pages are still to come, the listener's own shelves that did not fit between the pages wait,
  // instead of jumping down the page each time one loads.
  const morePages = remoteActive && home.hasNextPage && !home.isFetchNextPageError;
  // (Nothing is held back when no feed entry exists yet: there would be nothing to wait for, and no sentinel to load more.)
  if (morePages && entries.some((e) => e.side === 'remote')) {
    let last = entries.length;
    while (last > 0 && entries[last - 1]!.side === 'local') last--;
    entries = entries.slice(0, last);
  }

  const title = translateUi('home_page.home');
  const isEmptyHome = online && !missing && !home.isError;
  if (entries.length === 0 && picks.length === 0) {
    return (
      <>
        <PageHeader title={title} trailing={replayChip} />
        {!online ? (
          <EmptyState title={translateUi('offline.title')} detail={translateUi('offline.no_network')} />
        ) : missing ? (
          <NeedsExtension />
        ) : home.isError ? (
          <LoadError error={home.error} onRetry={() => void home.refetch()} />
        ) : (
          <EmptyState title={translateUi('home_page.nothing_here_yet')} detail={translateUi('home_page.add_a_folder_of_music')} />
        )}
        {!missing && (
          <div className="-mt-12 mb-12 flex flex-col items-center gap-3">
            {/* The phone's empty Home offers the same: bring the music over (HomeEmptyCard). */}
            {isEmptyHome && (
              <button type="button" className={stateStyles.button} onClick={() => useNewPlaylistFlow.getState().open('import')}>
                {translateUi('home_page.transfer_your_music')}
              </button>
            )}
            <PrefetchLink to="/library/folders" className="type-callout-emphasized text-key hover:underline">{translateUi('home_page.add_your_music')}</PrefetchLink>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader title={title} trailing={replayChip} />
      {replaySeason && <ReplayYearBanner year={replaySeasonYear(now)} />}
      {!hideTopPicks && picks.length > 0 && <TopPickShelf picks={picks} />}
      <DjCard />
      {entries.length === 0 && remoteActive && !hideMoods && <MoodShelf />}
      {entries.map((entry, i) => (
        <Fragment key={entry.side === 'local' ? `local-${entry.shelf.kind}` : entry.shelf.kind === 'recent' ? 'recent' : `${entry.shelf.shelf.title}-${i}`}>
          {i === 1 && remoteActive && !hideMoods && <MoodShelf />}
          {entry.side === 'local' ? (
            <LocalShelfView shelf={entry.shelf} tracks={local.tracks} />
          ) : entry.shelf.kind === 'recent' ? (
            <TrackShelf title={RECENT_TITLE} to="/library/recent" tracks={entry.shelf.tracks} source={RECENT_SOURCE} />
          ) : (
            <ShelfView shelf={entry.shelf.shelf} />
          )}
        </Fragment>
      ))}
      <div ref={sentinel} />
      {home.isFetchingNextPage && <ShelfSkeleton kind="square" />}
      {home.isFetchNextPageError && <LoadMoreError onRetry={() => void home.fetchNextPage()} />}
      {home.isError && !home.data && remoteActive && <LoadError error={home.error} onRetry={() => void home.refetch()} />}
      {missing && (
        <p className="mx-(--body-gutter) my-8 type-callout text-secondary">
          {translateUi('home_page.youtube_music_feed_needs_extension')}{' '}
          <PrefetchLink to="/extension" className="text-key hover:underline">{translateUi('home_page.get_the_extension')}</PrefetchLink>
        </p>
      )}
    </>
  );
}
