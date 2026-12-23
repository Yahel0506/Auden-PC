import { t as translateUi } from '@/auden/backup/ui/i18n';
import { SfArrowBack } from '@/components/icons/mobile';
import { useNavigate } from 'react-router';

const round = 'glass-round inline-grid flex-none place-items-center';
const base = `${round} lens-36 size-9`;

const variants = {
  default: 'text-primary',
  // Over hero artwork: the dark glass, so the chevron stays clear on a white picture or a black one.
  overlay: 'glass-dark [color:var(--hero-artist-icon,var(--artist-icon,#ffffff))]',
};

/** Pure frosted-glass circular icon button shared by hero overlay controls. */
export const overlayGlassButtonClass = `${base} ${variants.overlay}`;

/**
 * The chevron at the top of a detail page. It steps back through the history
 * it came from, and falls back to `fallback` when the page was opened directly
 * (an invite link, a fresh window) and there is nowhere to step back to.
 */
export function BackButton({
  className = '',
  fallback = '/home',
  label = translateUi('setup.back'),
  variant = 'default',
  small = false,
}: {
  className?: string;
  fallback?: string;
  label?: string;
  variant?: keyof typeof variants;
  /** Beside a settings page's title. */
  small?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className={`${small ? `${round} lens-28 size-7` : base} ${variants[variant]} ${className}`}
      aria-label={label}
      title={label}
      onClick={() => {
        const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (index > 0) navigate(-1);
        else navigate(fallback);
      }}
    >
      <SfArrowBack size={small ? 16 : 20} />
    </button>
  );
}
