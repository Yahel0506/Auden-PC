import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { saveYouTubeToDevice } from '@/auden/playlists/actions';
import { SaveToDeviceButton } from '@/auden/playlists/ui/SaveToDeviceButton';
import { SortButton, sortList, type ListSort } from '@/auden/playlists/ui/SortMenu';
import { DetailHeader } from '@/components/music/DetailHeader';
import { PlaylistDownloadButton } from '@/components/music/PlaylistDownloadButton';
import { playList, shuffleList } from '@/components/music/play';
import { EmptyState, LoadError, LoadMoreError, NeedsExtension } from '@/components/music/States';
import { ListSearch, searchList } from '@/components/music/ListSearch';
import { TrackList } from '@/components/music/TrackList';
import { usePlaylist, useYouTubeReady } from '@/data/music/queries';
import { useArtworkColor } from '@/lib/artworkColor';
import { usePageTint } from '@/lib/usePageTint';
import { PlaylistSkeleton } from '@/skeletons/PageSkeletons';
import { localizeDetailMeta } from '@/components/music/detailMeta';
import { detailFooter } from './pageStyles';

/** A playlist (report §14): header, then the artwork track list, loading on as you scroll. */
export default function PlaylistPage() {
  const id = decodeURIComponent(useParams().id ?? '');
  const { missing } = useYouTubeReady();
  const playlist = usePlaylist(id);
  const header = playlist.data?.pages[0]?.header ?? null;
  const [sort, setSort] = useState<ListSort>('default');
  const [query, setQuery] = useState('');
  useEffect(() => setQuery(''), [id]);
  const loaded = useMemo(() => playlist.data?.pages.flatMap((page) => page.tracks) ?? [], [playlist.data]);
  const tracks = useMemo(() => searchList(sortList(loaded, sort, (t) => t.title), query), [loaded, sort, query]);
  usePageTint(useArtworkColor(header?.thumbnail));

  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = playlist;
  const onNearEnd = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  // Download reads the list to its last page first: a playlist loads as you scroll, and half a list is not the list.
  const loadAllTracks = useCallback(async () => {
    let pages = playlist.data?.pages ?? [];
    let more = hasNextPage;
    for (let guard = 0; more && guard < 500; guard++) {
      const next = await fetchNextPage();
      if (next.isError || !next.data) throw next.error ?? new Error('page failed');
      pages = next.data.pages;
      more = next.hasNextPage;
    }
    return pages.flatMap((page) => page.tracks);
  }, [playlist.data, hasNextPage, fetchNextPage]);

  // A chosen order, or a search, covers the whole list: pull the remaining pages one after another (an error stops it).
  useEffect(() => {
    if ((sort !== 'default' || query.trim()) && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [sort, query, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  if (missing) return <NeedsExtension />;
  if (playlist.isError && !playlist.data) return <LoadError error={playlist.error} onRetry={() => void playlist.refetch()} />;
  if (!playlist.data || !header) return <PlaylistSkeleton />;

  const context = { source: { title: header.title, type: 'playlist' as const, id } };
  return (
    <>
      <DetailHeader
        info={header}
        source={context.source}
        canPlay={tracks.length > 0}
        onPlay={() => playList(tracks, 0, context)}
        onShuffle={() => shuffleList(tracks, context)}
        extra={<SaveToDeviceButton onSave={() => saveYouTubeToDevice(id, header.title, header.thumbnail)} />}
        rightActions={
          <>
            <ListSearch key={id} query={query} onChange={setQuery} />
            {tracks.length > 1 && <SortButton sort={sort} onChange={setSort} label={header.title} />}
            <PlaylistDownloadButton listId={id} title={header.title} tracks={loaded} complete={!hasNextPage} loadTracks={loadAllTracks} />
          </>
        }
      />
      {query.trim() && !tracks.length && !hasNextPage && <EmptyState title={translateUi('ui.no_results')} />}
      <TrackList tracks={tracks} variant="playlist" onNearEnd={onNearEnd} source={context.source} />
      {isFetchingNextPage && <div className="flex justify-center py-5 type-callout text-secondary">{translateUi('ui.loading_more_songs')}</div>}
      {playlist.isFetchNextPageError && <LoadMoreError onRetry={() => void fetchNextPage()} />}
      <footer className={detailFooter}>
        <p>{localizeDetailMeta(header.meta)}</p>
      </footer>
    </>
  );
}
