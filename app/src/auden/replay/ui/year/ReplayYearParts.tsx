import type { Rgb } from '@/lib/meshPalette';
import { SfGraphicEq } from '@/components/icons/mobile';
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { sizedArtwork } from '@/lib/artwork';
import { countAt } from './yearMath';
import type { ReplayYear } from '../../year';

/** A translation under the story's namespace: `replay_year.<name>`, the phone's string names without their prefix. */
export function tr(key: string, values?: Record<string, string | number>): string {
  return translateUi(`replay_year.${key}`, values);
}

/** What every card needs of the story: its look, whether it is at rest and live, and the listener's data. */
export interface CardCtx {
  year: ReplayYear;
  /** The card is the one at rest. */
  active: boolean;
  /** At rest, and the story is live: count-ups run only then. */
  live: boolean;
  reduce: boolean;
  /** The liquid's two lights, from the card's picture. */
  glows: readonly [Rgb, Rgb];
  /** The card's highlight colour, from its picture too. */
  accent: string;
  /** Opens this card as a picture to send. */
  onShare: () => void;
}

export const CardContext = createContext<CardCtx | null>(null);

export function useCard(): CardCtx {
  const ctx = useContext(CardContext);
  if (!ctx) throw new Error('A story card renders inside ReplayYearStories');
  return ctx;
}

/** The style variables an entrance reads: when it starts, how long it takes, and how far it rises. */
export function timing(at: number, dur = 750, y = 16, scale = 1): CSSProperties {
  return { '--ry-at': `${Math.round(at)}ms`, '--ry-dur': `${dur}ms`, '--ry-y': `${y}px`, '--ry-s': String(scale) } as CSSProperties;
}

/** A piece of a card that arrives at [at] ms after the card comes to rest. */
export function Appear({ at, dur, y, scale, className = '', children, as: Tag = 'div' }: {
  at: number;
  dur?: number;
  y?: number;
  scale?: number;
  className?: string;
  children?: ReactNode;
  as?: 'div' | 'span' | 'p';
}) {
  return (
    <Tag className={`ry-a ${className}`.trim()} style={timing(at, dur, y, scale)}>
      {children}
    </Tag>
  );
}

/** A number that runs up to [target] from [start] ms over [duration]: written straight to the node, with rAF, only while live. */
export function CountUp({ target, start, duration, format, className, style }: {
  target: number;
  start: number;
  duration: number;
  format: (n: number) => string;
  className?: string;
  style?: CSSProperties;
}) {
  const { live, reduce } = useCard();
  const ref = useRef<HTMLSpanElement>(null);
  // The first paint: the figure itself under reduced motion, or the start of the count.
  const [first] = useState(() => format(reduce ? target : 0));
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (reduce) {
      node.textContent = format(target);
      return;
    }
    if (!live) {
      node.textContent = format(0);
      return;
    }
    let frame = 0;
    const began = performance.now();
    let shown = -1;
    const tick = (now: number) => {
      const elapsed = now - began - start;
      const value = countAt(target, Math.max(elapsed, 0), 0, duration);
      if (value !== shown) {
        shown = value;
        node.textContent = format(value);
      }
      if (elapsed < duration) frame = requestAnimationFrame(tick);
      else node.textContent = format(target);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // The run is keyed by what it counts to and when; the formatter is the same for a card.
  }, [target, start, duration, live, reduce]);
  return (
    <span ref={ref} className={className} style={style}>
      {first}
    </span>
  );
}

/** A card's content in the middle of the window, one column. */
export function Stage({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex h-full w-full flex-col items-center justify-center gap-0 px-7 text-center ${className}`.trim()}>{children}</div>;
}

/** The small line that sets a card up. */
export function Kicker({ at, children, color }: { at: number; children: ReactNode; color?: string }) {
  return (
    <Appear at={at} className="text-[19px] leading-[25px] font-semibold text-white/90" >
      <span style={color ? { color } : undefined}>{children}</span>
    </Appear>
  );
}

/** The quieter line under the thing. */
export function Detail({ at, children, color }: { at: number; children: ReactNode; color?: string }) {
  return (
    <Appear at={at} className="text-[17px] leading-[23px] font-medium text-white/75">
      <span style={color ? { color } : undefined}>{children}</span>
    </Appear>
  );
}

/** Figures and names: the heavy display type of the story. */
export const DISPLAY_CLASS = 'font-bold tracking-[-0.02em] leading-[1.02] text-white';

/** A sentence that comes in a word at a time. */
export function Words({ text, at, stagger = 70, className = '', color }: { text: string; at: number; stagger?: number; className?: string; color?: string }) {
  const words = text.split(' ').filter(Boolean);
  return (
    <div className={`flex flex-wrap justify-center gap-x-[0.24em] ${className}`.trim()} style={color ? { color } : undefined}>
      {words.map((word, i) => (
        <Appear key={`${i}-${word}`} at={at + i * stagger} y={14} className="inline-block">
          {word}
        </Appear>
      ))}
    </div>
  );
}

/** A picture or a stand-in for one: the artwork when there is one, a waveform glyph (as mobile) when not. */
export function Cover({ url, size, round = 'rounded-[8px]', className = '', alt = '' }: {
  url: string | null | undefined;
  label: string;
  size: number;
  round?: string;
  className?: string;
  alt?: string;
}) {
  const [broken, setBroken] = useState(false);
  const style: CSSProperties = { width: size, height: size, minWidth: size };
  if (!url || broken) {
    return (
      <div aria-hidden={alt ? undefined : true} className={`flex items-center justify-center bg-white/10 text-white/70 ${round} ${className}`.trim()} style={style}>
        <SfGraphicEq size={Math.round(size * 0.4)} />
      </div>
    );
  }
  return (
    <img
      src={sizedArtwork(url, size)}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setBroken(true)}
      className={`object-cover ${round} ${className}`.trim()}
      style={style}
    />
  );
}
