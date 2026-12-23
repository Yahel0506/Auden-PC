import { useStoryPalettes } from './storyPalette';
import { X, Pause, Play, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LogoMark } from '@/components/icons/LogoMark';
import { storyHue, storyPages, type ReplayStoryPage } from '../../rows';
import type { ReplaySummary } from '../../summary';
import { useLiveStory, useReducedMotion } from '../year/storyHooks';
import '../year/replayYear.css';
import './stories.css';
import { StoryCard, ShareButton, u } from './StoryCards';
import { periodName, sr } from './storyText';

/** How long a card holds before moving on, unless it is held. As the phone's. */
export const PAGE_MILLIS = 14_000;
/** The share of the width that means "back": the left edge. As the phone's. */
export const BACK_ZONE = 0.32;
/** A press shorter than this is a tap; a longer one is a hold, which only stops the clock. */
const TAP_MS = 300;
/** The mesh's base hue; each card turns it by its own storyHue, as the phone turns the artwork's palette. */
const BASE_HUE = 215;

interface Props {
  summary: ReplaySummary;
  /** The page the story opens on (a hero card's own page); the first when absent or when it has no card. */
  start?: ReplayStoryPage;
  onClose: () => void;
  /** Shares the card on screen. The button is only drawn when this is given. */
  onShare?: (page: ReplayStoryPage) => void;
  /** Holds the clock while something is up in front of the story. */
  paused?: boolean;
}

/** The soft colour behind a card: three washes at the card's hue, lighter at the top where the headline sits. */
function meshOf(page: ReplayStoryPage, colors?: string[]): CSSProperties {
  if (colors) {
    return {
      background: [
        `radial-gradient(120% 70% at 18% 0%, color-mix(in srgb, ${colors[0]} 78%, transparent), transparent 62%)`,
        `radial-gradient(90% 60% at 92% 46%, color-mix(in srgb, ${colors[1]} 62%, transparent), transparent 62%)`,
        `radial-gradient(110% 62% at 28% 100%, color-mix(in srgb, ${colors[2]} 62%, transparent), transparent 66%)`,
        'linear-gradient(180deg, rgba(0,0,0,.45) 0%, rgba(0,0,0,.10) 35%, rgba(0,0,0,.34) 100%)',
      ].join(', '),
    };
  }
  const h = (BASE_HUE + storyHue(page)) % 360;
  return {
    background: [
      `radial-gradient(120% 70% at 18% 0%, hsl(${h} 72% 46% / .78), transparent 62%)`,
      `radial-gradient(90% 60% at 92% 46%, hsl(${(h + 42) % 360} 66% 40% / .62), transparent 62%)`,
      `radial-gradient(110% 62% at 28% 100%, hsl(${(h + 330) % 360} 70% 36% / .62), transparent 66%)`,
      'linear-gradient(180deg, rgba(0,0,0,.45) 0%, rgba(0,0,0,.10) 35%, rgba(0,0,0,.34) 100%)',
    ].join(', '),
  };
}

const STORY_KEYS = new Set(['Escape', 'ArrowRight', 'ArrowDown', 'PageDown', 'ArrowLeft', 'ArrowUp', 'PageUp', 'Home', 'End', ' ']);
const FOCUSABLE = 'button:not([disabled])';

/**
 * The week, month and all-time Replay as a run of cards in a portrait frame over the window, as the phone's story:
 * a sentence with the number in it, what it is about under it, and a clock of progress segments on top that moves
 * the story on. Click the right of the card to go on and the left to go back, hold to stop the clock; the arrow keys
 * move, Space pauses, Escape closes. The clock stops while the window is hidden or unfocused; under reduced motion
 * it does not run at all and the cards are moved by hand.
 */
