import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useProfile } from '@/auden/profile/store';
import { loadCovers } from '@/auden/share/art';
import { PosterAlert } from '@/auden/share/PosterAlert';
import { AUDEN_REWIND, drawPoster, posterCovers } from '../poster';
import type { ReplayStoryPage } from '../rows';
import type { ReplaySummary } from '../summary';
import { labelText } from './text';

/** The phone's "Share my Auden Rewind" (ReplayShareSheet.kt): all of it, or the story card that is up. */
export function ReplayShareDialog({ summary, page, onClose }: { summary: ReplaySummary; /** The story card being shared; the whole summary when absent. */ page?: ReplayStoryPage; onClose: () => void }) {
  return (
    <PosterAlert
      title={translateUi('replay.share_button')}
      name={[AUDEN_REWIND, labelText(summary), page?.toLowerCase()].filter(Boolean).join(' ')}
      dark={!!page}
      draw={async (canvas) => drawPoster(canvas, summary, useProfile.getState().name.trim(), await loadCovers(posterCovers(summary, page)), page)}
      onClose={onClose}
    />
  );
}
