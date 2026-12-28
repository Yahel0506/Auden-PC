import { party, useParty } from '@/party/listenTogether';
import { RepeatOneIcon } from '@/components/icons/Transport';
import { BcAutomix, BcInfinity, BcRepeat, BcShuffle, MdClose, MdDragHandle, MdGraphicEq, MdMoreHoriz, MdPlaylistPlay, SfAddToPlaylist, SfChevronRight, SfPlay, SfPlayNext, SfTrash } from '@/components/icons/mobile';
import type { MoodId } from '@/auden/autoplay/mood';
import { useMoods } from '@/auden/autoplay/moodStore';
import { useConnect } from '@/auden/connect/store';
import { newPlaylist } from '@/auden/playlists/actions';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Menu, MenuHeader, MenuItem, MenuSeparator } from '@/components/Menu';
import { useBitPerfectBypass } from '@/desktop';
import { Artwork } from '@/components/music/Artwork';
import { formatDuration } from '@/components/music/links';
import { autoplaySectionStart, upcomingUserQueueIndices, type QueueEntry } from '@/playback/queue/timeline';
import { useTurnOnAutomix } from '@/shell/AutomixWarning';
import { chooseMood, CROSSFADE_CHOICES, usePlayer } from '@/state/player';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { prefersReducedMotion } from '@/lib/reduceMotion';

// Flat, as every button of the player.
const circleButton =
  'grid size-8 flex-none place-items-center rounded-full bg-quinary text-primary transition-[background-color] duration-100 ease-in hover:bg-quaternary';
const list = 'flex flex-col';

/** How far from the list's top or bottom a drag starts scrolling it, and how fast. */
const EDGE_PX = 40;
const EDGE_PX_PER_SEC = 340;
const HISTORY_MAX = 25;

const reducedMotion = () => prefersReducedMotion();

/** The row fades out to the side, then the list closes over it; at once with reduced motion. */
function leaveThen(row: HTMLElement | null, done: () => void) {
  if (!row || typeof row.animate !== 'function' || reducedMotion()) return done();
  row.style.contentVisibility = 'visible';
  const out = row.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(24px)' }], { duration: 180, easing: 'ease-in-out', fill: 'forwards' });
  out.onfinish = () => {
    row.style.overflow = 'hidden';
    const close = row.animate([{ height: `${row.offsetHeight}px` }, { height: '0px' }], { duration: 200, easing: 'ease-in-out', fill: 'forwards' });
    close.onfinish = done;
  };
}

/** Moves the focus to the row [step] away, across sections. */
function focusRow(from: HTMLElement, step: number) {
  const rows = [...(from.closest('[data-queue-root]')?.querySelectorAll<HTMLElement>('[data-queue-row]') ?? [])];
  rows[rows.indexOf(from) + step]?.focus();
}

const rowAction = 'grid size-7 flex-none place-items-center rounded-full text-secondary hover:bg-quinary hover:text-primary';

