// The distinct shape of each section of the DJ's page (DjScreen.kt): tall covers, glass rows, wide cards with a fan of
// covers, a featured moment tile, and round artists / square albums / chips. Sizes, veils and fonts are the phone's.
import { Play, RefreshCw } from 'lucide-react';
import { type RefObject, useEffect, useRef } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useUi } from '@/state/ui';
import type { DjSetCard } from '../../shelves';
import { moodColor } from './moodColor';
import { GLASS, HScroll, Mosaic, SetButton, SmallActions, type SetActions } from './parts';

export interface ShapeProps {
  cards: DjSetCard[];
  actions: SetActions;
}

const RIM = 'border border-white/22';
const reasonOf = (actions: SetActions, card: DjSetCard) => actions.reason(card) ?? '';
const shadow = { textShadow: '0 1px 6px rgb(0 0 0 / 0.45)' } as const;

/** Java's String.hashCode, so a card keeps the tint the phone gives it. */
export function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
}
/** The wide card's tint: hue from the id, saturation .45 and value 1 (HSV) written as hsl. */
export const tintOf = (id: string, alpha: number) => `hsl(${((hashCode(id) & 0xff) / 255) * 360} 100% 77.5% / ${alpha})`;

/** A slow push in and out on transform alone; stopped while hidden, off screen, covered, or with reduced motion. */
function useBreathing(ref: RefObject<HTMLElement | null>, index: number, covered: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== 'function' || covered) return;
    let anim: Animation;
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    try {
      anim = el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }], {
      duration: 7000 + index * 900,
      direction: 'alternate',
      iterations: Infinity,
      easing: 'linear',
      });
    } catch {
      return;
    }
    if (typeof anim.play !== 'function') return;
    anim.finished?.catch(() => {});
    let onScreen = true;
    const sync = () => (onScreen && !document.hidden ? anim.play() : anim.pause());
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver((e) => ((onScreen = e[e.length - 1]?.isIntersecting ?? true), sync())) : null;
    observer?.observe(el);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
      anim.cancel?.();
    };
  }, [ref, index, covered]);
}

function TallCover({ card, actions, index, covered }: { card: DjSetCard; actions: SetActions; index: number; covered: boolean }) {
  const art = useRef<HTMLSpanElement>(null);
  useBreathing(art, index, covered);
  return (
    <div className="relative aspect-[176/236] w-[176px] max-w-[232px] flex-[1_0_176px]" data-shape="cover">
      <SetButton card={card} actions={actions} index={index} className={`absolute inset-0 block overflow-hidden rounded-[31px] ${RIM} text-start`}>
        <span ref={art} className="absolute inset-0 block will-change-transform">
          <Mosaic covers={card.covers} className="size-full" />
        </span>
        <span className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_45%,rgb(0_0_0/0.78))]" />
        <span className="absolute inset-x-0 bottom-0 flex flex-col p-3.5">
          <span className="line-clamp-2 text-[19px] leading-[23px] font-bold text-white" style={shadow}>{actions.title(card)}</span>
          <span className="mt-0.5 line-clamp-2 text-[12px] leading-[15px] text-white/80" style={shadow}>{reasonOf(actions, card)}</span>
        </span>
      </SetButton>
      <div className="absolute top-2.5 right-2.5">
        <SmallActions card={card} actions={actions} onDark />
      </div>
    </div>
  );
}

/** Hecho para ti: tall covers with the words over a veil, each cover breathing on its own beat. */
export function CoverRow({ cards, actions }: ShapeProps) {
  const covered = useUi((s) => s.fullScreen);
  return (
    <HScroll label={translateUi('dj_shelves.sec_for_you')} className="gap-3">
      {cards.map((card, i) => (
        <TallCover key={card.id} card={card} actions={actions} index={i} covered={covered} />
      ))}
    </HScroll>
  );
}

