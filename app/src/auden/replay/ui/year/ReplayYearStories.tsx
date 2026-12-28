import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { revealAtMs, type ReplayYear, type YearSlide } from '../../year';
import { useProfile } from '@/auden/profile/store';
import { loadCovers } from '@/auden/share/art';
import { PosterAlert } from '@/auden/share/PosterAlert';
import { MdIosShare } from '@/components/icons/mobile';
import { AUDEN_REWIND } from '../../poster';
import { drawYearPoster, yearPosterCovers } from '../../yearPoster';
import { LiquidBackdrop, liquidStill } from './LiquidBackdrop';
import { YearCardBody } from './ReplayYearCards';
import { CardContext, tr, type CardCtx } from './ReplayYearParts';
import { useDocumentVisible, useLiveStory, useReducedMotion } from './storyHooks';
import { PLAIN, useYearColours, type CardColours } from './yearColours';
import './replayYear.css';

/** A card's hint arrow shows once the card has played: its last entrance is done, plus a beat. */
export function hintDelayOf(slideReveal: number): number {
  return slideReveal + 1_400;
}

/** A wheel gesture moves one card: a move needs silence before it, and a quiet spell after the last move. */
const GESTURE_QUIET_MS = 250;
const MOVE_GAP_MS = 700;

interface Props {
  year: ReplayYear;
  onClose: () => void;
}

/**
 * The Replay Year story: a full-window overlay with one card per scroll snap, over the liquid backdrop. Moves are
 * one card at a time (wheel, keys, the side arrows, the hint); nothing advances on its own.
 */