/** A row: 55px, [art 44px] [title] [time, or the actions under the pointer]; a key-colour line where a drag would drop. */
function Row({
  entry,
  at,
  history,
  onDragStart,
  onDragEnd,
  onDropAt,
  dragging,
}: {
  entry: QueueEntry;
  at: number;
  /** A row already played: it can only be jumped to. */
  history?: boolean;
  onDragStart: (at: number) => void;
  onDragEnd: () => void;
  onDropAt: (at: number) => void;
  dragging: boolean;
}) {
  const { jumpTo, removeAt, playNext, move } = usePlayer.getState();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const close = useCallback(() => setAnchor(null), []);
  const { track, entryId } = entry;

  const remove = () => leaveThen(ref.current, () => removeAt(at));
  const toNext = () => {
    removeAt(at, true);
    playNext([track], entry.source);
  };
  const moveBy = (step: number) => {
    move(at, at + step);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-entry="${entryId}"]`)?.focus());
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLLIElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const step = e.key === 'ArrowDown' ? 1 : -1;
      if (e.altKey && !history) moveBy(step);
      else focusRow(e.currentTarget, step);
    } else if (e.key === 'Enter') jumpTo(at);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !history) {
      focusRow(e.currentTarget, 1);
      remove();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <li
      ref={ref}
      tabIndex={0}
      data-queue-row
      data-entry={entryId}
      className={`group/row relative grid h-[55px] grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-row px-2.5 [contain:layout_style] [content-visibility:auto] [contain-intrinsic-size:auto_55px] hover:bg-quinary data-dragging:opacity-40 data-over:before:absolute data-over:before:inset-x-2.5 data-over:before:-top-px data-over:before:border-t-2 data-over:before:border-t-key${history ? ' opacity-60' : ''}`}
      data-over={over || undefined}
      data-dragging={dragging || undefined}
      draggable={!history}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStart(at);
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        if (history) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDropAt(at);
      }}
      onDoubleClick={() => jumpTo(at)}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        setPoint({ x: e.clientX, y: e.clientY });
        setAnchor(e.currentTarget);
      }}
    >
      <div className="relative size-11">
        <Artwork src={track.thumbnail} displayWidth={44} radius="6px" />
        {!history && (
          <span className="absolute inset-0 hidden cursor-grab place-items-center rounded-[6px] bg-black/45 text-white group-hover/row:grid" aria-hidden="true">
            <MdDragHandle size={18} />
          </span>
        )}
      </div>
      <button className="flex min-w-0 flex-col text-start" onClick={() => jumpTo(at)} aria-label={translateUi('pc.play_title', { title: track.title })}>
        <span className="truncate type-body text-primary">{track.title}</span>
        <span className="truncate type-body text-secondary">{track.artists.map((a) => a.name).join(', ')}</span>
      </button>
      <div className="relative flex min-w-10 items-center justify-end">
        <span className="type-body tabular-nums text-secondary group-focus-within/row:invisible group-hover/row:invisible group-has-[[data-open]]/row:invisible">{formatDuration(track.durationSec)}</span>
        {/* Over the time, so nothing shifts; reachable by Tab, seen under the pointer. */}
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center gap-0.5 opacity-0 group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 group-has-[[data-open]]/row:pointer-events-auto group-has-[[data-open]]/row:opacity-100">
          {!history && (
            <>
              <button className={rowAction} aria-label={translateUi('up_next.play_next')} title={translateUi('up_next.play_next')} onClick={toNext}>
                <MdPlaylistPlay size={16} />
              </button>
              <button className={rowAction} aria-label={translateUi('pc.remove_title', { title: track.title })} title={translateUi('up_next.remove')} onClick={remove}>
                <MdClose size={15} />
              </button>
            </>
          )}
          <button
            className={`${rowAction} data-open:bg-quinary`}
            aria-label={translateUi('pc.more_options_for', { title: track.title })}
            aria-haspopup="menu"
            data-open={anchor !== null || undefined}
            onClick={(e) => (setPoint(null), setAnchor(anchor ? null : e.currentTarget))}
          >
            <MdMoreHoriz size={16} />
          </button>
        </div>
      </div>
      {anchor && (
        <Menu key={point ? `${point.x},${point.y}` : 'button'} anchor={anchor} at={point} onClose={close} label={track.title}>
          <MenuItem icon={<SfPlay size={16} />} onSelect={() => (close(), jumpTo(at))}>{translateUi('up_next.play_now')}</MenuItem>
          {history ? (
            <MenuItem icon={<SfPlayNext size={16} />} onSelect={() => (close(), playNext([track], entry.source))}>{translateUi('up_next.play_next')}</MenuItem>
          ) : (
            <>
              <MenuItem icon={<SfPlayNext size={16} />} onSelect={() => (close(), toNext())}>{translateUi('up_next.play_next')}</MenuItem>
              <MenuSeparator />
              <MenuItem destructive icon={<SfTrash size={16} />} onSelect={() => (close(), remove())}>
                {translateUi('up_next.remove')}
              </MenuItem>
            </>
          )}
        </Menu>
      )}
    </li>
  );
}

/** One of the four mode pills over the queue. */
function Mode({ label, on, disabled, panel, delay, onClick, children }: { label: string; on: boolean; disabled?: boolean; panel: boolean; delay: number; onClick: () => void; children: ReactNode }) {
  const look = panel
    ? on
      ? 'bg-key text-white'
      : 'bg-quinary text-primary hover:bg-quaternary'
    : on
      ? 'bg-white/55 text-black/62'
      : 'bg-white/12 text-white/90 hover:bg-white/20';
  return (
    <button
      type="button"
      className={`grid h-[38px] flex-1 animate-mode-in place-items-center rounded-pill transition-[background-color,color] duration-150 disabled:opacity-40 motion-reduce:animate-none ${look}`}
      style={{ animationDelay: `${delay}ms` }}
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const sectionTitle = 'mx-2.5 mt-[18px] mb-0.5 flex items-center gap-1.5 type-callout-emphasized';

/** AutoPlay on the device that is playing, when it isn't this one and says it. */
const useRemoteAuto = () => {
  const mirror = usePlayer((s) => s.mirror);
  const auto = useConnect((s) => s.now?.auto);
  return mirror ? auto : undefined;
};

const chipName = (id: MoodId) => translateUi(id.startsWith('genre:') ? `moods.genre_${id.slice(6).replace(/[^a-z]+/g, '_')}` : `moods.${id}`);

/** The mood and genre chips over AutoPlay's songs: one line, scrolled sideways; the chosen one again takes it off. */
function Chips({ panel }: { panel: boolean }) {
  const own = useMoods();
  // Playing on another device, they are that one's (Auden Connect).
  const theirs = useRemoteAuto();
  const chips = (theirs?.chips ?? own.chips) as MoodId[];
  const selected = theirs ? theirs.chip : own.selected;
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => void useMoods.getState().refresh(), []);
  // A plain wheel scrolls the line too; a trackpad's sideways scroll is the browser's own.
  useEffect(() => {
    const el = line.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [chips.length]);
  if (!chips.length) return null;
  return (
    <div ref={line} className="flex gap-2 overflow-x-auto px-2.5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {chips.map((id) => {
        const on = selected === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            className={`flex-none rounded-pill px-3.5 py-[9px] type-callout-emphasized whitespace-nowrap transition-[background-color,color] duration-150 ${
              on ? (panel ? 'bg-key text-white' : 'bg-white/88 text-black/85') : panel ? 'bg-quinary text-primary hover:bg-quaternary' : 'bg-white/12 text-white/90 hover:bg-white/20'
            }`}
            onClick={() => chooseMood(on ? null : id)}
          >
            {chipName(id)}
          </button>
        );
      })}
    </div>
  );
}

/** Rows' stand-ins while a chip's songs load, so nothing jumps. */
function Skeleton() {
  return (
    <div aria-hidden="true">
      {[0, 1, 2, 3].map((n) => (
        <div key={n} className="flex h-[55px] items-center gap-3 px-2.5">
          <span className="size-11 flex-none rounded-[6px] bg-quinary" />
          <span className="flex flex-1 flex-col gap-2">
            <span className="h-2.5 w-2/5 rounded-pill bg-quinary" />
            <span className="h-2.5 w-1/4 rounded-pill bg-quinary" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** While a drag is held near the list's edge, the list scrolls under it. */
function useEdgeScroll() {
  const frame = useRef(0);
  const speed = useRef(0);
  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    speed.current = 0;
  }, []);
  useEffect(() => stop, [stop]);
  const over = useCallback((e: React.DragEvent<HTMLElement>) => {
    const scroller = e.currentTarget.closest<HTMLElement>('[data-queue-scroller]');
    if (!scroller) return;
    const { top, bottom } = scroller.getBoundingClientRect();
    speed.current = e.clientY - top < EDGE_PX ? -EDGE_PX_PER_SEC : bottom - e.clientY < EDGE_PX ? EDGE_PX_PER_SEC : 0;
    if (!speed.current) return stop();
    if (frame.current) return;
    let last = performance.now();
    const step = (now: number) => {
      scroller.scrollTop += (speed.current * (now - last)) / 1000;
      last = now;
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [stop]);
  return { over, stop };
}


const SCROLL_PROXIMITY_PX = 48;
const MIN_THUMB_HEIGHT_PX = 28;

/**
 * Custom overlay pill scrollbar for the full-screen Up Next queue: hides the
 * native track bar and reveals only a vertical pill thumb when the pointer
 * moves near the right edge or while dragging.
 */
function PillScrollArea({ children }: { children: ReactNode }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const [scrollable, setScrollable] = useState(false);
  const [nearScroll, setNearScroll] = useState(false);
  const [dragging, setDragging] = useState(false);

  const syncThumb = useCallback(() => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!scroller || !track || !thumb) return;

    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    const trackHeight = track.clientHeight;
    if (maxScroll <= 1 || trackHeight <= 0) {
      setScrollable((prev) => (prev ? false : prev));
      return;
    }

    setScrollable((prev) => (prev ? prev : true));
    const rawHeight = (scroller.clientHeight / scroller.scrollHeight) * trackHeight;
    const thumbHeight = Math.max(MIN_THUMB_HEIGHT_PX, Math.min(trackHeight, rawHeight));
    const maxThumbTop = Math.max(0, trackHeight - thumbHeight);
    const progress = Math.max(0, Math.min(1, scroller.scrollTop / maxScroll));
    const thumbTop = progress * maxThumbTop;

    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translate3d(0, ${thumbTop}px, 0)`;
  }, []);

  useLayoutEffect(() => {
    syncThumb();
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!scroller) return;

    scroller.addEventListener('scroll', syncThumb, { passive: true });
    const ro = new ResizeObserver(syncThumb);
    ro.observe(scroller);
    if (content) ro.observe(content);

    return () => {
      scroller.removeEventListener('scroll', syncThumb);
      ro.disconnect();
    };
  }, [syncThumb]);

  useEffect(() => () => dragCleanupRef.current?.(), []);

  const startDrag = useCallback((pointerId: number, startY: number, startScrollTop: number) => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!scroller || !track || !thumb) return;

    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    const maxThumbTop = track.clientHeight - thumb.offsetHeight;
    if (maxScroll <= 0 || maxThumbTop <= 0) return;

    dragCleanupRef.current?.();
    setDragging(true);
    try {
      track.setPointerCapture?.(pointerId);
    } catch {
      // Ignore synthetic events without an active pointer.
    }

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dy = ev.clientY - startY;
      scroller.scrollTop = startScrollTop + (dy / maxThumbTop) * maxScroll;
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      try {
        if (track.hasPointerCapture?.(pointerId)) track.releasePointerCapture(pointerId);
      } catch {
        // Ignore if already released.
      }
      dragCleanupRef.current = null;
      setDragging(false);
    };

    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    dragCleanupRef.current = cleanup;
  }, []);

  const handleThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const scroller = scrollerRef.current;
    if (!scroller) return;
    startDrag(e.pointerId, e.clientY, scroller.scrollTop);
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.target !== trackRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!scroller || !track || !thumb) return;

    const rect = track.getBoundingClientRect();
    const thumbHeight = thumb.offsetHeight;
    const maxThumbTop = Math.max(1, track.clientHeight - thumbHeight);
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const targetTop = Math.max(0, Math.min(maxThumbTop, e.clientY - rect.top - thumbHeight / 2));
    const nextScrollTop = (targetTop / maxThumbTop) * maxScroll;
    scroller.scrollTop = nextScrollTop;
    startDrag(e.pointerId, e.clientY, nextScrollTop);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const isNear = rect.right - e.clientX <= SCROLL_PROXIMITY_PX && e.clientY >= rect.top && e.clientY <= rect.bottom;
    setNearScroll((prev) => (prev === isNear ? prev : isNear));
  };

  const visible = scrollable && (nearScroll || dragging);

  return (
    <div
      className="relative min-h-0 flex-1"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setNearScroll(false)}
    >
      <div
        ref={scrollerRef}
        data-fs-queue-scroll
        data-queue-scroller
        className="h-full overflow-y-auto overscroll-contain px-2.5 pb-[120px] [mask-image:linear-gradient(transparent,black_28px,black_calc(100%-28px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div ref={contentRef}>{children}</div>
      </div>
      <div
        ref={trackRef}
        data-fs-scrollbar-track
        data-visible={visible || undefined}
        data-dragging={dragging || undefined}
        aria-hidden="true"
        className={`group/sb absolute top-1 right-0.5 bottom-10 z-2 flex w-3.5 justify-end pr-0.5 transition-opacity duration-180 ease-out ${
          visible ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onPointerDown={handleTrackPointerDown}
      >
        <div
          ref={thumbRef}
          data-fs-scrollbar-thumb
          className={`rounded-pill will-change-transform transition-[width,background-color] duration-150 ease-out ${
            dragging ? 'w-1.5 bg-white/65' : 'w-1 bg-white/30 group-hover/sb:w-1.5 group-hover/sb:bg-white/55'
          }`}
          onPointerDown={handleThumbPointerDown}
        />
      </div>
    </div>
  );
}

function QueueScrollContainer({ sidePanel, children }: { sidePanel: boolean; children: ReactNode }) {
  if (sidePanel) {
    return (
      <div data-queue-scroller className="min-h-0 flex-1 slim-scroll overflow-y-auto overscroll-contain px-2.5 pb-(--bar-clearance) [mask-image:linear-gradient(transparent,black_28px,black_calc(100%-28px),transparent)]">
        {children}
      </div>
    );
  }
  return <PillScrollArea>{children}</PillScrollArea>;
}

/** The queue: the modes, what was played, what is next by hand, the rest of what was playing, and AutoPlay's songs. */
export function UpNext({ sidePanel = false }: { sidePanel?: boolean }) {
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const localAutoplay = usePlayer((s) => s.autoplay);
  // In a party AutoPlay is the party's setting (Autoplay.autoplayEnabledFor).
  const inParty = useParty((s) => !!s.code);
  const partyAutoplay = useParty((s) => s.playback.autoplayEnabled);
  const autoplay = inParty ? partyAutoplay : localAutoplay;
  const repeat = usePlayer((s) => s.repeat);
  const shuffle = usePlayer((s) => s.shuffle);
  const crossfadeSec = usePlayer((s) => s.crossfadeSec);
  const automix = usePlayer((s) => s.automix);
  const exclusiveActive = usePlayer((s) => Boolean(s.exclusiveState?.active));
  const mixerBypassed = useBitPerfectBypass(exclusiveActive);
  const { clearUpNext, setAutoplay, setCrossfade, setAutomix, toggleShuffle, cycleRepeat, move } = usePlayer.getState();
  const automixWarning = useTurnOnAutomix();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const close = useCallback(() => setAnchor(null), []);
  const edge = useEdgeScroll();
  const ownLoading = useMoods((s) => s.loading);
  const moodLoading = useRemoteAuto()?.loading ?? ownLoading;

  const tiers = queue.map((e) => e.tier);
  const autoplayAt = autoplaySectionStart(tiers, index);
  const canClear = upcomingUserQueueIndices(tiers, index).length > 0;
  const entries = queue.map((entry, at) => ({ entry, at }));
  const played = index > 0 ? entries.slice(Math.max(0, index - HISTORY_MAX), index) : [];
  const upcoming = entries.filter(({ at }) => at > index);
  const beforeAutoplay = upcoming.filter(({ at }) => at < autoplayAt);
  const afterAutoplay = upcoming.filter(({ at }) => at >= autoplayAt);
  // Runs of one tier, in queue order: a row dragged among the others stays where it plays.
  const runs: { tier: QueueEntry['tier']; items: typeof upcoming }[] = [];
  for (const item of beforeAutoplay) {
    const last = runs.at(-1);
    if (last && last.tier === item.entry.tier) last.items.push(item);
    else runs.push({ tier: item.entry.tier, items: [item] });
  }
  const firstUserRun = runs.findIndex((r) => r.tier === 'user');

  const rows = (items: typeof upcoming, history = false) =>
    items.map(({ entry, at }) => (
      <Row
        key={entry.entryId}
        entry={entry}
        at={at}
        history={history}
        dragging={dragFrom === at}
        onDragStart={setDragFrom}
        onDragEnd={() => (setDragFrom(null), edge.stop())}
        onDropAt={(to) => {
          if (dragFrom !== null) move(dragFrom, to);
          setDragFrom(null);
          edge.stop();
        }}
      />
    ));

  return (
    <div data-queue-root className="contents">
      <div className={`flex items-center gap-2 px-5 pb-3 ${sidePanel ? 'pt-4' : 'pt-[23px]'}`}>
        <h3 className="min-w-0 flex-1 truncate type-title-2-emphasized">{translateUi('pc.up_next')}</h3>
        <button className={circleButton} aria-label={translateUi('up_next.playback_options')} aria-haspopup="menu" onClick={(e) => setAnchor(e.currentTarget)}>
          <MdMoreHoriz size={18} />
        </button>
        {anchor && (
          <Menu anchor={anchor} onClose={close} label={translateUi('up_next.playback_options')}>
            <MenuItem
              icon={<SfAddToPlaylist size={16} />}
              onSelect={() => {
                close();
                // The queue as it stands (a DJ set's voice clips left out), kept on this computer.
                void newPlaylist(usePlayer.getState().queue.map((e) => e.track).filter((t) => t.source !== 'clip'));
              }}
            >
              {translateUi('up_next.save_as_playlist')}
            </MenuItem>
            <MenuSeparator />
            <MenuHeader>{mixerBypassed ? translateUi('up_next.crossfade_unavailable') : translateUi('up_next.crossfade')}</MenuHeader>
            {CROSSFADE_CHOICES.map((seconds) => (
              <MenuItem
                key={seconds}
                disabled={mixerBypassed}
                checked={!automix && crossfadeSec === seconds}
                onSelect={() => (close(), setCrossfade(seconds))}
              >
                {seconds === 0 ? translateUi('up_next.crossfade_off') : translateUi('up_next.crossfade_seconds', { count: seconds })}
              </MenuItem>
            ))}
          </Menu>
        )}
        {automixWarning.dialog}
      </div>

      <div className="flex gap-2 px-5 pb-2">
        {/* Beside the player bar the panel keeps to what the bar lacks: shuffle and repeat only while the bar is too narrow for them. */}
        <div className={`contents${sidePanel ? ' min-[1199px]:[&>button]:hidden' : ''}`}>
            <Mode label={translateUi('queue_modes.shuffle')} on={shuffle} panel={sidePanel} delay={0} onClick={toggleShuffle}>
            <BcShuffle size={20} />
          </Mode>
          <Mode label={translateUi(repeat === 'one' ? 'queue_modes.repeat_one' : 'queue_modes.repeat')} on={repeat !== 'off'} panel={sidePanel} delay={30} onClick={cycleRepeat}>
            {repeat === 'one' ? <RepeatOneIcon size={20} /> : <BcRepeat size={20} />}
          </Mode>
      </div>
        <Mode label={translateUi('pc.autoplay')} on={autoplay} panel={sidePanel} delay={60} onClick={() => (inParty ? party.setAutoplay(!autoplay) : setAutoplay(!autoplay))}>
          <BcInfinity size={20} />
        </Mode>
        <Mode label={translateUi('up_next.automix')} on={automix} disabled={mixerBypassed} panel={sidePanel} delay={90} onClick={() => (automix ? setAutomix(false) : automixWarning.turnOn())}>
          <BcAutomix size={20} />
        </Mode>
      </div>

      <QueueScrollContainer sidePanel={sidePanel}>
        <div onDragOver={edge.over} onDrop={edge.stop}>
          {played.length > 0 && (
            <>
              <button className={`${sectionTitle} text-secondary hover:text-primary`} aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
                <SfChevronRight size={14} className={`transition-transform duration-200 ${showHistory ? 'rotate-90' : ''}`} /> {translateUi('queue_sections.history')}
              </button>
              {showHistory && <ol className={list}>{rows(played, true)}</ol>}
            </>
          )}
          {upcoming.length === 0 && (
            <div className="flex flex-col items-center gap-3 px-6 pt-16 text-center type-callout text-secondary">
              <p className="type-callout-emphasized">{translateUi('pc.nothing_in_up_next')}</p>
              <p>{autoplay && repeat === 'off' && index >= 0 ? translateUi('pc.autoplay_finding') : translateUi('pc.songs_you_play_next')}</p>
            </div>
          )}
          {runs.map((run, n) => {
            const source = run.items[0]!.entry.source?.title;
            return (
              <section key={run.items[0]!.entry.entryId}>
                <div className="flex items-end justify-between">
                  <div className="min-w-0">
                    <h4 className={sectionTitle}>{translateUi(run.tier === 'user' ? 'queue_sections.next' : 'queue_sections.keep_playing')}</h4>
                    {run.tier !== 'user' && source && <p className="mx-2.5 mb-1 truncate type-callout text-secondary">{translateUi('queue_sections.from', { source })}</p>}
                  </div>
                  {n === firstUserRun && canClear && (
                    <button className={`mr-2.5 mb-0.5 type-callout-emphasized ${sidePanel ? 'text-key' : 'text-primary'}`} onClick={clearUpNext}>
                      {translateUi('up_next.clear')}
                    </button>
                  )}
                </div>
                <ol className={list}>{rows(run.items)}</ol>
              </section>
            );
          })}
          {(afterAutoplay.length > 0 || (autoplay && !inParty && index >= 0 && repeat === 'off')) && (
            <>
              <h4 className={sectionTitle}>
                <BcInfinity size={14} /> {translateUi('pc.autoplay')}
              </h4>
              <p className="mx-2.5 mb-2 type-callout text-secondary">{translateUi('queue_sections.autoplay_note')}</p>
              {!inParty && <Chips panel={sidePanel} />}
              {moodLoading && afterAutoplay.length === 0 ? <Skeleton /> : <ol className={list}>{rows(afterAutoplay)}</ol>}
            </>
          )}
        </div>
      </QueueScrollContainer>
    </div>
  );
}
