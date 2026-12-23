import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { createPortal } from 'react-dom';
import { useToast } from '@/state/toast';
import { useUi } from '@/state/ui';

/** Mounted once in AppShell: the current toast, above the player and any menu. */
export function Toaster() {
  const current = useToast((s) => s.current);
  const dismiss = useToast((s) => s.dismiss);
  // The full-screen player has its controls where the bar would be: there the toast sits below them.
  const fullScreen = useUi((s) => s.fullScreen);
  if (!current) return null;
  return createPortal(
    <div className={`pointer-events-none fixed inset-x-0 z-(--z-modal) flex justify-center px-4 ${fullScreen ? 'bottom-5' : 'bottom-[96px]'}`}>
      <div
        key={current.id}
        role="status"
        aria-live="polite"
        className="pointer-events-auto relative flex max-w-[min(480px,100%)] animate-zoom items-center gap-3 glass-alert rounded-pill px-5 py-2.5 type-callout-medium text-primary has-[button]:py-1.5 has-[button]:pe-1.5"
      >
        <GlassRim />
        <span className="min-w-0 truncate">{current.message}</span>
        {current.action ? (
          <button
            className="shrink-0 rounded-pill bg-(--alert-quiet) px-3.5 py-1.5 type-callout-emphasized text-primary hover:brightness-110"
            onClick={() => {
              current.action!.run();
              dismiss();
            }}
          >
            {current.action.label}
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
