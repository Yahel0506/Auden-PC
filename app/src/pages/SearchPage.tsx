import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { searchAddons } from '@/addons/resolve';
import { addonName, ensureAddonsLoaded, useAddons } from '@/addons/store';
import { TrackList } from '@/components/music/TrackList';
import { config } from '@/config';
import type { Track } from '@/data/music/types';
import { PrefetchLink } from '@/components/PrefetchLink';
import { SegmentedPills } from '@/components/SegmentedPills';
import { Artwork } from '@/components/music/Artwork';
import { CategoryTiles } from '@/components/music/CategoryTiles';
import { hrefFor } from '@/components/music/links';
import { playTrack, toTrack } from '@/components/music/play';
import { kindLabel, SearchField } from '@/components/music/SearchField';
import { Shelves } from '@/components/music/ShelfView';
import { TrackMenu } from '@/components/music/TrackMenu';
import { EmptyState, LoadError, LoadMoreError, NeedsExtension } from '@/components/music/States';
import { useCategories, useSearch, useSearchFiltered, useYouTubeReady } from '@/data/music/queries';
import { parseSearchFilter, SEARCH_FILTERS, type SearchFilter, type ServerSearchFilter } from '@/data/music/searchFilter';
import { CircleLockup, SquareLockup, VideoLockup } from '@/components/music/Lockups';
import { seeAllGrid } from './pageStyles';
import type { MusicItem, SearchResults, Shelf } from '@/data/music/types';
import { isMusicItemCurrent, isTrackRowCurrent } from '@/components/music/nowPlayingMatch';
import { PlayingIndicator } from '@/components/music/PlayingIndicator';
import { SkeletonBlock, SkeletonLine } from '@/components/Skeleton';
import { ShelfSkeleton } from '@/skeletons/ShelfSkeleton';
import { usePlayer } from '@/state/player';
import { useOnline } from '@/lib/useOnline';

/** Apple's result shelves, in its order, from results grouped by kind; a filter keeps its own kind alone. */
export function shelvesFor(results: SearchResults, filter: SearchFilter = 'all'): Shelf[] {
  const shelf = (kind: SearchFilter, title: string, items: MusicItem[], layout: Shelf['layout']): Shelf | null =>
    items.length && (filter === 'all' || filter === kind) ? { title, strapline: null, layout, items, seeAll: null } : null;
  return [
    shelf('artists', translateUi('ui.artists'), results.artists, 'circle'),
    shelf('albums', translateUi('ui.albums'), results.albums, 'square'),
    shelf('songs', translateUi('ui.songs'), results.songs, 'tracks'),
    shelf('playlists', translateUi('pc.playlists'), results.playlists, 'square'),
    shelf('videos', translateUi('search.videos'), results.videos, 'video'),
  ].filter((s): s is Shelf => !!s);
}

const sectionTitle = 'mx-(--body-gutter) mt-3 type-title-2-emphasized';
// Top Results: 3 columns, gap 20px; 118px cards with 90px artwork.
const topGrid =
  'mx-(--body-gutter) mt-3 mb-8 grid grid-cols-3 gap-5 max-lg:grid-cols-2 max-[607px]:grid-cols-[minmax(0,1fr)] max-[607px]:gap-1';
// The card is a relative box and the play/link layer fills it: a playable
// item's track menu is a sibling over the card's bottom-right corner, because a
// button can't be nested inside the card's own link or button.
const topCard = 'group/top relative squircle-[8px] bg-quinary hover:bg-quaternary';
const top =
  'grid min-h-[118px] w-full grid-cols-[90px_minmax(0,1fr)] items-center gap-x-3.5 px-3 py-3.5 text-left';
const topMenu =
  'absolute right-2 bottom-2 z-3 grid size-7 place-items-center rounded-full text-key opacity-0 transition-opacity duration-100 ease-in group-hover/top:opacity-100 focus-visible:opacity-100 hover:bg-quinary data-open:opacity-100';
const topText = 'flex min-w-0 flex-col gap-0.5';