export function ReplayStories({ summary, start, onClose, onShare, paused = false }: Props) {
  const pages = useMemo(() => storyPages(summary), [summary]);
  const count = pages.length;
  const [index, setIndex] = useState(() => Math.max(0, start ? pages.indexOf(start) : 0));
  const [held, setHeld] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const reduce = useReducedMotion();
  const live = useLiveStory();
  const rootRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ at: number; x: number; y: number } | null>(null);
  const indexRef = useRef(index);
  indexRef.current = index;

  const palettes = useStoryPalettes(summary, pages);
  const page = pages[Math.min(index, count - 1)] ?? 'INTRO';
  const running = live && !held && !userPaused && !paused && !reduce;

  const go = useCallback((to: number) => setIndex(Math.min(Math.max(to, 0), count - 1)), [count]);
  /** One card on, or back. On the last card going on closes the story, as a tap does on the phone. */
  const step = useCallback((forward: boolean) => {
    const cur = indexRef.current;
    if (forward && cur >= count - 1) onClose();
    else go(cur + (forward ? 1 : -1));
  }, [count, go, onClose]);

  // Focus the story on open, and give focus back to whatever had it on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    rootRef.current?.focus();
    return () => before?.focus?.();
  }, []);

  // The cards' own keys. Space is left to a focused button, whose job it is.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // The share sheet is over the story: the keys are its own.
      if (paused || event.altKey || event.ctrlKey || event.metaKey) return;
      // The app's shortcuts (volume on up and down, play on Space) also listen on the window and would claim these keys:
      // this runs first, in the capture phase, and keeps them to itself.
      if (STORY_KEYS.has(event.key)) event.stopImmediatePropagation();
      const onButton = event.target instanceof HTMLElement && event.target.closest('button') !== null;
      switch (event.key) {
        case 'Escape':
          event.preventDefault();
          onClose();
          return;
        case 'ArrowRight':
        case 'ArrowDown':
        case 'PageDown':
          event.preventDefault();
          go(indexRef.current + 1);
          return;
        case 'ArrowLeft':
        case 'ArrowUp':
        case 'PageUp':
          event.preventDefault();
          go(indexRef.current - 1);
          return;
        case 'Home':
          event.preventDefault();
          go(0);
          return;
        case 'End':
          event.preventDefault();
          go(count - 1);
          return;
        case ' ':
          if (onButton) return;
          event.preventDefault();
          setUserPaused((on) => !on);
          return;
        default:
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [count, go, onClose, paused]);

  // Focus stays inside the story: Tab wraps between its buttons.
  const trap = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const items = [...(rootRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (items.length === 0) {
      event.preventDefault();
      rootRef.current?.focus();
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const at = document.activeElement;
    if (event.shiftKey && (at === first || at === rootRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && at === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    press.current = { at: performance.now(), x: event.clientX, y: event.clientY };
    setHeld(true);
  };
  const release = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const down = press.current;
    press.current = null;
    setHeld(false);
    if (!down || cancelled) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8;
    if (moved || performance.now() - down.at >= TAP_MS) return;
    const box = event.currentTarget.getBoundingClientRect();
    step(event.clientX - box.left >= box.width * BACK_ZONE);
  };

  if (count === 0) return null;
  const label = periodName(summary);

  return createPortal(
    <div
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={sr('dialog', { label })}
      data-hidden={live ? 'false' : 'true'}
      data-reduce={reduce ? 'true' : 'false'}
      onKeyDown={trap}
      className="ry-story fixed inset-0 z-[calc(var(--z-modal)-1)] flex items-center justify-center overflow-hidden bg-[#030304] text-white outline-none"
    >
      <NavButton label={sr('previous')} disabled={index === 0} onClick={() => step(false)} className="mr-[clamp(8px,2vw,32px)]">
        <ChevronLeft size={22} strokeWidth={2.2} aria-hidden="true" />
      </NavButton>

      <div
        data-testid="story-frame"
        onPointerDown={onPointerDown}
        onPointerUp={(e) => release(e, false)}
        onPointerCancel={(e) => release(e, true)}
        onPointerLeave={(e) => press.current && release(e, true)}
        className="relative aspect-[9/16] flex-none cursor-pointer select-none overflow-hidden squircle-[28px] bg-[#17171A] shadow-[0_24px_80px_rgba(0,0,0,.6)] [container-type:size]"
        style={{ height: 'min(calc(100vh - 56px), calc((100vw - 192px) * 16 / 9))' }}
      >
        {pages.map((p) => (
          <div key={p} data-on={p === page ? 'true' : 'false'} className="rs-mesh absolute inset-0" style={meshOf(p, palettes[p])} aria-hidden="true" />
        ))}

        <section
          key={page}
          role="group"
          aria-roledescription="slide"
          aria-label={`${index + 1} / ${count}`}
          data-active="true"
          className="ry-card absolute inset-0 flex flex-col"
          style={{ padding: `${u(96)} ${u(20)} ${u(18)}` }}
        >
          <div className="flex min-h-0 flex-1 flex-col">
            <StoryCard page={page} summary={summary} canShare={!!onShare} />
          </div>
          {onShare && (
            <div className="flex flex-none justify-end" style={{ paddingTop: u(10) }}>
              <ShareButton onClick={() => onShare(page)} />
            </div>
          )}
        </section>

        <Chrome
          label={label}
          count={count}
          index={index}
          running={running}
          reduce={reduce}
          userPaused={userPaused}
          onTogglePause={() => setUserPaused((on) => !on)}
          onGo={go}
          onClose={onClose}
          onElapsed={() => step(true)}
        />
      </div>

      <NavButton label={sr('next')} disabled={index >= count - 1} onClick={() => step(true)} className="ml-[clamp(8px,2vw,32px)]">
        <ChevronRight size={22} strokeWidth={2.2} aria-hidden="true" />
      </NavButton>
    </div>,
    document.body,
  );
}

/** The furniture that stays while the cards change: the close and pause buttons, the progress segments and the title. */
function Chrome({ label, count, index, running, reduce, userPaused, onTogglePause, onGo, onClose, onElapsed }: {
  label: string;
  count: number;
  index: number;
  running: boolean;
  reduce: boolean;
  userPaused: boolean;
  onTogglePause: () => void;
  onGo: (to: number) => void;
  onClose: () => void;
  onElapsed: () => void;
}) {
  return (
    <div className="absolute inset-x-0 top-0 z-10" style={{ padding: `${u(10)} ${u(20)} 0` }}>
      <div className="flex justify-end" style={{ gap: u(4) }}>
        {!reduce && (
          <ChromeButton label={userPaused ? sr('resume') : sr('pause')} onClick={onTogglePause}>
            {userPaused ? <Play size={15} strokeWidth={2.4} fill="currentColor" aria-hidden="true" /> : <Pause size={15} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />}
          </ChromeButton>
        )}
        <ChromeButton label={sr('close')} onClick={onClose}>
          <X size={18} strokeWidth={2.4} aria-hidden="true" />
        </ChromeButton>
      </div>
      <div className="flex" style={{ gap: u(4), marginTop: u(6) }}>
        {Array.from({ length: count }, (_, i) => (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            aria-label={sr('go_to', { value: i + 1 })}
            onClick={() => onGo(i)}
            className="group/seg flex-1 cursor-pointer py-[6px] outline-none"
          >
            <span className="relative block overflow-hidden squircle-[2px] bg-white/28" style={{ height: 'max(2px, 0.7cqw)' }}>
              {i < index || (i === index && reduce) ? (
                <span className="absolute inset-0 bg-white" />
              ) : i === index ? (
                <span
                  className="rs-fill absolute inset-0 bg-white"
                  style={{ animationPlayState: running ? 'running' : 'paused', ['--rs-duration' as string]: `${PAGE_MILLIS}ms` }}
                  onAnimationEnd={(e) => e.target === e.currentTarget && onElapsed()}
                />
              ) : null}
            </span>
          </button>
        ))}
      </div>
      <div className="flex items-center" style={{ marginTop: u(8) }}>
        <p className="m-0 min-w-0 flex-1 truncate font-bold text-white" style={{ fontSize: u(17), lineHeight: 1.3 }}>{sr('title', { label })}</p>
        <LogoMark size={16} className="flex-none text-white/90" />
        <span className="flex-none font-bold text-white/90" style={{ marginLeft: u(7), fontSize: u(17) }}>Auden</span>
      </div>
    </div>
  );
}

function ChromeButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid place-items-center rounded-full text-white hover:bg-white/15"
      style={{ width: u(30), height: u(30), minWidth: 28, minHeight: 28 }}
    >
      {children}
    </button>
  );
}

function NavButton({ label, onClick, disabled, className, children }: { label: string; onClick: () => void; disabled: boolean; className: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex size-10 flex-none items-center justify-center rounded-full text-white/85 transition-opacity hover:bg-white/12 hover:text-white disabled:opacity-25 ${className}`}
    >
      {children}
    </button>
  );
}
