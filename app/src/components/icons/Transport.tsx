// The player's icons, the phone's own (sharedUi drawables ic_player_* and BitChordIcons).

import { useState } from 'react';
import { prefersReducedMotion } from '@/lib/reduceMotion';
import { MdVolumeDown, MdVolumeOff, MdVolumeUp, type MobileIconProps } from './mobile';

export {
  BcLyricsQuote as LyricsIcon,
  BcLyricsQuoteFilled as LyricsActiveIcon,
  BcQueue as UpNextIcon,
  BcStar as StarIcon,
  BcStarFilled as StarFilledIcon,
} from './mobile';
import { BcRepeat, BcShuffle } from './mobile';

export type AnimatedIconProps = MobileIconProps & { pulse?: number };

const PLAY = 'M406.6,242.0 L699.6,433.1 A56,56 0 0 1 699.6,526.9 L406.6,718.0 A56,56 0 0 1 320.0,671.0 L320.0,289.0 A56,56 0 0 1 406.6,242.0 Z';
const PAUSE =
  'M325,240 L405,240 A40,40 0 0 1 445,280 L445,680 A40,40 0 0 1 405,720 L325,720 A40,40 0 0 1 285,680 L285,280 A40,40 0 0 1 325,240 Z M555,240 L635,240 A40,40 0 0 1 675,280 L675,680 A40,40 0 0 1 635,720 L555,720 A40,40 0 0 1 515,680 L515,280 A40,40 0 0 1 555,240 Z';
/** Next's two arrowheads: the trailing one and the leading one. */
const BACK = 'M144.5,207.9 L462.0,434.4 A56,56 0 0 1 462.0,525.6 L144.5,752.1 A56,56 0 0 1 55.9,706.5 L55.9,253.5 A56,56 0 0 1 144.5,207.9 Z';
const FRONT = 'M563.7,207.9 L881.3,434.4 A56,56 0 0 1 881.3,525.6 L563.7,752.1 A56,56 0 0 1 475.2,706.5 L475.2,253.5 A56,56 0 0 1 563.7,207.9 Z';

// The phone draws play and pause in the middle half of a 74 dp box; here the box
// is cropped to three quarters, for buttons that are smaller.
const GLYPH = '120 120 720 720';

function glyph(d: string) {
  return function PlayerIcon({ size = 24, ...props }: MobileIconProps) {
    return (
      <svg width={size} height={size} viewBox={GLYPH} fill="currentColor" aria-hidden="true" {...props}>
        <path d={d} />
      </svg>
    );
  };
}
export const PlayIcon = glyph(PLAY);
export const PauseIcon = glyph(PAUSE);

/** Play <-> Pause cross-blur morph inside the same grid cell. */
export function PlayPauseIcon({
  playing,
  size = 28,
  className = '',
}: {
  playing: boolean;
  size?: number;
  className?: string;
}) {
  const layer =
    '[grid-area:1/1] transition-[opacity,transform,filter] duration-340 ease-(--spring-soft) motion-reduce:transition-none';
  return (
    <span className={`inline-grid place-items-center ${className}`} aria-hidden="true">
      <PlayIcon
        size={size}
        className={`${layer} ${playing ? 'pointer-events-none scale-50 opacity-0 blur-[4px]' : 'scale-100 opacity-100 blur-none'}`}
      />
      <PauseIcon
        size={size}
        className={`${layer} ${playing ? 'scale-100 opacity-100 blur-none' : 'pointer-events-none scale-50 opacity-0 blur-[4px]'}`}
      />
    </span>
  );
}

/**
 * Next: when `pulse` changes the leading arrowhead shrinks away, the trailing
 * one takes its place and a new one grows behind it (the phone's PlayerSkipGlyph).
 * Once it has run the plain glyph comes back: left parked on their animated
 * transforms, the arrowheads stay on compositor layers that Chromium may keep
 * rasterised from a scaled-down frame, which reads as a blurred icon.
 */
export function ForwardIcon({ size = 24, pulse = 0, ...props }: AnimatedIconProps) {
  // The pulse whose run has finished (or that was already counted when this mounted).
  const [settled, setSettled] = useState(pulse);
  const animating = pulse !== settled && !prefersReducedMotion();
  const centred = { transformBox: 'fill-box', transformOrigin: 'center' } as const;
  return (
    <svg width={size} height={size} viewBox="0 0 960 960" fill="currentColor" aria-hidden="true" {...props}>
      {!animating ? (
        <path d={`${BACK} ${FRONT}`} />
      ) : (
        <g key={pulse} onAnimationEnd={(e) => e.animationName === 'skip-mid' && setSettled(pulse)}>
          <path className="animate-skip-out" style={centred} d={FRONT} />
          <path className="animate-skip-mid" d={BACK} />
          <path className="animate-skip-in" style={centred} d={BACK} />
        </g>
      )}
    </svg>
  );
}

/** Previous is Next's mirror image, as in the phone's drawable. */
export function BackwardIcon({ pulse = 0, ...props }: AnimatedIconProps) {
  return <ForwardIcon pulse={pulse} {...props} style={{ transform: 'scaleX(-1)', ...props.style }} />;
}

export function ShuffleIcon({ pulse: _pulse, ...props }: AnimatedIconProps) {
  return <BcShuffle {...props} />;
}
export function RepeatIcon({ pulse: _pulse, ...props }: AnimatedIconProps) {
  return <BcRepeat {...props} />;
}

/** The phone writes a "1" where the arrows were (PlayerQueue's QueueModePill). */
export function RepeatOneIcon({ size = 24, pulse: _pulse, ...props }: AnimatedIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <text x="12" y="12" textAnchor="middle" dominantBaseline="central" fontSize="17" fontWeight="700">
        1
      </text>
    </svg>
  );
}

/** The phone's volume glyphs: off, low and high. */
export function VolumeIcon({ level, ...props }: MobileIconProps & { level: number }) {
  if (level <= 0) return <MdVolumeOff {...props} />;
  return level < 0.5 ? <MdVolumeDown {...props} /> : <MdVolumeUp {...props} />;
}
