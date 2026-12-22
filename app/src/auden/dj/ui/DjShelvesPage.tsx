import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Play, RotateCw, Shuffle, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Menu, MenuItem } from '@/components/Menu';
import { PageHeader } from '@/components/PageHeader';
import { useParty } from '@/party/listenTogether';
import { useUi } from '@/state/ui';
import { loadDjPool } from '../loadPool';
import { DJ_MOODS } from '../model';
import { matchesMood, moodPrior } from '../planner';
import type { Pool } from '../pool';
import { sameSet, useDjSets } from '../savedSets';
import { startDj, useDj } from '../session';
import { buildShelves, surpriseSet, type DjHome, type DjSetCard } from '../shelves';
import { cardWords } from './cardWords';
import { DjRing } from './DjRing';

const SECTION_KEY = { START: 'sec_start', FOR_YOU: 'sec_for_you', COME_BACK: 'sec_come_back', DISCOVER: 'sec_discover', MOMENT: 'sec_moment', EXPLORE: 'sec_explore' } as const;
/** Mesh-like colours for a set with no covers, one per section. */
const FILL = { START: 'linear-gradient(135deg,#d6417f,#5b45a0)', FOR_YOU: 'linear-gradient(135deg,#7b4fd0,#2f7fd8)', COME_BACK: 'linear-gradient(135deg,#c9703f,#8a3f7a)', DISCOVER: 'linear-gradient(135deg,#1f9c8f,#3b4fc4)', MOMENT: 'linear-gradient(135deg,#d85a5a,#6a3fb0)', EXPLORE: 'linear-gradient(135deg,#4666c8,#2b8f9e)' } as const;

const playing = () => useDj.getState().phase;

/** Starts a set of the page: its own screen holds the wait, and goes again if the DJ cannot start. */
function start(card: DjSetCard, home: DjHome) {
  const sets = useDjSets.getState();
  let chosen = card;
  if (card.kind === 'SURPRISE') chosen = surpriseSet(home, new Set(sets.recent.map((c) => c.id))) ?? card;
  if (chosen.request) sets.started(chosen);
  const ui = useUi.getState();
  ui.setFullScreen(true);
  void startDj(loadDjPool, chosen.request ? cardWords(chosen)[0] : '', undefined, chosen.request ?? undefined).then((r) => {
    if (!r.ok && r.reason !== 'busy' && playing() === 'idle') ui.setFullScreen(false);
  });
}

function Covers({ card }: { card: DjSetCard }) {
  const covers = card.covers.slice(0, card.covers.length >= 4 ? 4 : 1);
  if (!covers.length) {
    const Icon = card.kind === 'SURPRISE' ? Shuffle : Sparkles;
    return (
      <span className="grid size-full place-items-center text-white/90" style={{ background: FILL[card.section] }}>
        <Icon size={46} strokeWidth={1.6} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className={`grid size-full ${covers.length === 4 ? 'grid-cols-2 grid-rows-2' : ''}`}>
      {covers.map((src) => (
        <img key={src} src={src} alt="" className="size-full min-h-0 object-cover" loading="lazy" referrerPolicy="no-referrer" />
      ))}
    </span>
  );
}

function Card({ card, home, disabled }: { card: DjSetCard; home: DjHome; disabled: boolean }) {
  const saved = useDjSets((s) => s.saved.some((c) => sameSet(c, card)));
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const [title, reason] = cardWords(card);
  const canSave = !!card.request;
  const canRedraw = card.regenerable && !!card.request;
  return (
    <li className="w-[168px] flex-none snap-start">
      <button
        type="button"
        className="group/card flex w-full flex-col gap-2 rounded-[14px] text-start focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-key disabled:opacity-50"
        disabled={disabled}
        aria-label={`${title}. ${reason}`}
        onClick={() => start(card, home)}
        onContextMenu={(e) => {
          if (!canSave) return;
          e.preventDefault();
          setAnchor(e.currentTarget);
        }}
      >
        <span className="relative block aspect-square w-full overflow-hidden rounded-[14px] bg-quinary shadow-[0_2px_10px_rgb(0_0_0/0.25)]">
          <Covers card={card} />
          <span className="absolute right-2 bottom-2 grid size-10 translate-y-1.5 place-items-center rounded-full bg-white text-black opacity-0 shadow-[0_2px_8px_rgb(0_0_0/0.35)] transition-[opacity,translate] duration-200 group-hover/card:translate-y-0 group-hover/card:opacity-100 group-focus-visible/card:translate-y-0 group-focus-visible/card:opacity-100 motion-reduce:transition-none" aria-hidden="true">
            <Play size={18} fill="currentColor" />
          </span>
        </span>
        <span className="flex flex-col">
          <span className="line-clamp-2 type-body-emphasized text-primary">{title}</span>
          <span className="line-clamp-2 type-callout text-secondary">{reason}</span>
        </span>
      </button>
      {anchor && (
        <Menu anchor={anchor} onClose={close} label={title}>
          <MenuItem onSelect={() => (close(), start(card, home))}>{translateUi('dj_shelves.play')}</MenuItem>
          {canRedraw && (
            <MenuItem icon={<RotateCw size={15} />} onSelect={() => (close(), useDjSets.getState().again(card.id.replace(/-\d+$/, '')))}>
              {translateUi('dj_shelves.again')}
            </MenuItem>
          )}
          <MenuItem icon={saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />} onSelect={() => (close(), useDjSets.getState().toggleSaved(card))}>
            {translateUi(saved ? 'dj_shelves.unsave' : 'dj_shelves.save')}
          </MenuItem>
        </Menu>
      )}
    </li>
  );
}

const arrow = 'absolute top-[62px] z-1 grid size-9 place-items-center rounded-full bg-thick-material text-primary opacity-0 shadow-[0_2px_10px_rgb(0_0_0/0.3)] transition-opacity group-hover/shelf:opacity-100 focus-visible:opacity-100 [backdrop-filter:blur(14px)]';

/** A row of sets scrolled sideways, with arrows under the pointer at whichever end has more. */
function Shelf({ title, cards, home, disabled }: { title: string; cards: DjSetCard[]; home: DjHome; disabled: boolean }) {
  const list = useRef<HTMLUListElement>(null);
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
  }, [sync, cards.length]);
  const move = (way: 1 | -1) => list.current?.scrollBy({ left: way * list.current.clientWidth * 0.85, behavior: 'smooth' });

  return (
    <section className="group/shelf relative mt-7">
      <h2 className="mx-(--body-gutter) mb-3 type-title-2-emphasized">{title}</h2>
      <ul ref={list} onScroll={sync} className="flex snap-x gap-4 overflow-x-auto px-(--body-gutter) pt-1 pb-1 [scroll-padding-inline:var(--body-gutter)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {cards.map((card) => (
          <Card key={card.id} card={card} home={home} disabled={disabled} />
        ))}
      </ul>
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
    </section>
  );
}

