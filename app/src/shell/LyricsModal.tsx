import { ArrowLeft, X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t as translateUi } from '@/auden/backup/ui/i18n';

/**
 * A card over the scrim for the lyrics panel's own dialogs (the provider list, the timing). Escape and a
 * click on the scrim close it. The card is centred and never taller than the viewport less 48px on each
 * side: the header stays put and the body scrolls.
 */
export function LyricsModal({
  title,
  description,
  label,
  onClose,
  children,
  onBack,
  wide = false,
}: {
  title: string;
  description?: ReactNode;
  /** The accessible name of the dialog. */
  label: string;
  onClose: () => void;
  children: ReactNode;
  /** Given, a back arrow sits left of the title and calls this (as components/Dialog.tsx does). */
  onBack?: () => void;
  /** The provider list is long: a taller, wider card than the timing's. */
  wide?: boolean;
}) {

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-(--z-modal) grid animate-fade place-items-center bg-scrim"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`flex max-h-[calc(100vh-96px)] animate-zoom flex-col squircle-[20px] border-[0.5px] border-vibrant-divider bg-page shadow-glass ${
          wide ? 'w-[min(540px,calc(100vw-32px))]' : 'w-[min(420px,calc(100vw-32px))]'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <LyricsDialogHeader title={title} description={description} onBack={onBack} onClose={onClose} />
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * A lyrics dialog's header: the title (and its description), a back arrow when the dialog has a page to
 * return to, and the close button. Shared with the settings dialog, which slides between its pages.
 */
export function LyricsDialogHeader({
  title,
  description,
  onBack,
  onClose,
}: {
  title: string;
  description?: ReactNode;
  onBack?: () => void;
  onClose: () => void;
}) {
  return (
    <header className="flex shrink-0 items-center justify-between gap-4 border-b-[0.5px] border-divider px-5 py-4">
      <div className="flex min-w-0 items-center gap-2">
        {onBack && (
          <button
            type="button"
            aria-label={translateUi('lyrics_manage.back')}
            onClick={onBack}
            className="-ml-1 grid size-7 flex-none place-items-center rounded-full text-secondary transition-colors duration-100 hover:bg-quinary hover:text-primary"
          >
            <ArrowLeft size={18} aria-hidden />
          </button>
        )}
        <div className="min-w-0">
          <h2 className="type-title-2-emphasized">{title}</h2>
          {description && <p className="mt-0.5 type-callout text-secondary">{description}</p>}
        </div>
      </div>
      <button
        type="button"
        className="grid size-[30px] flex-none place-items-center rounded-full bg-quaternary text-secondary transition-colors duration-100 hover:bg-tertiary/30 hover:text-primary"
        aria-label={translateUi('lyrics_manage.close')}
        onClick={onClose}
      >
        <X size={16} />
      </button>
    </header>
  );
}
