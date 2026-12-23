import { t as translateUi } from '@/auden/backup/ui/i18n';
import { MdClose } from '@/components/icons/mobile';
import type { ReactNode } from 'react';

interface BannerProps {
  title: string;
  detail: string;
  action: ReactNode;
  onDismiss?: () => void;
  /**
   * `band`: the full-width key-colour strip under the player (the job banner).
   * `card`: an elevated card inside the content column, right of the sidebar,
   * with the accent only on its action. An invitation, not an error.
   */
  variant?: 'band' | 'card';
}

/**
 * The full-width key-colour band Apple pins under the player for signed-out
 * visitors (report §1). An invitation, not an error.
 */
export function Banner({ title, detail, action, onDismiss, variant = 'band' }: BannerProps) {
  if (variant === 'card') {
    // One line: title, a detail that truncates, the action, the close. Its real height is measured by the shell.
    return (
      <div className="page-inset pointer-events-none relative pr-[calc(var(--page-inset-right)+var(--body-gutter))] pb-3 pl-[calc(var(--web-navigation-width)+var(--body-gutter))] max-sm:pl-4 max-sm:pr-4">
        <div
          className="pointer-events-auto flex h-11 items-center gap-3 squircle-[12px] border-[0.5px] border-vibrant-divider bg-[color-mix(in_oklab,var(--systemPrimary)_8%,var(--pageBG))] py-1.5 pr-2 pl-4 text-primary shadow-glass"
          role="region"
          aria-label={title}
        >
          <p className="type-callout-emphasized shrink-0 whitespace-nowrap text-primary max-sm:truncate max-sm:shrink">{title}</p>
          <p className="min-w-0 flex-1 truncate type-callout text-secondary max-sm:hidden" title={detail}>{detail}</p>
          <div className="ml-auto shrink-0">{action}</div>
          {onDismiss && (
            <button
              className="grid size-7 shrink-0 place-items-center rounded-full text-tertiary hover:bg-quinary hover:text-primary"
              onClick={onDismiss}
              aria-label={translateUi('ui.dismiss')}
            >
              <MdClose size={16} />
            </button>
          )}
        </div>
      </div>
    );
  }
  return (
    <div
      className="relative z-(--z-web-chrome) flex min-h-[71px] items-center gap-4 bg-key-bg px-[30px] py-3 text-white max-sm:pr-4 max-sm:pl-5"
      role="region"
      aria-label={title}
    >
      <div className="min-w-0 flex-1">
        <p className="type-title-2-emphasized max-sm:type-[700_15px/20px]">{title}</p>
        <p className="mt-0.5 type-callout-medium opacity-90">{detail}</p>
      </div>
      <div className="shrink-0">{action}</div>
      {onDismiss && (
        <button
          className="-mr-3.5 grid size-7 place-items-center rounded-full text-white opacity-85 hover:bg-[#ffffff26] hover:opacity-100"
          onClick={onDismiss}
          aria-label={translateUi('ui.dismiss')}
        >
          <MdClose size={16} />
        </button>
      )}
    </div>
  );
}

export const bannerButtonClass =
  'inline-flex h-8 items-center whitespace-nowrap rounded-pill bg-white px-4 type-body-emphasized text-black hover:bg-[#ffffffe0]';

/** The card's action: the one accent on it, a filled key-coloured pill. */
export const bannerCardButtonClass =
  'inline-flex h-8 items-center whitespace-nowrap rounded-pill bg-key px-4 type-body-emphasized text-white hover:opacity-90';
