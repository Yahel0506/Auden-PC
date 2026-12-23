import { AudioLines, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Menu, MenuItem } from '@/components/Menu';
import type { DjSetCard } from '../../shelves';

import { prefersReducedMotion } from '@/lib/reduceMotion';
// The pieces every shape of the DJ's page is built from (DjScreen.kt: Mosaic, rememberEntrance, pressScale, SmallActions).

/** What a set can do, handed down to every shape it is drawn in. */
export interface SetActions {
  title(card: DjSetCard): string;
  reason(card: DjSetCard): string;
  isSaved(card: DjSetCard): boolean;
  start(card: DjSetCard): void;
  again(card: DjSetCard): void;
  save(card: DjSetCard): void;
  disabled: boolean;
}

/** DjScreen.kt Glass and GlassRim: white 14% with a white 22% rim. */
export const GLASS = 'bg-white/14 border border-white/22';

const prefersReduced = () => prefersReducedMotion();

/** Up to four covers as one picture: one whole, two side by side, one large and two small, or a grid. */
export function Mosaic({ covers, className = '' }: { covers: readonly string[]; className?: string }) {
  const img = (src: string, cls = '') => (
    <img key={src} src={src} alt="" draggable={false} className={`size-full min-h-0 min-w-0 bg-white/12 object-cover ${cls}`} loading="lazy" referrerPolicy="no-referrer" />
  );
  const list = covers.slice(0, 4);
  let body: ReactNode;
  if (list.length === 0) {
    body = (
      <span className="grid size-full place-items-center bg-[linear-gradient(135deg,rgb(255_255_255/0.3),rgb(255_255_255/0.08))] text-white/70">
        <AudioLines className="size-[30%]" strokeWidth={1.6} aria-hidden="true" />
      </span>
    );
  } else if (list.length === 1) body = img(list[0]!);
  else if (list.length === 2) body = <span className="grid size-full grid-cols-2">{list.map((s) => img(s))}</span>;
  else if (list.length === 3) {
    body = (
      <span className="grid size-full grid-cols-2 grid-rows-2">
        <span className="row-span-2 min-h-0">{img(list[0]!)}</span>
        {img(list[1]!)}
        {img(list[2]!)}
      </span>
    );
  } else body = <span className="grid size-full grid-cols-2 grid-rows-2">{list.map((s) => img(s))}</span>;
  return <span className={`relative block overflow-hidden ${className}`}>{body}</span>;
}

/** Arrives with a spring, staggered by place for the first few (rememberEntrance: index capped at 4, 40 ms each). */
function useEntrance(index: number): boolean {
  const [entered, setEntered] = useState(() => prefersReduced());
  useEffect(() => {
    if (entered) return;
    const id = setTimeout(() => setEntered(true), Math.min(index, 4) * 40);
    return () => clearTimeout(id);
  }, [entered, index]);
  return entered;
}

/** The pressable shape of a set: starts it, arrives staggered, gives under a press, and opens a menu on right click. */
export function SetButton({ card, actions, index, className = '', style, children }: { card: DjSetCard; actions: SetActions; index: number; className?: string; style?: CSSProperties; children: ReactNode }) {
  const entered = useEntrance(index);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const title = actions.title(card);
  const saved = actions.isSaved(card);
  return (
    <>
      <button
        type="button"
        data-set-item=""
        disabled={actions.disabled}
        aria-label={`${title}. ${actions.reason(card)}`}
        onClick={() => actions.start(card)}
        onContextMenu={(e) => {
          e.preventDefault();
          setAt({ x: e.clientX, y: e.clientY });
          setAnchor(e.currentTarget);
        }}
        className={`cursor-pointer text-start transition-[transform,opacity,scale,filter] duration-500 ease-(--spring-soft) hover:brightness-110 active:scale-95 active:duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50 motion-reduce:transition-none ${entered ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'} ${className}`}
        style={style}
      >
        {children}
      </button>
      {anchor && (
        <Menu anchor={anchor} at={at} onClose={close} label={title}>
          <MenuItem onSelect={() => (close(), actions.start(card))}>{translateUi('dj_shelves.play')}</MenuItem>
          {card.regenerable && <MenuItem icon={<RotateCw size={15} />} onSelect={() => (close(), actions.again(card))}>{translateUi('dj_shelves.again')}</MenuItem>}
          {card.request && (
            <MenuItem icon={saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />} onSelect={() => (close(), actions.save(card))}>
              {translateUi(saved ? 'dj_shelves.unsave' : 'dj_shelves.save')}
            </MenuItem>
          )}
        </Menu>
      )}
    </>
  );
}