function TopResult({ item }: { item: MusicItem }) {
  const href = hrefFor(item);
  const playable = item.kind === 'song' || item.kind === 'video';
  const current = usePlayer((s) => {
    const activeSource = s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null;
    if (isMusicItemCurrent(s.nowPlaying?.videoId, activeSource, item, s.nowPlaying?.aliasVideoIds)) return true;
    return playable
      ? isTrackRowCurrent(s.nowPlaying, activeSource, {
          videoId: item.id,
          title: item.title,
          artists: item.artists,
          durationSec: item.durationSec,
        })
      : false;
  });
  const playing = usePlayer((s) => current && (s.status === 'playing' || s.status === 'buffering'));
  const body = (
    <>
      <div className="relative w-[90px]">
        <Artwork src={item.thumbnail} displayWidth={90} radius={item.kind === 'artist' ? '50%' : 'var(--radius-artwork-small)'} />
        {current && (
          <PlayingIndicator
            playing={playing}
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          />
        )}
      </div>
      <div className={playable ? `${topText} pr-9` : topText}>
        <span className="line-clamp-2 type-title-3">{item.title}</span>
        <span className="truncate type-callout text-secondary">
          {[kindLabel(item.kind), item.kind === 'artist' ? null : item.artists.map((a) => a.name).join(', ')].filter(Boolean).join(' · ')}
        </span>
      </div>
    </>
  );
  return (
    <div className={topCard}>
      {href ? (
        <PrefetchLink to={href} className={top}>
          {body}
        </PrefetchLink>
      ) : (
        <button className={top} onClick={() => playTrack(item)}>
          {body}
        </button>
      )}
      {playable && <TrackMenu track={toTrack(item)} className={topMenu} />}
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-busy="true">
      <div className={sectionTitle}>
        <SkeletonLine lineHeight={22} fontSize={17} width={130} />
      </div>
      <div className={topGrid} aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={`${topCard} ${top}`}>
            <SkeletonBlock width={90} height={90} radius="var(--radius-artwork-small)" />
            <div className={topText}>
              <SkeletonLine lineHeight={20} fontSize={15} width="70%" />
              <SkeletonLine lineHeight={15} fontSize={12} width="40%" />
            </div>
          </div>
        ))}
      </div>
      <ShelfSkeleton kind="circle" />
      <ShelfSkeleton kind="square" />
    </div>
  );
}

function FilterBar({ filter, onChange }: { filter: SearchFilter; onChange: (filter: SearchFilter) => void }) {
  const label: Record<SearchFilter, string> = {
    all: translateUi('search.filter_all'),
    songs: translateUi('ui.songs'),
    videos: translateUi('search.videos'),
    albums: translateUi('ui.albums'),
    artists: translateUi('ui.artists'),
    playlists: translateUi('pc.playlists'),
  };
  return (
    <div className="mx-(--body-gutter) mt-2 mb-1 flex">
      <SegmentedPills
        label={translateUi('search.filters')}
        value={filter}
        options={SEARCH_FILTERS.map((value) => ({ value, label: label[value] }))}
        onChange={onChange}
      />
    </div>
  );
}

