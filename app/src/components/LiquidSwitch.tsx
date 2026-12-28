import { useEffect, useLayoutEffect, useRef } from 'react';
import { FlexSpring, rubber } from './liquid/flexSpring';
import { LensDrop, type LensDropHandle } from './liquid/LensDrop';
import { LiquidLens } from './liquid/liquidLens';
import { prefersReducedMotion } from '@/lib/reduceMotion';

/** The phone's own measures (IosSwitch), and the share of them a pointer needs. */
const TRACK = { width: 63, height: 28 };
const THUMB = { width: 37, height: 24 };
const FIRST = 20.5;
const LAST = 42.5;
const PACE = 0.3;
/** How far along a held pointer goes to turn it without letting go. */
const TURNS_AT = 25;
const COMPACT = 0.7;

interface LiquidSwitchProps {
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  /** Its accessible name, where no <label> wraps it. */
  label?: string;
  /** The phone's size, for the account panel. */
  large?: boolean;
}

/** A switch whose thumb lifts into a drop of glass while it is pressed or dragged, and for a moment after a click. */
export function LiquidSwitch({ checked, onChange, disabled = false, label, large = false }: LiquidSwitchProps) {
  const k = large ? 1 : COMPACT;
  const input = useRef<HTMLInputElement>(null);
  const wash = useRef<HTMLSpanElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const drop = useRef<LensDropHandle>(null);
  const press = useRef<{ x: number; zero: number; from: number; on: boolean; dragging: boolean } | null>(null);
  const eatClick = useRef(false);
  const lens = useRef<LiquidLens | null>(null);
  const now = useRef(checked);
  now.current = checked;

  useLayoutEffect(() => {
    lens.current = new LiquidLens(true, k, (pose, resting) => {
      const el = thumb.current;
      if (el) {
        el.style.width = `${pose.width.toFixed(2)}px`;
        el.style.height = `${pose.height.toFixed(2)}px`;
        el.style.transform = `translate3d(${(pose.x - pose.width / 2).toFixed(2)}px, -50%, 0)`;
        el.style.opacity = (1 - pose.lift).toFixed(3);
      }
      drop.current?.show(pose, resting);
    });
    return () => lens.current?.stop();
  }, [k]);

  const first = useRef(true);
  useLayoutEffect(() => {
    const go = lens.current!;
    if (!first.current && !press.current) {
      go.lift();
      go.drop();
    }
    if (!press.current?.dragging) go.moveTo((checked ? LAST : FIRST) * k, { width: THUMB.width * k, height: THUMB.height * k }, PACE, 1, !first.current);
  }, [checked, k]);

  // The colour comes in from the side the thumb leaves, with a soft front.
  const spring = useRef(new FlexSpring(Number(checked)));
  useEffect(() => {
    const el = wash.current;
    if (!el) return;
    const to = Number(checked);
    const paint = (on: number) => {
      const front = on * 160;
      el.style.background = on >= 0.999 ? 'var(--keyColor)' : on <= 0.001 ? 'none' : `linear-gradient(90deg, var(--keyColor) ${front - 60}%, transparent ${front}%)`;
    };
    if (first.current || prefersReducedMotion()) {
      first.current = false;
      spring.current.snap(to);
      paint(to);
      return;
    }
    let last = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      spring.current.advance((time - last) / 1000, to, checked ? 0.68 : 0.4, 1);
      last = time;
      if (spring.current.restsAt(to, 0.002)) spring.current.snap(to);
      else frame = requestAnimationFrame(step);
      paint(spring.current.value);
    });
    return () => cancelAnimationFrame(frame);
  }, [checked]);

  const release = () => {
    const held = press.current;
    press.current = null;
    if (!held) return;
    lens.current!.drop();
    if (held.dragging) lens.current!.moveTo((now.current ? LAST : FIRST) * k, { width: THUMB.width * k, height: THUMB.height * k }, PACE, 1);
  };

  return (
    <span
      className="relative inline-flex flex-none touch-none select-none items-center"
      style={{ width: TRACK.width * k, height: TRACK.height * k }}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        eatClick.current = false;
        press.current = { x: e.clientX, zero: e.clientX, from: checked ? LAST : FIRST, on: checked, dragging: false };
        lens.current!.lift();
      }}
      onPointerMove={(e) => {
        const held = press.current;
        if (!held) return;
        const along = e.clientX - held.x;
        if (!held.dragging && Math.abs(along) < 3) return;
        held.dragging = true;
        eatClick.current = true;
        const x = held.from + along / k;
        const within = Math.min(LAST, Math.max(FIRST, x));
        lens.current!.moveTo((within + rubber(x - within)) * k, { width: THUMB.width * k, height: THUMB.height * k }, PACE, 1);
        // Turned as it goes, without waiting for the pointer to let go.
        if (((e.clientX - held.zero) / k) * (held.on ? -1 : 1) > TURNS_AT) {
          held.on = !held.on;
          held.zero = e.clientX;
          onChange(held.on);
        }
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onClick={(e) => {
        // The keyboard and a <label>'s own text click the input itself: that is the change, and it goes on.
        if (e.target === input.current) return;
        // A press on the drawing. The pointer is captured here, so nothing else turns it into a change.
        e.preventDefault();
        if (eatClick.current) eatClick.current = false;
        else input.current?.click();
      }}
    >
      <input
        ref={input}
        type="checkbox"
        role="switch"
        aria-label={label}
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          if (!disabled) onChange(e.currentTarget.checked);
        }}
      />
      <span aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-pill bg-(--switchOff) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--keyColor)">
        <span ref={wash} className="absolute inset-0" />
      </span>
      <span ref={thumb} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-0 rounded-pill bg-white" />
      <LensDrop ref={drop} kind="thumb" />
    </span>
  );
}
