import { useLayoutEffect, useRef, useState } from 'react';
import { rubber } from './liquid/flexSpring';
import { LensDrop, type LensDropHandle } from './liquid/LensDrop';
import { LiquidLens } from './liquid/liquidLens';

/** The phone's lens grows by 24 x 16 on a control 32 tall; this one is 26. */
const K = 0.8;
const INSET = 2;

/**
 * A segmented choice: a grey track, and a raised piece that lifts into a drop of glass on its way to another, the names
 * bending through it. Held, it can be dragged along, and chooses where it is let go.
 */
export function SegmentedPills<T extends string>({
  label,
  value,
  options,
  onChange,
  wide = false,
}: {
  label: string;
  value: T;
  /** [count] is told after the name; one that is [disabled] is shown and not offered. */
  options: { value: T; label: string; count?: number; disabled?: boolean }[];
  onChange: (value: T) => void;
  /** As wide as what holds it, as in Settings. */
  wide?: boolean;
}) {
  const at = options.findIndex((o) => o.value === value);
  const box = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const drop = useRef<LensDropHandle>(null);
  const lens = useRef<LiquidLens | null>(null);
  const settled = useRef<number | null>(null);
  const press = useRef<{ x: number; dragging: boolean; over: number } | null>(null);
  const eatClick = useRef(false);
  const [over, setOver] = useState(-1);

  const segments = () => Array.from(box.current!.querySelectorAll<HTMLElement>('[role="radio"]'));
  const middle = (el: HTMLElement) => el.offsetLeft + el.offsetWidth / 2;
  const sizeOf = (el: HTMLElement) => ({ width: el.offsetWidth, height: box.current!.offsetHeight - 2 * INSET });

  useLayoutEffect(() => {
    lens.current = new LiquidLens(false, K, (pose, resting) => {
      const el = pill.current;
      if (el) {
        el.style.width = `${pose.width.toFixed(2)}px`;
        el.style.height = `${pose.height.toFixed(2)}px`;
        el.style.transform = `translate3d(${(pose.x - pose.width / 2).toFixed(2)}px, -50%, 0)`;
        el.style.opacity = (1 - pose.lift).toFixed(3);
      }
      drop.current?.show(pose, resting);
    });
    return () => lens.current?.stop();
  }, []);

  const rest = (animate: boolean) => {
    const el = segments()[at];
    if (el?.offsetWidth) lens.current!.moveTo(middle(el), sizeOf(el), 0.4, 0.85, animate);
  };
  useLayoutEffect(() => {
    if (at < 0) {
      settled.current = null;
      return;
    }
    const moved = settled.current !== null && settled.current !== at;
    settled.current = at;
    if (moved) lens.current!.lift();
    rest(moved);
    lens.current!.drop();
    const observer = new ResizeObserver(() => {
      const el = segments()[at];
      // Only for a change of its own size: the first report comes while the lens may be on its way.
      if (el && Math.abs(el.offsetWidth - width) > 0.5) {
        width = el.offsetWidth;
        rest(false);
      }
    });
    let width = segments()[at]?.offsetWidth ?? 0;
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [at, options.length]);

  const release = (choose: boolean) => {
    const held = press.current;
    press.current = null;
    setOver(-1);
    if (!held) return;
    lens.current!.drop();
    if (!held.dragging) return;
    if (choose && held.over !== at) {
      settled.current = null;
      onChange(options[held.over]!.value);
      const el = segments()[held.over]!;
      lens.current!.moveTo(middle(el), sizeOf(el), 0.4, 0.85);
      settled.current = held.over;
    } else rest(true);
  };

  return (
    <div
      ref={box}
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) => {
        // A radio group is one Tab stop; the arrows choose within it (and Home and End its ends).
        const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        const index = (next + options.length) % options.length;
        if (options[index]!.disabled) return;
        onChange(options[index]!.value);
        // By place, not by aria-checked: a choice kept in the address is only marked after the navigation.
        event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[index]?.focus();
      }}
      onPointerDown={(e) => {
        eatClick.current = false;
        if (e.button !== 0 || at < 0) return;
        const own = (e.target as HTMLElement).closest('[role="radio"]');
        if (own !== segments()[at]) return;
        press.current = { x: e.clientX, dragging: false, over: at };
        lens.current!.lift();
      }}
      onPointerMove={(e) => {
        const held = press.current;
        if (!held) return;
        const along = e.clientX - held.x;
        if (!held.dragging) {
          if (Math.abs(along) < 4) return;
          held.dragging = true;
          eatClick.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        const all = segments();
        const x = e.clientX - box.current!.getBoundingClientRect().left;
        const under = Math.max(0, all.findLastIndex((el) => x >= el.offsetLeft));
        if (!options[under]!.disabled) held.over = under;
        setOver(held.over);
        const free = middle(all[at]!) + along;
        const within = Math.min(middle(all.at(-1)!), Math.max(middle(all[0]!), free));
        lens.current!.moveTo(within + rubber(free - within), sizeOf(all[held.over]!), 0.2, 0.85);
      }}
      onPointerUp={() => release(true)}
      onPointerCancel={() => release(false)}
      onPointerLeave={() => {
        if (press.current && !press.current.dragging) release(false);
      }}
      onClickCapture={(e) => {
        // The end of a drag, not a click on the name under it.
        if (!eatClick.current) return;
        eatClick.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
      className={`relative ${wide ? 'grid w-full' : 'inline-grid flex-none'} auto-cols-fr touch-pan-y grid-flow-col rounded-pill bg-(--segmentTrack) p-0.5 select-none`}
    >
      {at >= 0 && <span ref={pill} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-0 rounded-pill bg-(--segmentPill)" />}
      {options.map((option, i) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            tabIndex={active ? 0 : -1}
            disabled={option.disabled}
            aria-checked={active}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => {
              // Space picks the option; without this the app's global Space (play/pause) takes it.
              if (e.key === ' ') {
                e.preventDefault();
                onChange(option.value);
              }
            }}
            className={`relative rounded-pill px-3 py-[5px] text-center text-[12px] leading-4 font-medium whitespace-nowrap text-primary transition-opacity duration-300 disabled:opacity-30 ${active || i === over ? '' : 'active:opacity-40'}`}
          >
            {option.label}
            {option.count !== undefined && <span className="ms-1.5 text-secondary tabular-nums">{option.count}</span>}
          </button>
        );
      })}
      <LensDrop ref={drop} kind="control" />
    </div>
  );
}
