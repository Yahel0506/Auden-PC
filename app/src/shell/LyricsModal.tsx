import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useModalOpen } from '@/state/modalOpen';

/**
 * A card over the scrim for the lyrics panel's own dialogs (the provider list, the timing). Escape and a
 * click on the scrim close it; it counts as an open modal while it is up, as the app's other dialogs do.
 */
export function LyricsModal({
  title,
  description,
  label,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  description?: ReactNode;
  /** The accessible name of the dialog. */
  label: string;
  onClose: () => void;
  children: ReactNode;
  /** The provider list is long: a taller, wider card than the timing's. */
  wide?: boolean;
}) {
  const pushModal = useModalOpen((s) => s.push);
  const popModal = useModalOpen((s) => s.pop);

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

  useEffect(() => {
    pushModal();
    return popModal;
  }, [pushModal, popModal]);

  return createPortal(
    <div
      className="fixed inset-0 z-(--z-modal) grid animate-fade place-items-center bg-scrim pt-12"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`flex max-h-[min(720px,calc(100vh-48px))] animate-zoom flex-col rounded-[20px] border-[0.5px] border-vibrant-divider bg-page shadow-glass ${
          wide ? 'w-[min(540px,calc(100vw-32px))]' : 'w-[min(420px,calc(100vw-32px))]'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <header className="flex items-start justify-between gap-4 border-b-[0.5px] border-divider px-5 py-4">
          <div className="min-w-0">
            <h2 className="type-title-2-emphasized">{title}</h2>
            {description && <p className="mt-0.5 type-callout text-secondary">{description}</p>}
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
        <div className="overflow-y-auto px-5 pt-4 pb-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