/** One kind of result, asked of YouTube Music with the phone's filter params and loaded on as the end nears. */
function FilteredResults({ query, filter }: { query: string; filter: ServerSearchFilter }) {
  const search = useSearchFiltered(query, filter);
  const mixed = useSearch(query);
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = search;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage || isFetchNextPageError) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { root: document.getElementById('scrollable-page'), rootMargin: '600px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  // Until the filter's own list arrives, the mixed page's rows of that kind stand in.
  const items = search.data ? search.data.pages.flatMap((page) => page.data) : (mixed.data?.[filter] ?? []);
  const seen = new Set<string>();
  const rows = items.filter((i) => !seen.has(i.id) && seen.add(i.id));
  let body;
  if (search.isError && !search.data) body = <LoadError error={search.error} onRetry={() => void search.refetch()} />;
  else if (!search.data && !rows.length) body = <ResultsSkeleton />;
  else if (!rows.length) {
    body = <EmptyState title={translateUi('ui.no_results')} detail={`${translateUi('ui.try_a_new_search_for_something_other_tha')}${query}”.`} />;
  } else if (filter === 'songs') {
    const tracks = rows.map((row) => toTrack(row));
    body = <TrackList tracks={tracks} variant="playlist" source={{ title: query, type: 'search' }} />;
  } else {
    body = (
      <ul className={seeAllGrid} data-wide={filter === 'videos' || undefined}>
        {rows.map((item) => (
          <li key={item.id}>
            {filter === 'artists' ? <CircleLockup item={item} /> : filter === 'videos' ? <VideoLockup item={item} /> : <SquareLockup item={item} />}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <>
      <section aria-label={translateUi('ui.search')} className="pt-3">{body}</section>
      <div ref={sentinel} />
      {isFetchingNextPage && <ShelfSkeleton kind="square" />}
      {isFetchNextPageError && <LoadMoreError onRetry={() => void fetchNextPage()} />}
    </>
  );
}

function Results({ query, filter }: { query: string; filter: SearchFilter }) {
  const search = useSearch(query);
  const online = useOnline();
  // A filter asks the server; the mixed page's rows stand in until its own list arrives.
  if (filter !== 'all' && online) return <FilteredResults query={query} filter={filter} />;
  if (!online && !search.data) return <EmptyState title={translateUi('offline.title')} detail={translateUi('offline.no_network')} />;
  if (search.isError) return <LoadError error={search.error} onRetry={() => void search.refetch()} />;
  if (!search.data) return <ResultsSkeleton />;
  const results = search.data;
  const shelves = shelvesFor(results, filter);
  const top = filter === 'all' ? results.top : [];
  if (!top.length && !shelves.length) {
    return <EmptyState title={translateUi('ui.no_results')} detail={`${translateUi('ui.try_a_new_search_for_something_other_tha')}${query}”.`} />;
  }
  return (
    <>
      {top.length > 0 && (
        <section aria-label={translateUi('ui.top_results')}>
          <h2 className={sectionTitle}>{translateUi('ui.top_results')}</h2>
          <div className={topGrid}>
            {top.map((item) => (
              <TopResult key={item.id} item={item} />
            ))}
          </div>
        </section>
      )}
      <Shelves shelves={shelves} />
    </>
  );
}

function Landing() {
  const online = useOnline();
  const categories = useCategories();
  if (!online && !categories.data) return <EmptyState title={translateUi('offline.title')} detail={translateUi('offline.no_network')} />;
  if (categories.isError) return <LoadError error={categories.error} onRetry={() => void categories.refetch()} />;
  if (!categories.data) {
    return (
      <div className="mx-(--body-gutter) mt-[46px] mb-8 grid grid-cols-4 gap-5" aria-busy="true">
        {Array.from({ length: 12 }, (_, i) => (
          <SkeletonBlock key={i} aspectRatio="16 / 9" radius="var(--radius-artwork-large)" />
        ))}
      </div>
    );
  }
  return <CategoryTiles groups={categories.data.map((g) => ({ ...g, title: g.title || translateUi('search.browse_categories') }))} />;
}

/**
 * The enabled addons' rows for [query], played as they are (the phone's Addons
 * search). Each addon's rows in its own order, addons in theirs.
 */
function AddonResults({ query }: { query: string }) {
  const results = useQuery({
    queryKey: ['addons', 'search', query],
    queryFn: () => searchAddons(query),
    staleTime: 5 * 60_000,
  });
  if (results.isError) return <LoadError error={results.error} onRetry={() => void results.refetch()} />;
  if (!results.data) return <ResultsSkeleton />;
  if (!results.data.length) {
    return <EmptyState title={translateUi('ui.no_results')} detail={`${translateUi('ui.none_of_your_addons_has_anything_for')}${query}”.`} />;
  }
  const tracks: Track[] = results.data.map(({ key, row, source }) => ({
    videoId: key,
    title: row.title,
    artists: row.artist ? [{ name: row.artist, id: null }] : [{ name: addonName(source), id: null }],
    album: row.album ? { name: row.album, id: null } : null,
    durationSec: row.durationSec,
    explicit: false,
    thumbnail: row.artwork,
    index: null,
    plays: [addonName(source), row.isHiRes ? 'Hi-Res' : row.audioQuality].filter(Boolean).join(' · ') || null,
  }));
  return (
    <section aria-label={translateUi('ui.addon_results')} className="mt-3">
      <TrackList tracks={tracks} variant="playlist" source={{ title: `${translateUi('ui.addons')} ${query}`, type: 'search' }} />
    </section>
  );
}

const scopeButton =
  'squircle-[7px] px-3 py-[3px] type-callout-emphasized text-secondary aria-pressed:bg-segmented-selected aria-pressed:text-primary aria-pressed:shadow-[0_1px_3px_rgb(0_0_0/0.12)]';

/** YouTube Music or your addons, under the field (the phone's search source chips). Desktop, with an addon on. */
function ScopePicker({ scope, onChange }: { scope: 'music' | 'addons'; onChange: (scope: 'music' | 'addons') => void }) {
  const anyAddon = useAddons((s) => s.sources.some((x) => x.enabled));
  useEffect(() => void ensureAddonsLoaded(), []);
  if (!config.desktop || !anyAddon) return null;
  return (
    <div className="mx-(--body-gutter) mt-1 flex">
      <div className="inline-flex gap-0.5 squircle-[9px] bg-segmented p-0.5" role="group" aria-label={translateUi('ui.search_in')}>
        <button className={scopeButton} aria-pressed={scope === 'music'} onClick={() => onChange('music')}>
          YouTube Music
        </button>
        <button className={scopeButton} aria-pressed={scope === 'addons'} onClick={() => onChange('addons')}>
          Addons
        </button>
      </div>
    </div>
  );
}

/** Search (report §6): a sticky bar with the field, then categories or grouped results. */
export default function SearchPage() {
  const { missing } = useYouTubeReady();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const scope = config.desktop && params.get('in') === 'addons' ? 'addons' : 'music';
  const filter = parseSearchFilter(params.get('f'));
  // A new search starts on All, as on the phone; only the filter chips keep the query.
  const setSearch = (q: string, nextScope = scope, nextFilter: SearchFilter = 'all') =>
    setParams(
      {
        ...(q ? { q } : {}),
        ...(nextScope === 'addons' ? { in: 'addons' } : {}),
        ...(q && nextFilter !== 'all' ? { f: nextFilter } : {}),
      },
      // Changing only the filter is not a step to go back through.
      { replace: q === query && nextFilter !== filter },
    );

  return (
    <>
      {/*
        The sticky scope bar holding the field (report §6: 62px, padding 12px 0). Its glass sits on
        a layer behind it, not on the bar: an element with a backdrop-filter is a backdrop root, so
        the suggestions inside it could only blur the bar itself and showed the page underneath unblurred.
      */}
      <div className="sticky top-0 z-[calc(var(--z-default)+5)] flex justify-center px-(--body-gutter) py-3 max-[1040px]:pr-(--window-controls-width) before:absolute before:inset-0 before:-z-1 before:bg-header-material before:[backdrop-filter:saturate(180%)_blur(20px)]">
        <SearchField initial={query} onSearch={(q) => setSearch(q)} />
      </div>
      <ScopePicker scope={scope} onChange={(next) => setSearch(query, next)} />
      {scope === 'addons' ? (
        query ? (
          <AddonResults query={query} />
        ) : (
          <EmptyState title={translateUi('ui.search_your_addons')} detail={translateUi('ui.songs_straight_from_your_addons_in_the_q')} />
        )
      ) : missing ? (
        <NeedsExtension what={translateUi('search.what_search')} />
      ) : query ? (
        <>
          <FilterBar filter={filter} onChange={(next) => setSearch(query, scope, next)} />
          <Results query={query} filter={filter} />
        </>
      ) : (
        <Landing />
      )}
    </>
  );
}
