import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { saveYouTubeToDevice } from '@/auden/playlists/actions';
import { SaveToDeviceButton } from '@/auden/playlists/ui/SaveToDeviceButton';
import { SortButton, sortList, type ListSort } from '@/auden/playlists/ui/SortMenu';
import { DetailHeader } from '@/components/music/DetailHeader';
import { playList, shuffleList } from '@/components/music/play';
import { LoadError, LoadMoreError, NeedsExtension } from '@/components/music/States';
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
  const loaded = useMemo(() => playlist.data?.pages.flatMap((page) => page.tracks) ?? [], [playlist.data]);
  const tracks = useMemo(() => sortList(loaded, sort, (t) => t.title), [loaded, sort]);
  usePageTint(useArtworkColor(header?.thumbnail));

  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = playlist;
  const onNearEnd = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  // A chosen order covers the whole list: pull the remaining pages one after another (an error stops it).
  useEffect(() => {
    if (sort !== 'default' && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [sort, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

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
        extra={
          <>
            <SaveToDeviceButton onSave={() => saveYouTubeToDevice(id, header.title, header.thumbnail)} />
            {tracks.length > 1 && <SortButton sort={sort} onChange={setSort} label={header.title} />}
          </>
        }
      />
      <TrackList tracks={tracks} variant="playlist" onNearEnd={onNearEnd} source={context.source} />
      {isFetchingNextPage && <div className="flex justify-center py-5 type-callout text-secondary">{translateUi('ui.loading_more_songs')}</div>}
      {playlist.isFetchNextPageError && <LoadMoreError onRetry={() => void fetchNextPage()} />}
      <footer className={detailFooter}>
        <p>{localizeDetailMeta(header.meta)}</p>
      </footer>
    </>
  );
}
