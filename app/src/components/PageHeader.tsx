import type { ReactNode } from 'react';
import { BackButton } from './BackButton';

/**
 * The page title row (report §1, `.header-nav`), with a way back on sub-pages. `trailing` sits at its right end
 * (a page's own control, such as Replay's period switch).
 */
export function PageHeader({ title, back = false, fallback, trailing }: { title: string; back?: boolean; fallback?: string; trailing?: ReactNode }) {
  return (
    <div className="mx-(--body-gutter) pt-8">
      <div className="flex items-center gap-3">
        {back && <BackButton fallback={fallback} />}
        <h1 className="min-w-0 type-header-emphasized">{title}</h1>
        {trailing && <div className="ms-auto flex flex-none items-center gap-2">{trailing}</div>}
      </div>
    </div>
  );
}