/** Volver a escuchar: glass rows, two columns when the section is wide enough. */
export function RowList({ cards, actions }: ShapeProps) {
  return (
    <div className="@container mx-(--body-gutter)">
      <ul className="grid grid-cols-1 gap-3 @[760px]:grid-cols-2" data-shape="rows">
        {cards.map((card, i) => (
          <li key={card.id} className="relative min-w-0 @[760px]:odd:last:col-span-2">
            <SetButton card={card} actions={actions} index={i} className={`flex w-full items-center gap-3.5 rounded-[26px] ${GLASS} ${RIM} p-2.5 pe-[88px] text-start`}>
              <span className="block size-[68px] flex-none overflow-hidden rounded-[19px]">
                <Mosaic covers={card.covers} className="size-full" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[17px] leading-[1.35] font-semibold text-white">{actions.title(card)}</span>
                <span className="line-clamp-2 text-[13px] leading-4 text-white/75">{reasonOf(actions, card)}</span>
              </span>
            </SetButton>
            <div className="absolute end-2.5 top-1/2 -translate-y-1/2">
              <SmallActions card={card} actions={actions} onDark={false} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WideCard({ card, actions, index }: { card: DjSetCard; actions: SetActions; index: number }) {
  return (
    <div className="relative h-[148px] w-[304px] max-w-[420px] flex-[1_0_304px]" data-shape="wide">
      <SetButton
        card={card}
        actions={actions}
        index={index}
        className={`absolute inset-0 block overflow-hidden rounded-[34px] ${RIM} text-start`}
        style={{ background: `linear-gradient(to bottom right, ${tintOf(card.id, 0.5)}, rgb(255 255 255 / 0.1))` }}
      >
        <span className="absolute inset-y-0 end-3.5 flex items-center" aria-hidden="true">
          {card.covers.slice(0, 3).map((src, i) => (
            <span
              key={src + i}
              className="block size-[84px] overflow-hidden rounded-[19px] border border-white/35"
              style={{ marginInlineStart: i ? -50 : 0, transform: `translateY(${(i - 1) * 6}px) rotate(${(i - 1) * 7}deg)`, zIndex: 3 - i }}
            >
              <Mosaic covers={[src]} className="size-full" />
            </span>
          ))}
        </span>
        <span className="absolute start-[18px] end-[150px] top-[18px] bottom-12 flex flex-col overflow-hidden">
          <span className="line-clamp-2 text-[18px] leading-[22px] font-bold text-white" style={shadow}>{actions.title(card)}</span>
          <span className="mt-1 line-clamp-2 text-[12px] leading-[15px] text-white/80" style={shadow}>{reasonOf(actions, card)}</span>
        </span>
      </SetButton>
      <div className="absolute start-3.5 bottom-2.5">
        <SmallActions card={card} actions={actions} onDark />
      </div>
    </div>
  );
}

/** Descubrir: 304x148 cards with up to three covers fanned from the right edge. */
export function WideRow({ cards, actions }: ShapeProps) {
  return (
    <HScroll label={translateUi('dj_shelves.sec_discover')} className="gap-3">
      {cards.map((card, i) => (
        <WideCard key={card.id} card={card} actions={actions} index={i} />
      ))}
    </HScroll>
  );
}

function MomentTile({ card, actions, featured, index }: { card: DjSetCard; actions: SetActions; featured: boolean; index: number }) {
  const color = moodColor(card.mood);
  return (
    <SetButton
      card={card}
      actions={actions}
      index={index}
      className={`relative block overflow-hidden ${RIM} text-start ${featured ? 'h-[156px] w-[min(520px,100%)] flex-none rounded-[30px]' : 'h-[112px] w-[150px] flex-none rounded-[24px]'}`}
      style={{ background: `linear-gradient(to bottom right, color-mix(in srgb, ${color} 70%, transparent), color-mix(in srgb, ${color} 18%, transparent))` }}
    >
      {card.covers[0] && <img src={card.covers[0]} alt="" draggable={false} className="absolute inset-0 size-full object-cover opacity-[0.22]" loading="lazy" referrerPolicy="no-referrer" />}
      <span className="absolute inset-0 block" style={{ background: `radial-gradient(120% 140% at 85% 0%, color-mix(in srgb, ${color} 45%, transparent), transparent 65%)` }} aria-hidden="true" />
      <span className="absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.4),transparent_70%)]" />
      <span className="absolute inset-x-0 bottom-0 flex flex-col p-3.5">
        <span className={`${featured ? 'line-clamp-1 text-[28px] leading-8' : 'line-clamp-2 text-[19px] leading-[23px]'} font-bold text-white`} style={shadow}>{actions.title(card)}</span>
        {featured && <span className="line-clamp-1 text-[14px] text-white/90" style={shadow}>{reasonOf(actions, card)}</span>}
      </span>
      {featured ? (
        <span className="absolute end-3.5 top-3.5 flex items-center gap-1 rounded-pill bg-white py-2 ps-3 pe-4 text-[14px] font-semibold text-[#14121c]" aria-hidden="true">
          <Play size={18} fill="currentColor" />
          {translateUi('dj_shelves.play_short')}
        </span>
      ) : (
        <span className="absolute end-2.5 top-2.5 grid size-8 place-items-center rounded-full bg-white/22 text-white" aria-hidden="true">
          <Play size={16} fill="currentColor" />
        </span>
      )}
    </SetButton>
  );
}

/** Según el momento: the featured tile and the small ones in one row that scrolls to the window's edge. */
export function MomentBlock({ cards, actions }: ShapeProps) {
  if (!cards.length) return null;
  return (
    <HScroll label={translateUi('dj_shelves.sec_moment')} className="items-end gap-3">
      {cards.map((card, i) => (
        <MomentTile key={card.id} card={card} actions={actions} featured={i === 0} index={i} />
      ))}
    </HScroll>
  );
}

const subtitle = (card: DjSetCard) => card.preview[0] ?? '';

/** Explora: artists as circles, albums as squares, genre and decade chips, and the shuffle control. */
export function ExploreBlock({ cards, actions, onShuffle }: ShapeProps & { onShuffle: () => void }) {
  const artists = cards.filter((c) => c.kind === 'THEME_ARTIST');
  const albums = cards.filter((c) => c.kind === 'THEME_ALBUM');
  const chips = cards.filter((c) => c.kind === 'THEME_GENRE' || c.kind === 'THEME_DECADE');
  return (
    <div className="flex flex-col gap-3" data-shape="explore">
      {artists.length > 0 && (
        <HScroll label={translateUi('dj_shelves.sec_explore')} className="gap-3">
          {artists.map((card, i) => (
            <SetButton key={card.id} card={card} actions={actions} index={i} className="flex w-[92px] flex-none flex-col items-center gap-1.5 text-center">
              <span className={`block size-[92px] overflow-hidden rounded-full border-2 ${actions.isSaved(card) ? 'border-white' : 'border-white/22'}`}>
                <Mosaic covers={card.covers.slice(0, 1)} className="size-full" />
              </span>
              <span className="line-clamp-2 w-full text-center text-[13px] leading-4 font-medium text-white">{actions.title(card)}</span>
            </SetButton>
          ))}
        </HScroll>
      )}
      {albums.length > 0 && (
        <HScroll label={translateUi('dj_shelves.sec_explore')} className="gap-3">
          {albums.map((card, i) => (
            <SetButton key={card.id} card={card} actions={actions} index={i + artists.length} className="flex w-[124px] flex-none flex-col gap-1.5 text-start">
              <span className={`block size-[124px] overflow-hidden rounded-[22px] border ${actions.isSaved(card) ? 'border-2 border-white' : 'border-white/22'}`}>
                <Mosaic covers={card.covers.slice(0, 1)} className="size-full" />
              </span>
              <span className="w-full">
                <span className="block truncate text-[13px] leading-[1.35] font-medium text-white">{actions.title(card)}</span>
                <span className="block truncate text-[12px] leading-[1.35] text-white/70">{subtitle(card)}</span>
              </span>
            </SetButton>
          ))}
        </HScroll>
      )}
      {(chips.length > 0 || artists.length + albums.length > 0) && (
        <ul className="mx-(--body-gutter) flex flex-wrap items-center gap-2">
          {chips.map((card, i) => (
            <li key={card.id}>
              <SetButton
                card={card}
                actions={actions}
                index={i}
                className={`flex items-center gap-2 rounded-pill ${actions.isSaved(card) ? 'bg-white/30' : GLASS} ${RIM} px-4 py-2.5 text-[15px] font-semibold text-white`}
              >
                <span>{actions.title(card)}</span>
                <span className="text-[13px] font-normal text-white/65">{card.songs}</span>
              </SetButton>
            </li>
          ))}
          <li>
            <button
              type="button"
              aria-label={translateUi('dj_shelves.again')}
              title={translateUi('dj_shelves.again')}
              onClick={onShuffle}
              className={`grid size-10 place-items-center rounded-full ${GLASS} text-white transition-transform duration-200 hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-key motion-reduce:transition-none`}
            >
              <RefreshCw size={18} aria-hidden="true" />
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
