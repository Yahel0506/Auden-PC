import { BarChart3, ChevronRight } from 'lucide-react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PrefetchLink } from '@/components/PrefetchLink';
import { useHomeSettings } from '../settings';

/** The Statistics banner at the top of the Library (Settings › Home › Show statistics in Library): Replay, one click away. */
export function LibraryStatsBanner() {
  const on = useHomeSettings((s) => s.showLibraryStats);
  if (!on) return null;
  return (
    <PrefetchLink
      to="/replay"
      className="mx-(--body-gutter) mt-3 mb-4 flex max-w-[640px] items-center gap-3.5 rounded-[14px] bg-quinary px-4 py-3 type-body-emphasized text-primary ring-1 ring-white/10 hover:bg-quaternary focus-visible:outline-2 focus-visible:outline-key"
    >
      <BarChart3 size={20} className="text-key" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{translateUi('profile.statistics')}</span>
      <ChevronRight size={16} className="text-tertiary" aria-hidden="true" />
    </PrefetchLink>
  );
}
