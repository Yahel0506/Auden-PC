import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { BackButton } from '@/components/BackButton';
import { useParty } from '@/party/listenTogether';
import { useUi } from '@/state/ui';
import { loadDjPool } from '../loadPool';
import { DJ_MOODS } from '../model';
import { matchesMood, moodPrior } from '../planner';
import type { Pool } from '../pool';
import { sameSet, typedEntry, useDjSets, variantKey, type SessionEntry } from '../savedSets';
import { startDj, stopDj, useDj } from '../session';
import { buildShelves, surpriseSet, type DjHome, type DjSection, type DjSetCard } from '../shelves';
import { cardWords } from './cardWords';
import { DJ_MESH_PACE, MESH_CYCLE_MS } from './djScreen';
import { DjMeshBackdrop } from './DjMeshBackdrop';
import { CoverRow, ExploreBlock, MomentBlock, RowList, WideRow } from './home/shapes';
import { SessionList } from './home/SessionList';
import { StartBlock } from './home/StartBlock';
import { sessionToPlaylist } from './home/toPlaylist';
import { GLASS, type SetActions } from './home/parts';
import { useDjMeshColors } from './useDjScreen';

import { prefersReducedMotion } from '@/lib/reduceMotion';
const SECTION_KEY: Record<DjSection, string> = { START: 'sec_start', FOR_YOU: 'sec_for_you', COME_BACK: 'sec_come_back', DISCOVER: 'sec_discover', MOMENT: 'sec_moment', EXPLORE: 'sec_explore' };

const playing = () => useDj.getState().phase;
const prefersReduced = () => prefersReducedMotion();

/** Whether the window is shown: the mesh and the ring hold still while it is hidden. */
function useWindowVisible(): boolean {
  return useSyncExternalStore(
    (on) => (document.addEventListener('visibilitychange', on), () => document.removeEventListener('visibilitychange', on)),
    () => document.visibilityState !== 'hidden',
  );
}

/** Opens the DJ's own screen for a request: it holds the wait, and goes again if the DJ cannot start. */
function run(text: string, request?: SessionEntry['request']) {
  const ui = useUi.getState();
  ui.setFullScreen(true);
  void startDj(loadDjPool, text, undefined, request ?? undefined).then((r) => {
    if (!r.ok && r.reason !== 'busy' && playing() === 'idle') ui.setFullScreen(false);
  });
}

/** A session of the list or a set of the page, kept with the words it was shown in. */
function withWords(card: DjSetCard): SessionEntry {
  const [title, reason] = cardWords(card);
  return { ...card, title, reason };
}

/** A section: the same gap before it and under its title everywhere, its title arriving with a spring. */
function Section({ title, order, children }: { title: string; order: number; children: ReactNode }) {
  const [entered, setEntered] = useState(prefersReduced);
  useEffect(() => {
    if (entered) return;
    const id = setTimeout(() => setEntered(true), order * 70);
    return () => clearTimeout(id);
  }, [entered, order]);
  return (
    <section className="mt-8">
      <h2 className={`mx-(--body-gutter) mb-3.5 text-[22px] leading-7 font-bold text-white transition-[transform,opacity] duration-500 ease-(--spring-soft) motion-reduce:transition-none ${entered ? 'translate-x-0 opacity-100' : '-translate-x-9 opacity-0'}`}>{title}</h2>
      {children}
    </section>
  );
}

function OnAir({ theme, covered }: { theme: string | null; covered: boolean }) {
  return (
    <div className={`relative mx-(--body-gutter) mt-3 flex items-center gap-3 rounded-[26px] px-3.5 py-3 text-white ${GLASS}`}>
      <button type="button" className="absolute inset-0 cursor-pointer rounded-[26px] focus-visible:outline-2 focus-visible:outline-white" aria-label={translateUi('dj_shelves.on_air')} onClick={() => useUi.getState().setFullScreen(true)} />
      <span className={`pointer-events-none size-2.5 rounded-full bg-[#FF8FA9] ${covered ? '' : 'motion-safe:animate-pulse'}`} aria-hidden="true" />
      <span className="pointer-events-none flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-semibold">{translateUi('dj_shelves.on_air')}</span>
        {theme && <span className="truncate text-[13px] text-white/75">{theme}</span>}
      </span>
      <button type="button" className="relative cursor-pointer rounded-[12px] px-2.5 py-1.5 text-[14px] text-white/85 hover:bg-white/14 focus-visible:outline-2 focus-visible:outline-white" onClick={() => stopDj()}>
        {translateUi('dj_shelves.stop')}
      </button>
    </div>
  );
}

