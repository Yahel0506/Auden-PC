import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useEffect, useRef, useState } from 'react';
import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { VolumeIcon } from '@/components/icons/Transport';
import { usePlayer } from '@/state/player';
import { nextVolumeFromWheel } from './wheelVolume';

/**
 * The speaker mutes; pointing at it (or wheeling over it, or the volume keys) raises the level in a bubble of its own
 * above it, so the buttons beside it stay where they are and can still be used.
 *
 * `--volume-lift` is how far the bubble's foot stands above the speaker's middle: set it where the speaker sits inside
 * something taller than itself.
 */
// The box reaches down to the speaker, so the pointer crosses to the bubble without leaving the control.
const riser = [
  'absolute bottom-1/2 left-1/2 z-10 -translate-x-1/2 cursor-default pb-(--volume-lift,26px)',
  'pointer-events-none invisible translate-y-2 transition-[translate,visibility] duration-200 ease-(--spring-soft) motion-reduce:transition-none',
  'data-open:pointer-events-auto data-open:visible data-open:translate-y-0',
].join(' ');

/** The level's track and thumb, filled to `--fill`; Karaoke's vocal slider wears it too. */
export const rangeLook = [
  '[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-[2px] [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--systemPrimary)_var(--fill),var(--systemQuaternary)_var(--fill))]',
  '[&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-[2px] [&::-moz-range-track]:bg-[linear-gradient(to_right,var(--systemPrimary)_var(--fill),var(--systemQuaternary)_var(--fill))]',
  '[&::-webkit-slider-thumb]:-mt-1 [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_0_2px_#0006]',
  '[&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-[0_0_2px_#0006]',
].join(' ');

/** How long the level stays after the pointer leaves the row, in case it's on its way to the bar. */
export const VOLUME_LEAVE_GRACE_MS = 450;

interface VolumeControlProps {
  open: boolean;
  onOpen: () => void;
  /** The speaker button's own styling, so it sits with the buttons around it. */
  className: string;
  iconSize?: number;
}

/**
 * Mouse-wheel volume over the control: React registers onWheel as a passive
 * listener, so preventDefault there would be ignored and the page would
 * scroll behind the pill — this native listener opts out with
 * { passive: false }. The page only stops scrolling while the wheel actually
 * changes the volume; at the limits it does nothing, because the player pill
 * sits outside the page's scroll area and wheeling over any part of it never
 * scrolls the page. Each step calls onOpen (it opens the bubble, so the level
 * shows while it moves), and reading the store via getState keeps the handler
 * free of stale volume/mute values — setVolume also clears mute, so scrolling
 * up while muted unmutes.
 */
function useVolumeWheel(onStep: () => void) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const state = usePlayer.getState();
      const volume = state.mirror ? state.mirrorVolume : state.volume;
      const setVolume = state.setVolume;
      const next = nextVolumeFromWheel(volume, e.deltaY);
      if (next === volume) return;
      e.preventDefault();
      onStep();
      setVolume(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onStep]);
  return ref;
}

export function VolumeControl({ open, onOpen, className, iconSize = 20 }: VolumeControlProps) {
  const volume = usePlayer((s) => s.volume);
  const mirror = usePlayer((s) => s.mirror);
  const mirrorVolume = usePlayer((s) => s.mirrorVolume);
  const muted = usePlayer((s) => s.muted);
  const exclusiveActive = usePlayer((s) => Boolean(s.exclusiveState?.active));
  const setVolume = usePlayer((s) => s.setVolume);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const effectiveMuted = mirror ? mirrorVolume === 0 : muted;
  const level = mirror ? mirrorVolume : muted ? 0 : exclusiveActive ? 1 : volume;
  const wheelRef = useVolumeWheel(onOpen);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!dragging) return;
    const stop = () => setDragging(false);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [dragging]);

  return (
    <span ref={wheelRef} className="relative inline-grid">
      <div
        className={riser}
        data-open={open || undefined}
        // The bar behind opens the full screen when it is clicked; the bubble is not the bar.
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        // Pressing its edge must not take the focus off the level: losing it closes the bubble.
        onMouseDown={(e) => {
          if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
        }}
      >
        <div className="glass-menu group/volhit relative flex h-36 w-10 justify-center rounded-[20px] py-4 [--glass-r:20px]" data-dragging={dragging || undefined}>
          <GlassRim />
          <div
            className="relative h-full w-1 overflow-hidden rounded-pill bg-quaternary transition-[width] duration-120 ease-in group-hover/volhit:w-2 group-data-dragging/volhit:w-2"
            aria-hidden="true"
          >
            <div
              className="size-full origin-bottom bg-secondary transition-[background-color] duration-120 ease-in group-hover/volhit:bg-primary group-data-dragging/volhit:bg-primary"
              style={{ transform: `scaleY(${level})` }}
            />
          </div>
          {/* Physical sides: with a vertical writing mode, inset-x and inset-y trade places. */}
          <input
            className={`absolute top-4 left-0 m-0 h-[calc(100%-32px)] w-full opacity-0 [direction:rtl] [writing-mode:vertical-lr] ${exclusiveActive ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            type="range"
            aria-orientation="vertical"
            min={0}
            max={1}
            step={0.01}
            value={level}
            disabled={exclusiveActive}
            title={exclusiveActive ? translateUi('ui.wasapi_exclusive_pass_through_adjust_vol') : undefined}
            aria-label={translateUi('ui.volume')}
            tabIndex={open ? 0 : -1}
            onPointerDown={() => {
              if (!exclusiveActive) setDragging(true);
            }}
            onChange={(e) => {
              if (!exclusiveActive) setVolume(Number(e.currentTarget.value));
            }}
          />
        </div>
      </div>
      <button
        className={className}
        aria-label={effectiveMuted ? translateUi('ui.unmute') : translateUi('ui.mute')}
        aria-pressed={effectiveMuted}
        onClick={toggleMute}
        onPointerEnter={onOpen}
        onFocus={onOpen}
      >
        <VolumeIcon level={level} size={iconSize} />
      </button>
    </span>
  );
}
