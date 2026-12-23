import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useEffect, useId, type ButtonHTMLAttributes, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft } from 'lucide-react';

/**
 * The app's popup: a scrim, a 14px card that fades in with a slight zoom, a
 * title, its content and a row of buttons on the right. ConfirmDialog (the
 * Automix warning, removing an addon) is one; so is anything that asks for
 * input (adding an addon). Rendered into <body>, so it can sit anywhere.
 *
 * Escape and a click on the scrim call [onClose]. Given [onSubmit], the card
 * is a form: Enter in a field submits it, and the primary button should be
 * `type="submit"`.
 */
export interface DialogProps {
  title: string;
  /** The text under the title, describing what the dialog is for. */
  description?: ReactNode;
  children?: ReactNode;
  /** The buttons, in reading order: Cancel first, the action last. */
  actions: ReactNode;
  onClose: () => void;
  onSubmit?: () => void;
  /** alertdialog for a question that interrupts; dialog for a task. */
  role?: 'dialog' | 'alertdialog';
  /** Given, a back arrow sits to the left of the title and calls this. */
  onBack?: () => void;
  backLabel?: string;
}

export function Dialog({
  title,
  description,
  children,
  actions,
  onClose,
  onSubmit,
  role = 'dialog',
  onBack,
  backLabel = translateUi('setup.back'),
}: DialogProps) {
  const id = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // The card never outgrows the viewport (48px clear above and below): the title and the buttons stay
  // put, and the description and the content scroll between them.
  const card =
    'flex max-h-[calc(100vh-96px)] w-[min(420px,calc(100vw-32px))] animate-zoom flex-col gap-3 rounded-[14px] bg-page p-5 shadow-glass';
  const heading = (
    <h2 id={`${id}-title`} className="type-title-2-emphasized">
      {title}
    </h2>
  );
  const header = (
    <div className="shrink-0">
      {onBack ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={backLabel}
            onClick={onBack}
            className="-ml-1 grid size-7 shrink-0 place-items-center rounded-full text-secondary hover:bg-quinary"
          >
            <ArrowLeft size={18} aria-hidden />
          </button>
          {heading}
        </div>
      ) : (
        heading
      )}
    </div>
  );
  const scrolling = description || children;
  const scrollBody = scrolling && (
    <div className="-mx-1 flex min-h-0 flex-col gap-3 overflow-y-auto px-1 py-0.5">
      {description && (
        <div id={`${id}-body`} className="flex flex-col gap-2 type-body text-secondary">
          {description}
        </div>
      )}
      {children}
    </div>
  );
  const body = (
    <>
      {header}
      {scrollBody}
      <div className="flex shrink-0 justify-end gap-2">{actions}</div>
    </>
  );
  const labelling = {
    role,
    'aria-modal': true,
    'aria-labelledby': `${id}-title`,
    'aria-describedby': description ? `${id}-body` : undefined,
  } as const;

  return createPortal(
    <div
      className="fixed inset-0 z-(--z-modal) grid animate-fade place-items-center bg-scrim"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      {onSubmit ? (
        <form
          className={card}
          {...labelling}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {body}
        </form>
      ) : (
        <div className={card} {...labelling}>
          {body}
        </div>
      )}
    </div>,
    document.body,
  );
}

const BUTTON_TONES = {
  primary: 'bg-key text-white hover:opacity-90',
  secondary: 'bg-quinary text-primary hover:bg-quaternary',
  destructive: 'bg-destructive text-white hover:opacity-90',
} as const;

/** A dialog's button: Cancel is `secondary`, the action `primary` (or `destructive`). */
export function DialogButton({
  tone = 'secondary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof BUTTON_TONES }) {
  return (
    <button
      type={type}
      className={`rounded-[14px] px-3.5 py-1.5 type-callout-emphasized disabled:opacity-45 disabled:hover:opacity-45 ${BUTTON_TONES[tone]} ${className}`}
      {...props}
    />
  );
}

/** A text field inside a dialog: full width, the settings fields' look. */
export const dialogField =
  'w-full rounded-[10px] border-0 bg-quinary px-3 py-[9px] type-body text-primary shadow-[inset_0_1px_2px_rgb(0_0_0/0.12)] outline-none placeholder:text-tertiary focus-visible:ring-2 focus-visible:ring-key/60';
