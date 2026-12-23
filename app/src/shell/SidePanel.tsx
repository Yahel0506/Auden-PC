import { t as translateUi } from '@/auden/backup/ui/i18n';
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { prefersReducedMotion } from '@/lib/reduceMotion';
import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { useUi } from '@/state/ui';
import { UpNext } from './UpNext';

// am-lyrics is large; it loads the first time the panel opens (prompt §3).
const LyricsPanel = lazy(() => import('./LyricsPanel').then((m) => ({ default: m.LyricsPanel })));

/** Up Next / Lyrics: a floating card on the right, the sidebar's twin (same inset, corner and shadow), on blurred glass. */
/** The slide's time (--duration-panel). */
const LEAVE_MS = 300;

export function SidePanel({ suppressed = false }: { suppressed?: boolean }) {
  const chosen = useUi((s) => s.sidePanel);
  // The panel last shown stays for as long as it takes to slide out.
  const [last, setLast] = useState(chosen);
  if (chosen && chosen !== last) setLast(chosen);
  const leaving = chosen === null && last !== null;
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLast(null), prefersReducedMotion() ? 0 : LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);
  const panel = chosen ?? last;
  // Hidden under the full-screen player, which has its own lyrics: one am-lyrics at a time.
  const fullScreen = useUi((s) => s.fullScreen);
  // The page narrows for it where it can (--page-inset-right, tokens.css), under the full-screen player too: it must not
  // move while that opens and closes.
  const open = chosen !== null && !suppressed;
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-side-panel', open);
    return () => document.documentElement.removeAttribute('data-side-panel');
  }, [open]);
  if (!panel || fullScreen || suppressed) return null;

  return (
    <aside
      className={`absolute right-(--sidebar-inset) bottom-(--sidebar-inset) z-(--z-web-chrome) flex w-[calc(var(--side-panel-width)-var(--sidebar-inset)-var(--sidebar-gap))] flex-col overflow-hidden rounded-(--sidebar-radius) squircle-exact [box-shadow:0_4px_28px_rgb(0_0_0/0.1)] [contain:layout_style] sm:max-[1059px]:bottom-[calc(var(--player-bottom-offset)+var(--player-pill-height)+12px)] max-sm:w-[calc(100%-var(--sidebar-inset)*2)] top-(--sidebar-inset) ${leaving ? 'pointer-events-none animate-slide-out' : 'animate-slide-in'}`}
      inert={leaving}
      aria-label={panel === 'up-next' ? translateUi('ui.up_next') : translateUi('ui.lyrics')}
    >
      {/* As in the sidebar, the glass is a layer of its own under the content. */}
      <div className="glass-layer glass-panel pointer-events-none absolute inset-0 rounded-(--sidebar-radius) [--glass-r:28px]" aria-hidden="true">
        <GlassRim />
      </div>
      <div className="relative z-1 flex min-h-0 flex-1 flex-col">
      {panel === 'up-next' ? (
        <UpNext sidePanel />
      ) : (
        <Suspense fallback={null}>
          <LyricsPanel />
        </Suspense>
      )}
      </div>
    </aside>
  );
}
