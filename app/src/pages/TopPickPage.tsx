import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useParams } from 'react-router';
import { DetailHeader } from '@/components/music/DetailHeader';
import { playList, shuffleList } from '@/components/music/play';
import { EmptyState } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import type { HeaderInfo } from '@/data/music/types';
import { useTopPicks } from '@/auden/home/useTopPicks';
import { MixCover, useMixCoverStill } from '@/auden/home/ui/MixCover';
import { topPickName, topPickSubtitle } from '@/auden/home/ui/TopPickShelf';
import { PlaylistSkeleton } from '@/skeletons/PageSkeletons';
import { detailFooter } from './pageStyles';

/** One of the lists made for the listener (a Top Pick): header, Play and Shuffle, then its songs, as a playlist. */
export default function TopPickPage() {
  const kind = useParams().kind;
  const { picks, loading } = useTopPicks();
  const pick = picks.find((p) => p.kind === kind);
  const cover = useMixCoverStill(pick ?? null);
  if (loading) return <PlaylistSkeleton />;
  if (!pick) return <EmptyState title={translateUi('local_playlist_page.playlist_not_found')} />;

  const source = { title: topPickName(pick), type: 'playlist' as const, id: pick.kind };
  const meta = translateUi('home_shelf_song_count', { count: pick.songs.length });
  const info: HeaderInfo = {
    title: topPickName(pick),
    subtitle: topPickSubtitle(pick),
    meta,
    description: null,
    thumbnail: cover,
    artists: [],
    explicit: false,
    library: null,
  };
  return (
    <>
      <DetailHeader
        info={info}
        source={source}
        cover={<MixCover pick={pick} page className="size-full" />}
        canPlay={pick.songs.length > 0}
        onPlay={() => playList(pick.songs, 0, { source })}
        onShuffle={() => shuffleList(pick.songs, { source })}
      />
      <TrackList tracks={pick.songs} variant="playlist" source={source} />
      <footer className={detailFooter}>
        <p>{meta}</p>
      </footer>
    </>
  );
}
