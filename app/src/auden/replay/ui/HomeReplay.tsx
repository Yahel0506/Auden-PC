import { useEffect, useRef } from 'react';
import drops from '@/assets/video/replay-drops.mp4?url';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PrefetchLink } from '@/components/PrefetchLink';
import { useReducedMotion } from '@/lib/reduceMotion';
import { useOnStage } from '@/lib/useOnStage';
import { isReplayYearSeason, replayYearOf } from '../year';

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
 * The travelling rim: each stretch's width, how much of the way round it shows, how bright, and which way it turns
 * (RIM_ARCS). Long and thin to short and thick over one another, and a fainter pair the other way.
 */
const RIM_ARCS = [
  { width: 1.4, span: 0.46, strength: 0.8, back: false },
  { width: 2.6, span: 0.3, strength: 0.9, back: false },
  { width: 4.2, span: 0.15, strength: 1, back: false },
  { width: 1.2, span: 0.34, strength: 0.55, back: true },
  { width: 2.2, span: 0.18, strength: 0.65, back: true },
];

const turn = (share: number) => `${(share * 360).toFixed(1)}deg`;

/** The glass edge: a bright arc of light goes round the card's rim, thin at its ends and thickest at its middle. */
function Rim() {
  return RIM_ARCS.map(({ width, span, strength, back }) => (
    <span key={`${width}${back}`} aria-hidden="true" className="replay-rim squircle-[26px]" style={{ padding: width }}>
      <span
        data-back={back ? '' : undefined}
        style={{
          background: `conic-gradient(from 90deg, transparent ${turn(0.25 - span / 2)}, rgb(255 255 255 / ${strength}) 90deg, transparent ${turn(0.25 + span / 2)})`,
        }}
      />
    </span>
  ));
}

/**
 * The year story's way in, at the top of Home while it is on offer (ReplayYearBanner.kt): the logo's drops, in the
 * phone's own looping clip, on black whatever the theme; the year in large type and REPLAY small above it. Opens the story.
 */
export function ReplayYearBanner({ year }: { year: number }) {
  const title = translateUi('replay.title');
  const card = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const still = useReducedMotion();
  const moving = useOnStage(card) && !still;
  useEffect(() => {
    if (moving) void video.current?.play()?.catch(() => undefined);
    else video.current?.pause();
  }, [moving]);
  return (
    <PrefetchLink
      to="/replay/year"
      aria-label={`${title} ${year}`}
      className="mx-(--body-gutter) block py-2 text-white transition-transform duration-200 ease-panel active:scale-[0.98]"
    >
      <div ref={card} data-moving={moving ? '' : undefined} className="@container relative isolate h-44 overflow-hidden squircle-[26px] bg-black">
        {/* A square as wide as the card, centred on it: the card is a window on its middle. */}
        <video
          ref={video}
          src={drops}
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          aria-hidden="true"
          tabIndex={-1}
          className="pointer-events-none absolute top-1/2 left-0 aspect-square w-full max-w-none -translate-y-1/2 object-cover"
        />
        <span aria-hidden="true" className="replay-edge squircle-[26px]" />
        <div className="absolute inset-0 flex translate-y-[19px] flex-col items-center justify-center">
          <span className="text-[15px] leading-5 font-black tracking-[2px]">REPLAY</span>
          <span className="translate-y-[-0.13em] leading-none font-black tracking-[-3px] [font-size:min(132px,35cqw)]">{year}</span>
        </div>
        <Rim />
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
