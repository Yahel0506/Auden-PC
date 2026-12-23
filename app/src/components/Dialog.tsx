import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useEffect, useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { SfArrowBack } from '@/components/icons/mobile';
import { ALERT_WIDTH, Modal } from './Modal';

/**
 * The app's alert (GlassAlertDialog on the phone): a centred title and text, the
 * content, and each answer its own capsule, stacked, the action on top. ConfirmDialog (the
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
  /** 270 for a question, 400 for a task, unless its content needs another. */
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
      width={width ?? (role === 'alertdialog' ? ALERT_WIDTH : 400)}
      onClose={onClose}
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-body` : undefined}
    >
      <div className="relative shrink-0 px-4 pt-[19px] text-center">
        {onBack && (
          <button
            type="button"
            aria-label={backLabel}
            onClick={onBack}
            className="absolute top-3.5 left-3.5 grid size-8 place-items-center rounded-full bg-(--alert-quiet) text-primary"
          >
            <SfArrowBack size={18} aria-hidden />
          </button>
        )}
        <h2 id={`${id}-title`} className={`type-[600_17px/22px] ${onBack ? 'px-9' : ''}`}>
          {title}
        </h2>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pt-1.5 pb-[19px]">
        {description && (
          <div id={`${id}-body`} className="flex flex-col gap-2 text-center type-[400_13px/17px] text-primary">
            {description}
          </div>
        )}
        {children}
      </div>
      {/* Written Cancel first; drawn as the phone stacks them, the answer on top. */}
      {actions && <div className="flex shrink-0 flex-col-reverse gap-1.5 px-3.5 pt-[3px] pb-3.5">{actions}</div>}
    </Modal>
  );
}

const BUTTON_TONES = {
  primary: 'bg-key font-semibold text-white',
  secondary: 'bg-(--alert-quiet) font-medium text-primary',
  destructive: 'bg-destructive font-semibold text-white',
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
      className={`relative h-[46px] w-full shrink-0 rounded-pill px-4 text-[17px] tracking-[-0.01em] enabled:hover:brightness-110 enabled:active:brightness-90 disabled:opacity-40 ${BUTTON_TONES[tone]} ${className}`}
      {...props}
    />
  );
}

/** A text field inside a dialog (PillTextField on the phone). */
export const dialogField =
  'w-full min-h-10 squircle-[11px] border-0 bg-(--alert-field) px-3 py-2.5 [font-family:inherit] text-[15px] leading-5 text-primary outline-none placeholder:text-secondary ';
