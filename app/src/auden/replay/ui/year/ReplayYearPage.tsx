import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useListeningMonths } from '../useReplaySummary';
import { buildReplayYear, computeReplayYear, replayYearOf } from '../../year';
import { tr } from './ReplayYearParts';
import { ReplayYearStories } from './ReplayYearStories';

/** The year the story tells: `?year=` when it is a year, else the year ending in December, else this year. */
export function yearOf(search: string | null, now: Date): number {
  const forced = Number(search);
  if (search && /^\d{4}$/.test(search) && forced >= 2000 && forced <= 2100) return forced;
  return replayYearOf(now) ?? now.getFullYear();
}

/** The Replay Year route: the story over the window, built from the stored listening. */
export default function ReplayYearPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const months = useListeningMonths();
  const buckets = months.data;
  const year = useMemo(() => yearOf(params.get('year'), new Date()), [params]);
  const story = useMemo(() => (buckets ? buildReplayYear(computeReplayYear(buckets, year)) : null), [buckets, year]);

  const close = () => {
    // Back to where the story was opened from; a fresh visit to the address goes to the Replay page.
    if (location.key !== 'default') navigate(-1);
    else navigate('/replay', { replace: true });
  };

  if (!story) {
    return createPortal(
      <div className="fixed inset-0 z-[calc(var(--z-modal)-1)] grid place-items-center bg-[#030304] text-[17px] font-medium text-white/70" role="status">
        {tr('building')}
      </div>,
      document.body,
    );
  }
  return <ReplayYearStories year={story} onClose={close} />;
}
