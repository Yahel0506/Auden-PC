import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useEffect, useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { SfArrowBack } from '@/components/icons/mobile';
import { ALERT_WIDTH, Modal } from './Modal';

/**
 * The app's dialog: the title and text at the start, the content, and the
 * answers in a row at the end, the action last. ConfirmDialog (the
 * Automix warning, removing an addon) is one; so is anything that asks for
 * input (adding an addon). The frame is Modal.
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
  /** 380 for a question, 440 for a task, unless its content needs another. */
  width?: number;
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
  width,
}: DialogProps) {
  const id = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // The card never outgrows the viewport (48px clear above and below): the title and the buttons stay
  // put, and the description and the content scroll between them.
  return (
    <Modal
      role={role}
      width={width ?? (role === 'alertdialog' ? ALERT_WIDTH : 440)}
      onClose={onClose}
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-body` : undefined}
    >
      <div className="flex shrink-0 items-center gap-2 px-6 pt-5">
        {onBack && (
          <button
            type="button"
            aria-label={backLabel}
            onClick={onBack}
            className="-ms-1.5 grid size-7 flex-none place-items-center rounded-full text-secondary hover:bg-(--alert-quiet) hover:text-primary"
          >
            <SfArrowBack size={16} aria-hidden />
          </button>
        )}
        <h2 id={`${id}-title`} className="min-w-0 type-[600_15px/20px]">
          {title}
        </h2>
      </div>
      <div className="flex min-h-0 flex-col gap-3 slim-scroll overflow-y-auto px-6 pt-1.5 pb-4">
        {description && (
          <div id={`${id}-body`} className="flex flex-col gap-2 type-[400_13px/18px] text-secondary">
            {description}
          </div>
        )}
        {children}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap justify-end gap-2 px-5 pb-5">{actions}</div>}
    </Modal>
  );
}

const BUTTON_TONES = {
  primary: 'bg-key font-medium text-white',
  secondary: 'bg-(--alert-quiet) font-medium text-primary',
  destructive: 'bg-destructive font-medium text-white',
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
      className={`relative h-8 min-w-20 shrink-0 rounded-pill px-4 text-[13px] whitespace-nowrap enabled:hover:brightness-110 enabled:active:brightness-90 disabled:opacity-40 ${BUTTON_TONES[tone]} ${className}`}
      {...props}
    />
  );
}

/** A text field inside a dialog. */
export const dialogField =
  'w-full min-h-8 rounded-[11px] border-0 bg-(--alert-field) px-2.5 py-1.5 [font-family:inherit] text-[13px] leading-5 text-primary outline-none placeholder:text-secondary ';