/** The DJ's own page (DjScreen.kt): the sets it offers, each with its reason, then the ones kept. */
export default function DjShelvesPage() {
  const [pool, setPool] = useState<Pool | null>(null);
  const inParty = useParty((s) => !!s.code);
  const busy = useDj((s) => s.phase === 'starting');
  const notice = useDj((s) => s.notice);
  const covered = useUi((s) => s.fullScreen);
  const saved = useDjSets((s) => s.saved);
  const recent = useDjSets((s) => s.recent);
  const variants = useDjSets((s) => s.variants);
  useEffect(() => {
    let alive = true;
    void loadDjPool().then(
      (p) => alive && setPool(p),
      () => alive && setPool({ tracks: [], playable: new Map() }),
    );
    return () => void (alive = false);
  }, []);
  const home = useMemo<DjHome>(() => {
    if (!pool) return [];
    const now = Date.now();
    const date = new Date(now);
    return buildShelves({ tracks: pool.tracks, now, hour: date.getHours(), weekend: date.getDay() === 0 || date.getDay() === 6, moods: DJ_MOODS, matchesMood, moodPrior, variants });
  }, [pool, variants]);
  const disabled = busy || inParty;

  return (
    <div className="pb-(--bar-clearance)">
      <PageHeader title={translateUi('dj_shelves.title')} back fallback="/home" />
      <div className="mx-(--body-gutter) flex items-center gap-5">
        <p className="min-w-0 flex-1 type-body-tall text-secondary">{inParty ? translateUi('dj_ui_djcard_the_dj_can_t_play') : translateUi('dj_shelves.subtitle')}</p>
        <DjRing className="size-[92px] shrink-0" running={!covered} talking />
      </div>
      {notice && <p className="mx-(--body-gutter) mt-2 type-callout text-secondary" role="status">{notice}</p>}
      {!pool && <p className="mx-(--body-gutter) mt-10 type-body text-secondary" role="status">{translateUi('dj_shelves.loading')}</p>}
      {pool && !home.length && <p className="mx-(--body-gutter) mt-10 type-body text-secondary">{translateUi('dj_shelves.empty')}</p>}
      {home.map((section) => (
        <Shelf key={section.section} title={translateUi(`dj_shelves.${SECTION_KEY[section.section]}`)} cards={section.cards} home={home} disabled={disabled} />
      ))}
      {saved.length > 0 && <Shelf title={translateUi('dj_shelves.sec_saved')} cards={saved} home={home} disabled={disabled} />}
      {recent.length > 0 && <Shelf title={translateUi('dj_shelves.sec_recent')} cards={recent} home={home} disabled={disabled} />}
    </div>
  );
}
