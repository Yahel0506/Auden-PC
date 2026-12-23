import markSvg from '@/assets/auden-logo-mark.svg?raw';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PrefetchLink } from '@/components/PrefetchLink';
import { isReplayYearSeason, replayYearOf } from '../year';

/** The Auden mark's outline: the drop the Replay banner is drawn from. */
const DROP = /<path[^>]*\sd="([^"]+)"/.exec(markSvg)?.[1] ?? '';
const SEASON_KEY = 'auden:replay-season';

/**
 * Whether the year story is on offer: 1 to 31 December. For screenshots the season can be forced with `?replay=season`
 * or the `auden:replay-season` key in localStorage set to `on`.
 */
export function replaySeasonOn(now: Date, search: string): boolean {
  if (isReplayYearSeason(now)) return true;
  if (new URLSearchParams(search).get('replay') === 'season') return true;
  try {
    return globalThis.localStorage?.getItem(SEASON_KEY) === 'on';
  } catch {
    return false;
  }
}

/** The year the banner speaks of: the year ending in December, else this year (when forced). */
export const replaySeasonYear = (now: Date): number => replayYearOf(now) ?? now.getFullYear();

/**
 * The drops, drawn as a still: three copies of the mark's outline in the logo's colours, on black, with the largest
 * turned about. Gradients only, no filters, so it costs one paint.
 */
function Drops() {
  return (
    <svg viewBox="0 0 800 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="absolute inset-0 h-full w-full" focusable="false">
      <defs>
        <radialGradient id="replay-drop-a" cx="40%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#8fe9ff" />
          <stop offset="55%" stopColor="#3b6cff" />
          <stop offset="100%" stopColor="#14124a" />
        </radialGradient>
        <radialGradient id="replay-drop-b" cx="60%" cy="25%" r="80%">
          <stop offset="0%" stopColor="#ffb3f0" />
          <stop offset="50%" stopColor="#a33cff" />
          <stop offset="100%" stopColor="#1b0a33" />
        </radialGradient>
        <radialGradient id="replay-drop-c" cx="50%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#c9ffe6" />
          <stop offset="60%" stopColor="#1fb8a0" />
          <stop offset="100%" stopColor="#06201c" />
        </radialGradient>
      </defs>
      <rect width="800" height="200" fill="#000" />
      {/* The mark is 1261 by 1435 units; each copy is centred on its own point. */}
      <path d={DROP} fill="url(#replay-drop-a)" opacity="0.92" transform="translate(120 96) scale(0.105) translate(-630 -717)" />
      <path d={DROP} fill="url(#replay-drop-b)" opacity="0.9" transform="translate(420 118) rotate(180) scale(0.15) translate(-630 -717)" />
      <path d={DROP} fill="url(#replay-drop-c)" opacity="0.85" transform="translate(680 60) scale(0.085) translate(-630 -717)" />
    </svg>
  );
}

/**
 * The year story's way in, at the top of Home while it is on offer: the drops on black whatever the theme, the year in
 * large type, and REPLAY small above it. Opens the story.
 */
export function ReplayYearBanner({ year }: { year: number }) {
  const title = translateUi('replay.title');
  return (
    <PrefetchLink
      to="/replay/year"
      aria-label={`${title} ${year}`}
      className="@container relative mx-(--body-gutter) mt-6 block h-[200px] overflow-hidden squircle-[26px] bg-black text-white transition-transform duration-150 hover:brightness-110 active:scale-[0.985]"
    >
      <Drops />
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[15px] font-black tracking-[2px]">{title.toLocaleUpperCase()}</span>
        <span className="font-black leading-none tracking-[-3px] [font-size:min(132px,34cqw)]">{year}</span>
      </div>
    </PrefetchLink>
  );
}

/** Outside the season: the Replay as a small plain chip in the Home header row. */
export function ReplayChip() {
  return (
    <PrefetchLink to="/replay" className="inline-flex h-8 items-center rounded-pill bg-quaternary px-3.5 type-callout-emphasized text-primary transition-[background-color] hover:bg-quinary">
      {translateUi('replay.title')}
    </PrefetchLink>
  );
}
