import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PageHeader } from '@/components/PageHeader';
import { Shelves } from '@/components/music/ShelfView';
import { EmptyState, LoadError, NeedsExtension } from '@/components/music/States';
import { useExplore, useYouTubeReady } from '@/data/music/queries';
import { useOnline } from '@/lib/useOnline';
import { NewSkeleton } from '@/skeletons/PageSkeletons';

/** New: YouTube Music's Explore (new albums and singles, trending, new videos). */
export default function NewPage() {
  const { missing } = useYouTubeReady();
  const explore = useExplore();
  const online = useOnline();

  if (missing) {
    return (
      <>
        <PageHeader title={translateUi('ui.new')} />
        <NeedsExtension />
      </>
    );
  }
  if (!online && !explore.data) {
    return (
      <>
        <PageHeader title={translateUi('ui.new')} />
        <EmptyState title={translateUi('offline.title')} detail={translateUi('offline.no_network')} />
      </>
    );
  }
  if (explore.isError) {
    return (
      <>
        <PageHeader title={translateUi('ui.new')} />
        <LoadError error={explore.error} onRetry={() => void explore.refetch()} />
      </>
    );
  }
  if (!explore.data) return <NewSkeleton />;
  return (
    <>
      <PageHeader title={translateUi('ui.new')} />
      <Shelves shelves={explore.data} />
    </>
  );
}
