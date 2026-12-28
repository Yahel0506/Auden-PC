import { useEffect, type ReactNode } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Modal } from '@/components/Modal';
import { MdCheck } from '@/components/icons/mobile';

interface ShareAlertProps {
  title: string;
  onClose: () => void;
  /** Dark whatever the theme is: over a story, which always is. */
  dark?: boolean;
  /** What the picture is made from, where it is chosen here: it takes the alert's left. */
  aside?: ReactNode;
  options?: ReactNode;
  /** Stacked, the preferred one first; Cancel is always there under them. */
  actions: ReactNode;
  children: ReactNode;
}

/**
 * A picture about to be shared, as one of the app's alerts (ShareAlert.kt of the phone): its title, the picture in a slot of a fixed height,
 * the looks it can take and the answers. Everything inside the glass is flat.
 */
export function ShareAlert({ title, onClose, dark, aside, options, actions, children }: ShareAlertProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <Modal role="dialog" aria-label={title} width={aside ? 720 : 340} dark={dark} onClose={onClose}>
      <h2 className="shrink-0 px-5 pt-5 pb-4 text-center type-[600_16px/20px]">{title}</h2>
      <div className={`min-h-0 ${aside ? 'grid grid-cols-[minmax(0,1fr)_300px] grid-rows-[minmax(0,1fr)]' : 'flex'}`}>
        {aside}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3.5 px-4 pb-4">
          {/* A fixed slot, so the alert stays put when the picture changes shape; on a short window it gives way first. */}
          <div className="grid h-[min(46vh,430px)] min-h-24 shrink place-items-center [container-type:size]">{children}</div>
          {options}
          <div className="flex shrink-0 flex-col gap-1.5">
            {actions}
            <ShareCapsule label={translateUi('ui.cancel')} onClick={onClose} />
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** The picture itself, as large as its slot lets it be; the frame waits in its shape while it is drawn. */
export function SharePreview({ ratio, state, failed, children }: { ratio: number; state: 'drawing' | 'ready' | 'failed'; failed: string; children: ReactNode }) {
  return (
    <div className="relative grid place-items-center overflow-hidden rounded-[18px] bg-current/6" style={{ aspectRatio: ratio, width: `min(100cqw, calc(100cqh * ${ratio}))` }}>
      {children}
      {state === 'failed' && <p className="absolute px-4 text-center type-callout text-secondary">{failed}</p>}
      {state === 'drawing' && <Spinner size={24} className="absolute opacity-75" />}
    </div>
  );
}

function Spinner({ size, progress, className = '' }: { size: number; progress?: number; className?: string }) {
  const measured = progress !== undefined && progress > 0;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={`${measured ? '' : 'animate-spin'} ${className}`} aria-hidden fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
      <circle cx="12" cy="12" r="9.5" opacity="0.22" />
      <circle cx="12" cy="12" r="9.5" pathLength="1" strokeDasharray={`${measured ? progress : 0.28} 1`} transform="rotate(-90 12 12)" />
    </svg>
  );
}

/** One of the alert's answers: a capsule with an icon, which can also say it is working on it or has finished. */
export function ShareCapsule({ label, icon, primary, disabled, progress, done, onClick }: {
  label: string;
  icon?: ReactNode;
  primary?: boolean;
  disabled?: boolean;
  /** How far it is, 0 to 1, while it works on it. */
  progress?: number | null;
  /** What it says once it has finished. */
  done?: string | null;
  onClick: () => void;
}) {
  const busy = progress !== undefined && progress !== null;
  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={onClick}
      // Working on it or finished, it keeps its full strength though it cannot be pressed.
      className={`flex h-10 w-full items-center justify-center gap-2 rounded-pill px-4 type-[500_14px/18px] transition-[filter,opacity] duration-150 enabled:hover:brightness-110 enabled:active:brightness-90 ${
        primary ? 'bg-key font-semibold text-(--on-key,#fff)' : 'bg-(--alert-quiet)'
      } ${disabled && !busy && !done ? 'opacity-40' : ''}`}
    >
      {busy ? <Spinner size={17} progress={progress} /> : done ? <MdCheck size={18} /> : icon}
      <span className="truncate tabular-nums">{busy ? (progress > 0 ? `${Math.round(progress * 100)}%` : translateUi('share_alert.saving')) : (done ?? label)}</span>
    </button>
  );
}

/** One of a picture's looks: a round disc, lit while it is on, and what it is set to beneath. */
export function ShareOption({ icon, label, lit, disabled, checked, onClick }: {
  icon: ReactNode;
  label: string;
  lit?: boolean;
  disabled?: boolean;
  /** Given for an on/off look, which is then a switch rather than a button. */
  checked?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? undefined : 'switch'}
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className="group/option flex min-w-0 flex-1 flex-col items-center gap-1.5 disabled:opacity-40"
    >
      <span className={`grid size-11 place-items-center rounded-full transition-[background-color,filter] duration-(--spring-app-duration,300ms) group-enabled/option:group-hover/option:brightness-110 group-enabled/option:group-active/option:brightness-90 ${lit ? 'bg-current/28' : 'bg-current/12'}`}>{icon}</span>
      <span className="w-full truncate text-center type-[500_11.5px/15px] opacity-80">{label}</span>
    </button>
  );
}

/** Hands a file to the browser's downloads: the listener's own press of Save. */
export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const pngOf = (canvas: HTMLCanvasElement | null) => new Promise<Blob | null>((done) => (canvas ? canvas.toBlob(done, 'image/png') : done(null)));
