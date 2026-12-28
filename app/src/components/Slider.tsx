import { useLayoutEffect, useRef } from 'react';
import { rubber, RUBBER_LIMIT } from './liquid/flexSpring';
import { LensDrop, type LensDropHandle } from './liquid/LensDrop';
import { LiquidLens } from './liquid/liquidLens';

/** The phone's (LiquidSlider.kt), at the share of its size a pointer needs. */
const K = 0.7;
const THUMB = { width: 37 * K, height: 24 * K };
const THICK = 4;
/** The thumb goes with the end of the track, which both moves along and grows. */
const GOES = 1.135;

/**
 * A thin track in the page's ink and a thumb that lifts into a drop of glass while it is held. Pulled past an end the
 * track gives a little. A native range underneath serves the pointer, keys and readers.
 */
export function Slider({ min, max, step = 1, value, onChange, label, valueText }: { min: number; max: number; step?: number; value: number; onChange: (value: number) => void; label: string; valueText?: string }) {
  const fraction = Math.min(1, Math.max(0, (value - min) / (max - min)));
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const drop = useRef<LensDropHandle>(null);
  const lens = useRef<LiquidLens | null>(null);
  const width = useRef(0);
  const held = useRef<{ x: number; from: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const given = useRef(value);
  given.current = value;
  const place = (at: number) => THUMB.width / 2 + (width.current - THUMB.width) * at;

  useLayoutEffect(() => {
    lens.current = new LiquidLens(true, K, (pose, resting) => {
      const whole = width.current;
      const within = Math.min(whole - THUMB.width / 2, Math.max(THUMB.width / 2, pose.x));
      const past = Math.min(RUBBER_LIMIT, Math.max(-RUBBER_LIMIT, (pose.x - within) / GOES));
      // Past an end: longer by 0.73 of it, gone along by 0.77, and a third as thick.
      const long = whole + 0.73 * Math.abs(past);
      const left = (whole - long) / 2 + 0.77 * past;
      const share = (within - THUMB.width / 2) / Math.max(1, whole - THUMB.width);
      const lead = (THUMB.width / 2) * Math.min(1, Math.min(share, 1 - share) / 0.02);
      if (track.current) {
        track.current.style.transform = `translate(${left.toFixed(2)}px, -50%)`;
        track.current.style.width = `${long.toFixed(2)}px`;
        track.current.style.height = `${(THICK * (1 - (2 / 3) * (Math.abs(past) / RUBBER_LIMIT))).toFixed(2)}px`;
      }
      if (fill.current) fill.current.style.width = `${Math.max(0, lead + share * (long - 2 * lead)).toFixed(2)}px`;
      if (thumb.current) {
        thumb.current.style.width = `${pose.width.toFixed(2)}px`;
        thumb.current.style.height = `${pose.height.toFixed(2)}px`;
        thumb.current.style.transform = `translate3d(${(pose.x - pose.width / 2).toFixed(2)}px, -50%, 0)`;
        thumb.current.style.opacity = (1 - pose.lift).toFixed(3);
      }
      drop.current?.show(pose, resting);
    });
    return () => lens.current?.stop();
  }, []);

  const at = useRef(fraction);
  at.current = fraction;
  useLayoutEffect(() => {
    const measured = () => {
      const now = box.current?.offsetWidth ?? 0;
      if (now === width.current) return;
      width.current = now;
      lens.current!.moveTo(place(at.current), THUMB, 0.4, 0.8, false);
    };
    measured();
    const observer = new ResizeObserver(measured);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!held.current) lens.current!.moveTo(place(fraction), THUMB, 0.4, 0.8);
  }, [fraction]);

  const follow = (clientX: number) => {
    const x = held.current!.from + clientX - held.current!.x;
    const within = Math.min(place(1), Math.max(place(0), x));
    lens.current!.moveTo(within + rubber(x - within) * GOES, THUMB, 0.4, 1);
    const free = min + ((within - place(0)) / Math.max(1, place(1) - place(0))) * (max - min);
    // On a step, and without the tail a sum of decimals leaves.
    const next = Number(Math.min(max, min + Math.round((free - min) / step) * step).toFixed(6));
    if (next !== given.current) onChange((given.current = next));
  };
  const release = () => {
    if (!held.current) return;
    held.current = null;
    lens.current!.drop();
    lens.current!.moveTo(place(at.current), THUMB, 0.4, 0.8);
  };

  return (
    <div
      ref={box}
      className="relative h-6 w-full touch-pan-y"
      // The pointer is this one's, so that it can go past an end; the range keeps the focus, the keys and the readers.
      onMouseDown={(e) => {
        e.preventDefault();
        input.current!.focus({ preventScroll: true });
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const x = e.clientX - box.current!.getBoundingClientRect().left;
        const here = place(at.current);
        const onThumb = Math.abs(x - here) <= THUMB.width / 2;
        held.current = { x: e.clientX, from: onThumb ? here : x };
        lens.current!.lift();
        if (!onThumb) follow(e.clientX);
      }}
      onPointerMove={(e) => {
        if (held.current) follow(e.clientX);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div aria-hidden="true">
        <span ref={track} className="absolute top-1/2 left-0 overflow-hidden rounded-pill bg-(--set-line,var(--systemQuaternary))">
          <span ref={fill} className="absolute inset-y-0 left-0 rounded-pill bg-(--set-ink,var(--systemPrimary))" />
        </span>
        <span ref={thumb} className="absolute top-1/2 left-0 rounded-pill bg-white shadow-[0_1px_4px_rgb(0_0_0/0.25)]" />
        <LensDrop ref={drop} kind="thumb" />
      </div>
      <input
        ref={input}
        type="range"
        className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={valueText}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
    </div>
  );
}
