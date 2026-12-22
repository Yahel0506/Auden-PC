import { Play, Send, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useNet, remoteBlockedOf } from '@/auden/offline/state';
import { DjRing } from '../DjRing';
import type { DjSetCard } from '../../shelves';
import { moodColor } from './moodColor';
import { GLASS, Mosaic, SetButton, type SetActions } from './parts';

/** The hero, one set of chips (a surprise, then the moods) and the line to type to (DjScreen.kt StartBlock). */
export function StartBlock({ cards, actions, onTyped, running }: { cards: DjSetCard[]; actions: SetActions; onTyped: (text: string) => void; running: boolean }) {
  const forYou = cards.find((c) => c.kind === 'FOR_YOU');
  const surprise = cards.find((c) => c.kind === 'SURPRISE');
  const moods = cards.filter((c) => c.kind === 'MOOD');
  // The offline DJ takes no requests: there is nobody to understand them, and no line to answer with.
  const offline = useNet(remoteBlockedOf);
  return (
    <div className="mx-(--body-gutter) flex flex-col gap-3">
      {forYou && (
        <SetButton card={forYou} actions={actions} index={0} className="group/hero relative block h-[240px] w-full overflow-hidden rounded-[32px] border border-white/22 text-white">
          <Columns covers={forYou.covers} />
          <span className="absolute inset-0 bg-[linear-gradient(to_right,rgb(0_0_0/0.55),rgb(0_0_0/0.1))]" aria-hidden="true" />
          <DjRing className="absolute top-1/2 right-2 size-[150px] -translate-y-1/2" running={running} talking />
          <span className="absolute inset-y-0 left-[22px] flex w-[calc(100%-22px-140px)] flex-col justify-center">
            <span className="text-[30px] leading-[36px] font-bold">{actions.title(forYou)}</span>
            <span className="mt-1 text-[14px] leading-[18px] text-white/85">{actions.reason(forYou)}</span>
            <span className="mt-4 inline-flex h-9 w-fit items-center gap-1 rounded-pill bg-white pr-4 pl-3 text-[14px] font-semibold text-[#14121C]">
              <Play size={18} fill="currentColor" aria-hidden="true" />
              {translateUi('dj_shelves.play_short')}
            </span>
          </span>
        </SetButton>
      )}
      <div className="flex flex-wrap gap-2">
        {surprise && (
          <SetButton card={surprise} actions={actions} index={0} className="group/chip inline-flex items-center gap-2 rounded-pill bg-white px-4 py-2.5 text-[15px] font-semibold text-[#14121C]">
            <Sparkles size={18} aria-hidden="true" className="transition-transform duration-700 ease-(--spring-soft) group-active/chip:rotate-[360deg]" />
            {actions.title(surprise)}
          </SetButton>
        )}
        {moods.map((card, i) => (
          <SetButton key={card.id} card={card} actions={actions} index={i + 1} className={`inline-flex items-center gap-2 rounded-pill px-4 py-2.5 text-[15px] font-semibold text-white ${GLASS}`}>
            <span className="size-2.5 rounded-full" style={{ background: moodColor(card.mood) }} aria-hidden="true" />
            {actions.title(card)}
          </SetButton>
        ))}
      </div>
      {!offline && <AskField onSend={onTyped} />}
    </div>
  );
}

/** The hero's covers as equal columns side by side, each close to square at the hero's width; four at least, repeating when there are fewer. */
function Columns({ covers }: { covers: readonly string[] }) {
  const list = covers.length ? Array.from({ length: Math.max(4, covers.length) }, (_, i) => covers[i % covers.length]!) : [];
  if (!list.length) return <Mosaic covers={[]} className="absolute inset-0 opacity-55" />;
  return (
    <span className="absolute inset-0 flex opacity-55" aria-hidden="true">
      {list.map((src, i) => <img key={i} src={src} alt="" draggable={false} className="h-full min-w-0 flex-1 object-cover" loading="lazy" referrerPolicy="no-referrer" />)}
    </span>
  );
}

/** What the listener types to the DJ: anything it understands, an artist, a decade, a feeling. Enter or the button sends. */
function AskField({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const ready = text.trim().length > 0;
  const send = (e: FormEvent) => {
    e.preventDefault();
    const ask = text.trim();
    if (!ask) return;
    onSend(ask);
    setText('');
  };
  return (
    <form onSubmit={send} className={`flex items-center rounded-pill py-1.5 pr-1.5 pl-[18px] focus-within:border-white/60 focus-within:bg-white/20 ${GLASS}`}>
      <input
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 140))}
        placeholder={translateUi('dj_shelves.ask_hint')}
        aria-label={translateUi('dj_shelves.ask_hint')}
        className="h-[38px] min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 text-[15px] text-white shadow-none outline-none focus:outline-none focus-visible:outline-none placeholder:text-white/65"
      />
      <button
        type="submit"
        disabled={!ready}
        aria-label={translateUi('dj_shelves.ask_send')}
        className={`grid size-[38px] cursor-pointer place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-white ${ready ? 'bg-white text-[#14121C]' : 'bg-white/18 text-white/60'}`}
      >
        <Send size={19} aria-hidden="true" />
      </button>
    </form>
  );
}