/** The DJ's own page (DjScreen.kt): the sets it offers, each with its reason, then the sessions kept. */
export default function DjShelvesPage() {
  const [pool, setPool] = useState<Pool | null>(null);
  const inParty = useParty((s) => !!s.code);
  const busy = useDj((s) => s.phase === 'starting');
  const active = useDj((s) => s.phase === 'on');
  const theme = useDj((s) => s.theme);
  const notice = useDj((s) => s.notice);
  const fullScreen = useUi((s) => s.fullScreen);
  const visible = useWindowVisible();
  const motion = visible && !fullScreen;
  const colors = useDjMeshColors(motion);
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

  const actions = useMemo<SetActions>(() => {
    const sets = useDjSets.getState;
    return {
      title: (card) => cardWords(card)[0],
      reason: (card) => cardWords(card)[1],
      isSaved: (card) => saved.some((c) => sameSet(c, card)),
      start: (card) => {
        // A surprise is a set of the page, drawn at random, leaving out the ones started lately.
        const chosen = card.kind === 'SURPRISE' ? (surpriseSet(home, new Set(sets().recent.slice(0, 6).map((c) => c.id))) ?? card) : card;
        if (chosen.request) sets().started(withWords(chosen));
        run(chosen.request ? cardWords(chosen)[0] : '', chosen.request);
      },
      again: (card) => sets().again(variantKey(card)),
      save: (card) => sets().toggleSaved(withWords(card)),
      disabled,
    };
  }, [home, saved, disabled]);

  const startTyped = (ask: string) => {
    useDjSets.getState().started(typedEntry(ask));
    run(ask);
  };
  const startEntry = (e: SessionEntry) => {
    useDjSets.getState().started(e);
    if (e.typed) run(e.title ?? e.request?.text ?? '');
    else run(e.title ?? cardWords(e)[0], e.request);
  };
  const toPlaylist = (e: SessionEntry) => void sessionToPlaylist(e);

  const block = (section: DjSection, cards: DjSetCard[]) => {
    switch (section) {
      case 'START': return <StartBlock cards={cards} actions={actions} onTyped={startTyped} running={motion} />;
      case 'FOR_YOU': return <CoverRow cards={cards} actions={actions} />;
      case 'COME_BACK': return <RowList cards={cards} actions={actions} />;
      case 'DISCOVER': return <WideRow cards={cards} actions={actions} />;
      case 'MOMENT': return <MomentBlock cards={cards} actions={actions} />;
      case 'EXPLORE': return <ExploreBlock cards={cards} actions={actions} onShuffle={() => cards.forEach(actions.again)} />;
    }
  };
  const quiet = 'mx-(--body-gutter) mt-8 text-[15px] text-white/80';

  return (
    <div className="relative isolate min-h-full text-white">
      {/* The DJ's own backdrop across the whole page, held while the window is hidden or the player covers it; the page scrolls over it. */}
      <div className="pointer-events-none sticky top-0 -z-1 -mb-[100dvh] h-dvh bleed-under-sidebar overflow-hidden" aria-hidden="true">
        <DjMeshBackdrop artworkUrl={null} playing={motion} colors={colors} fadeMs={MESH_CYCLE_MS} pace={DJ_MESH_PACE} />
      </div>
      <div className="relative pb-(--bar-clearance)">
        <div className="mx-(--body-gutter) pt-8">
          <div className="flex items-center gap-3">
            <BackButton fallback="/home" />
            <h1 className="min-w-0 type-header-emphasized text-white">{translateUi('dj_shelves.title')}</h1>
          </div>
          <p className="mt-1 text-[14px] leading-[19px] text-white/75">{inParty ? translateUi('dj_ui_djcard_the_dj_can_t_play') : translateUi('dj_shelves.subtitle')}</p>
        </div>
        {active && <OnAir theme={theme} covered={!motion} />}
        {notice && !active && <p className="mx-(--body-gutter) mt-3 text-[14px] text-white/85" role="status">{notice}</p>}
        {!pool && <p className={quiet} role="status">{translateUi('dj_shelves.loading')}</p>}
        {pool && !home.length && <p className={quiet}>{translateUi('dj_shelves.empty')}</p>}
        {home.map((s, order) => (
          <Section key={s.section} title={translateUi(`dj_shelves.${SECTION_KEY[s.section]}`)} order={order}>
            {block(s.section, s.cards)}
          </Section>
        ))}
        {(saved.length > 0 || recent.length > 0) && (
          <Section title={translateUi('dj_shelves.sec_sessions')} order={7}>
            <SessionList saved={saved} recent={recent} onStart={startEntry} onSave={(e) => useDjSets.getState().toggleSaved(e)} onPlaylist={toPlaylist} disabled={disabled} />
          </Section>
        )}
      </div>
    </div>
  );
}