export function ReplayYearStories({ year, onClose }: Props) {
  const slides = year.slides;
  const count = slides.length;
  const [active, setActive] = useState(0);
  const [hint, setHint] = useState(false);
  const [sharing, setSharing] = useState(false);
  const share = useCallback(() => setSharing(true), []);
  const reduce = useReducedMotion();
  const visible = useDocumentVisible();
  const live = useLiveStory() && !sharing;
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const go = useCallback((to: number) => setActive(Math.min(Math.max(to, 0), count - 1)), [count]);
  const step = useCallback((delta: number) => setActive((cur) => Math.min(Math.max(cur + delta, 0), count - 1)), [count]);

  // Focus the story on open, and give focus back to whatever had it on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    rootRef.current?.focus();
    return () => before?.focus?.();
  }, []);

  // Keys: Esc closes; the arrows, PageUp/PageDown, Space and Home/End move one card at a time.
  useEffect(() => {
    // The picture's alert is over the story, and has the keys while it is up.
    if (sharing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      // The app's own shortcuts (volume on the up/down arrows, play on Space) listen on the window first and claim these
      // keys; this runs in the capture phase and keeps them to itself while the story is up.
      const handled = ['Escape', 'ArrowDown', 'ArrowRight', 'PageDown', 'ArrowUp', 'ArrowLeft', 'PageUp', ' ', 'Home', 'End'];
      if (handled.includes(event.key)) event.stopImmediatePropagation();
      switch (event.key) {
        case 'Escape':
          event.preventDefault();
          onClose();
          return;
        case 'ArrowDown':
        case 'ArrowRight':
        case 'PageDown':
          event.preventDefault();
          step(1);
          return;
        case 'ArrowUp':
        case 'ArrowLeft':
        case 'PageUp':
          event.preventDefault();
          step(-1);
          return;
        case ' ':
          event.preventDefault();
          step(event.shiftKey ? -1 : 1);
          return;
        case 'Home':
          event.preventDefault();
          go(0);
          return;
        case 'End':
          event.preventDefault();
          go(count - 1);
          return;
        default:
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [count, go, onClose, sharing, step]);

  // The wheel: one card per gesture, the page itself never scrolls. Needs a non-passive listener to cancel the scroll.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let lastEvent = -Infinity;
    let lastMove = -Infinity;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const now = performance.now();
      const quietBefore = now - lastEvent > GESTURE_QUIET_MS;
      lastEvent = now;
      if (Math.abs(event.deltaY) < 1) return;
      if (!quietBefore || now - lastMove < MOVE_GAP_MS) return;
      lastMove = now;
      step(event.deltaY > 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [step]);

  // Scroll-snap follows the active card. Touch and scrollbar drags settle onto a card and set it as active.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const top = active * el.clientHeight;
    if (Math.abs(el.scrollTop - top) < 1) return;
    if (typeof el.scrollTo === 'function') el.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    else el.scrollTop = top;
  }, [active, reduce]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let timer = 0;
    const settle = () => {
      const height = el.clientHeight || 1;
      const index = Math.min(Math.max(Math.round(el.scrollTop / height), 0), count - 1);
      if (index !== activeRef.current) setActive(index);
    };
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 140);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener('scroll', onScroll);
    };
  }, [count]);

  // The hint arrow waits for the card to have played, and is hidden on every move.
  const slide = slides[active] ?? slides[0];
  useEffect(() => {
    setHint(false);
    if (!slide) return;
    const timer = window.setTimeout(() => setHint(true), hintDelayOf(revealAtMs(slide)));
    return () => window.clearTimeout(timer);
  }, [active, slide]);

  // The colours stay the last card's until this one's are known, so the liquid flows from one to the other once.
  const coloursOf = useYearColours(year);
  const own = slide && coloursOf(slide);
  const lit = useRef<CardColours | undefined>(undefined);
  if (own) lit.current = own;
  const colours = lit.current ?? PLAIN;

  if (!slide) return null;

  const progress = (active + 1) / count;
  const accent = colours.accent;
  const last = active >= count - 1;

  return createPortal(
    <div
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={tr('summary_title', { v1: year.year })}
      data-hidden={visible ? 'false' : 'true'}
      data-reduce={reduce ? 'true' : 'false'}
      className="ry-story fixed inset-0 z-[calc(var(--z-modal)-1)] overflow-hidden bg-[#030304] text-white outline-none"
    >
      {/* The dark until the first card's picture has given its colours. */}
      {lit.current && <LiquidBackdrop glows={colours.glows} index={active} live={live} reduceMotion={reduce} className="absolute inset-0" />}

      <div ref={scrollerRef} className="absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {slides.map((s, index) => (
          <Card key={`${index}-${s}`} index={index} count={count} active={index === active} live={live && index === active} reduce={reduce} year={year} slide={s} colours={coloursOf(s) ?? PLAIN} onShare={share} />
        ))}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[3px] bg-white/12">
        <div className="h-full origin-left transition-transform duration-500 ease-out" style={{ background: accent, transform: `scaleX(${progress})`, transitionDuration: reduce ? '0ms' : undefined }} />
      </div>

      <IconButton label={tr('close')} onClick={onClose} className="absolute top-5 right-5 z-20">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </IconButton>

      <IconButton label={tr('share')} onClick={share} className="absolute top-5 right-17 z-20">
        <MdIosShare size={19} />
      </IconButton>

      <IconButton label={tr('previous')} disabled={active === 0} onClick={() => step(-1)} className="absolute top-1/2 left-4 z-20 -translate-y-1/2 max-[700px]:left-2">
        <Chevron direction="left" />
      </IconButton>
      <IconButton label={tr('next')} disabled={last} onClick={() => step(1)} className="absolute top-1/2 right-4 z-20 -translate-y-1/2 max-[700px]:right-2">
        <Chevron direction="right" />
      </IconButton>

      {hint && !last && (
        <button
          type="button"
          aria-label={tr('next')}
          onClick={() => step(1)}
          className="absolute bottom-5 left-1/2 z-20 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full bg-white/14 text-white hover:bg-white/22"
          style={{ animation: reduce ? undefined : 'ry-fade 600ms var(--spring-soft) both' } as CSSProperties}
        >
          <Chevron direction="down" />
        </button>
      )}

      {sharing && (
        <PosterAlert
          title={tr('share')}
          name={`${AUDEN_REWIND} ${year.year} ${active + 1}`}
          dark
          draw={async (canvas) => {
            const covers = await loadCovers(yearPosterCovers(year, slide), 800);
            drawYearPoster(canvas, year, slide, useProfile.getState().name.trim(), liquidStill(colours.glows, active), covers);
          }}
          onClose={() => setSharing(false)}
        />
      )}
    </div>,
    document.body,
  );
}

/** One card: the slide's body in the story column, with its context. */
function Card({ index, count, active, live, reduce, year, slide, colours, onShare }: {
  index: number;
  count: number;
  active: boolean;
  live: boolean;
  reduce: boolean;
  year: ReplayYear;
  slide: YearSlide;
  colours: CardColours;
  onShare: () => void;
}) {
  const ctx: CardCtx = useMemo(() => ({ year, active, live, reduce, accent: colours.accent, glows: colours.glows, onShare }), [year, active, live, reduce, colours, onShare]);
  return (
    <section
      role="group"
      aria-roledescription="slide"
      aria-label={`${index + 1} / ${count}`}
      data-active={active ? 'true' : 'false'}
      className="ry-card flex h-full w-full snap-start snap-always justify-center"
    >
      <CardContext.Provider value={ctx}>
        <div className="relative h-full w-full max-w-[460px]">
          <YearCardBody slide={slide} />
        </div>
      </CardContext.Provider>
    </section>
  );
}

function IconButton({ label, onClick, disabled = false, className, children }: { label: string; onClick: () => void; disabled?: boolean; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-10 w-10 items-center justify-center rounded-full text-white/85 transition-opacity hover:bg-white/12 hover:text-white disabled:opacity-25 ${className ?? ''}`}
    >
      {children}
    </button>
  );
}

function Chevron({ direction }: { direction: 'left' | 'right' | 'down' }) {
  const rotate = direction === 'left' ? 90 : direction === 'right' ? -90 : 0;
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${rotate}deg)` }}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