/** The two small actions a set has besides starting: another version (turns once), and keeping it (pops). A sibling overlay of SetButton. */
export function SmallActions({ card, actions, onDark = true }: { card: DjSetCard; actions: SetActions; onDark?: boolean }) {
  const saved = actions.isSaved(card);
  const [turns, setTurns] = useState(0);
  const fill = onDark ? 'bg-black/38 hover:bg-black/50' : 'bg-white/16 hover:bg-white/24';
  const round = `grid size-8 cursor-pointer place-items-center rounded-full text-white transition-colors focus-visible:outline-2 focus-visible:outline-white ${fill}`;
  return (
    <span className="flex gap-1.5">
      {card.regenerable && card.request && (
        <button type="button" className={round} aria-label={translateUi('dj_shelves.again')} onClick={() => (actions.again(card), setTurns((n) => n + 1))}>
          <RotateCw size={18} aria-hidden="true" className="transition-transform duration-700 ease-(--spring-soft) motion-reduce:transition-none" style={{ transform: `rotate(${turns * 360}deg)` }} />
        </button>
      )}
      {card.request && (
        <button type="button" className={round} aria-label={translateUi(saved ? 'dj_shelves.unsave' : 'dj_shelves.save')} aria-pressed={saved} onClick={() => actions.save(card)}>
          {saved ? (
            <BookmarkCheck size={18} aria-hidden="true" className="transition-transform duration-500 ease-(--spring-soft)" style={{ transform: 'scale(1.2)' }} />
          ) : (
            <Bookmark size={18} aria-hidden="true" className="transition-transform duration-500 ease-(--spring-soft)" />
          )}
        </button>
      )}
    </span>
  );
}

const arrow = 'absolute top-1/2 z-2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white opacity-0 shadow-[0_2px_10px_rgb(0_0_0/0.3)] transition-opacity group-hover/hs:opacity-100 focus-visible:opacity-100';

/** A horizontal row: snap, arrows under the pointer at whichever end has more, left/right keys move between its items. */
export function HScroll({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  const list = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const sync = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  }, []);
  useEffect(() => {
    sync();
    const el = list.current;
    if (!el || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, [sync]);
  const move = (way: 1 | -1) => list.current?.scrollBy({ left: way * list.current.clientWidth * 0.85, behavior: prefersReduced() ? 'auto' : 'smooth' });
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const items = [...(list.current?.querySelectorAll<HTMLElement>('[data-set-item]') ?? [])].filter((el) => !(el as HTMLButtonElement).disabled);
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const next = items[at + (e.key === 'ArrowRight' ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    next.focus();
    next.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  };
  return (
    <div className="group/hs relative">
      <div
        ref={list}
        role="group"
        aria-label={label}
        onScroll={sync}
        onKeyDown={onKey}
        className={`flex snap-x gap-3 overflow-x-auto px-(--body-gutter) py-2 [scroll-padding-inline:var(--body-gutter)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:snap-start ${className}`}
      >
        {children}
      </div>
      {more.left && (
        <button type="button" className={`${arrow} left-3`} aria-label={translateUi('dj_shelves.previous')} onClick={() => move(-1)}>
          <ChevronLeft size={20} />
        </button>
      )}
      {more.right && (
        <button type="button" className={`${arrow} right-3`} aria-label={translateUi('dj_shelves.next')} onClick={() => move(1)}>
          <ChevronRight size={20} />
        </button>
      )}
    </div>
  );
}
