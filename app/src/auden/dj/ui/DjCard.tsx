import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useEffect, useRef, useState } from 'react';
import { MdPlayArrow } from '@/components/icons/mobile';
import { ShelfTitle } from '@/components/music/ShelfView';
import { shelfSection } from '@/components/shelf';
import { useParty } from '@/party/listenTogether';
import { DjMeshBackdrop } from './DjMeshBackdrop';
import { useUi } from '@/state/ui';
import { loadDjPool } from '../loadPool';
import { TICK_MS, lineAt, type LinePosition } from '../lineClock';
import { startDj, useDj } from '../session';
import { DJ_MESH_PACE, MESH_CYCLE_MS } from './djScreenState';
import { DjRing } from './DjRing';
import { useDjMeshColors } from './useDjScreen';

/** Whether [ref] is on screen: the card's mesh and ring hold still while it is scrolled away (Android: held still while the feed scrolls). */
function useOnScreen<T extends Element>(ref: React.RefObject<T | null>): boolean {
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') return;
    const observer = new IntersectionObserver((entries) => setSeen(entries[entries.length - 1]?.isIntersecting ?? true));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return seen;
}

const LINES = [1, 2, 3, 4, 5, 6].map((n) => translateUi(`dj_card.line_${n}`).split(' '));
const COUNTS = LINES.map((words) => words.length);

/** What the DJ would say, one line at a time and word by word. */
function DjLine({ running }: { running: boolean }) {
  const [at, setAt] = useState<LinePosition>(() => lineAt(COUNTS));
  useEffect(() => {
    if (!running) return;
    const tick = () =>
      setAt((was) => {
        const now = lineAt(COUNTS);
        return was.line === now.line && was.wordsIn === now.wordsIn && was.leaving === now.leaving ? was : now;
      });
    tick();
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [running]);
  return (
    <p className="pointer-events-none absolute bottom-5 left-5 z-1 flex flex-wrap gap-x-[7px] pr-[92px] text-[24px] leading-8 font-extrabold text-white" aria-hidden="true">
      {LINES[at.line]!.map((word, i) => {
        const shown = !running || (i < at.wordsIn && !at.leaving);
        return (
          <span
            key={`${at.line}:${i}`}
            className="transition-[opacity,transform] duration-500 ease-(--spring-soft) starting:translate-y-2.5 starting:opacity-0 motion-reduce:transition-none"
            style={shown ? undefined : { opacity: 0, transform: 'translateY(10px)' }}
          >
            {word}
          </span>
        );
      })}
    </p>
  );
}

/**
 * "Your own personal DJ" (the phone's DjSection, HomeScreen.kt): the DJ's moving mesh, its ring large at the top and let
 * go toward the foot, and at the foot what it would say, word by word. The banner and its play button both start the DJ,
 * straight into its player; the DJ's page is the sidebar's. Mesh, ring and words hold still while it is off screen or the
 * full-screen player covers it.
 */
export function DjCard() {
  const phase = useDj((s) => s.phase);
  const notice = useDj((s) => s.notice);
  const inParty = useParty((s) => !!s.code);
  const setFullScreen = useUi((s) => s.setFullScreen);
  const covered = useUi((s) => s.fullScreen);
  const [busy, setBusy] = useState(false);
  const card = useRef<HTMLButtonElement>(null);
  const seen = useOnScreen(card);
  const motion = seen && !covered;
  const colors = useDjMeshColors(motion);
  const on = phase === 'on';
  const title = translateUi('dj_card.own');
  const start = () => {
    if (on) return setFullScreen(true);
    if (busy || phase === 'starting') return;
    setBusy(true);
    // Straight into the DJ's screen, which holds the wait ("Choosing your set…"); it goes again if the DJ cannot start.
    setFullScreen(true);
    void startDj(loadDjPool).then((r) => {
      setBusy(false);
      if (!r.ok && r.reason !== 'busy') setFullScreen(false);
    });
  };
  const said = inParty ? translateUi('dj_ui_djcard_the_dj_can_t_play') : !on ? notice : null;
  return (
    <section className={shelfSection} aria-label={title}>
      <ShelfTitle title={title} />
      <div className="px-(--body-gutter)">
        <button
          ref={card}
          type="button"
          className="relative isolate block h-[196px] w-full cursor-pointer overflow-hidden rounded-[28px] bg-[#343438] text-left text-white transition-transform duration-500 ease-(--spring-soft) active:scale-98 disabled:cursor-default"
          aria-label={translateUi('dj_ui_listen')}
          disabled={inParty}
          onClick={start}
        >
          <DjMeshBackdrop artworkUrl={null} playing={motion} colors={colors} fadeMs={MESH_CYCLE_MS} pace={DJ_MESH_PACE} />
          <span className="pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_bottom,#000_20%,transparent_72%)]" aria-hidden="true">
            <DjRing className="absolute top-[-34px] left-1/2 size-[210px] -translate-x-1/2" running={motion} talking />
          </span>
          <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,transparent_45%,rgb(0_0_0/0.32)_100%)]" aria-hidden="true" />
          <span className="absolute top-4 left-4 rounded-[8px] bg-black/28 px-[9px] py-1 text-[12px] leading-4 font-bold">{translateUi('dj_card.auden_dj')}</span>
          <DjLine running={motion} />
          <span className="absolute right-[18px] bottom-[18px] grid size-[58px] place-items-center rounded-full bg-white text-black" aria-hidden="true">
            <MdPlayArrow size={34} />
          </span>
        </button>
        {said && <p className="mt-2 type-callout text-secondary" role="status">{said}</p>}
      </div>
    </section>
  );
}
