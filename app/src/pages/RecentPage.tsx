import { t as translateUi } from '@/auden/backup/ui/i18n';
import { LibraryStatsBanner } from '@/auden/home/ui/LibraryStatsBanner';
import { useLocalHome } from '@/auden/home/useLocalHome';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import { PlainSkeleton } from '@/skeletons/PageSkeletons';
import { seeAllTracks } from './pageStyles';

/** Recently Played: what was played in Auden, the latest first. No account's history is read. */
export default function RecentPage() {
  const { recent, loading } = useLocalHome();
  const title = translateUi('pc.recently_played');
  if (loading) return <PlainSkeleton />;
  return (
    <>
      <PageHeader title={title} />
      <LibraryStatsBanner />
      {recent.length ? (
        <div className={seeAllTracks}>
          <TrackList tracks={recent} variant="playlist" source={{ title, type: 'library', id: 'recent' }} />
        </div>
      ) : (
        <EmptyState title={translateUi('ui.nothing_here_yet')} />
      )}
    </>
  );
}
