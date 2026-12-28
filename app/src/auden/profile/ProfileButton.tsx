import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { flexFrom } from '@/components/liquid/glassFlex';
import { leavePopup, menuMotion, morphIn } from '@/components/popup';
import { SfChevronRight, SfClose, SfCloudOff, SfInfo, SfPartyPopper, SfSettings, SfShowChart, SfTransfer } from '@/components/icons/mobile';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useHasReplay } from '@/auden/replay/ui/useReplaySummary';
import { Unfold } from '@/components/Unfold';
import { useNet } from '@/auden/offline/state';
import { LiquidSwitch } from '@/components/LiquidSwitch';
import { useParty } from '@/party/listenTogether';
import { ProfilePicture } from './ProfilePicture';
import { useProfile } from './store';

const row = 'flex w-full items-center gap-3.5 px-3.5 py-3 text-start type-body text-primary hover:bg-quaternary focus-visible:bg-quaternary ';
const card = 'shrink-0 overflow-hidden rounded-[20px] bg-(--alert-field)';

const Rule = () => <div className="mr-3.5 ml-[52px] h-px bg-quaternary" />;

function Row({ icon, label, value, onClick, expanded }: { icon: ReactNode; label: string; value?: string | null; onClick: () => void; expanded?: boolean }) {
  return (
    <button type="button" className={row} onClick={onClick} aria-expanded={expanded}>
      <span className="grid w-[22px] place-items-center" aria-hidden="true">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {value && <span className="type-callout text-secondary">{value}</span>}
      <SfChevronRight size={14} className={`text-tertiary transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`} aria-hidden="true" />
    </button>
  );
}

/** The account panel (AccountSheet.kt), anchored to its button in place of the phone's sheet. */
function Panel({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const navigate = useNavigate();
  const name = useProfile((s) => s.name);
  const code = useParty((s) => s.code);
  const manual = useNet((s) => s.manual);
  const hasReplay = useHasReplay();
  const [about, setAbout] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [at] = useState(() => {
    const rect = anchor.getBoundingClientRect();
    return { left: Math.max(8, rect.left), bottom: Math.max(8, window.innerHeight - rect.bottom) };
  });

  useLayoutEffect(() => {
    const el = ref.current!;
    el.focus();
    const motion = menuMotion('bottom left');
    morphIn(el, null, motion, { el: anchor });
    return () => leavePopup(el, motion);
  }, [anchor]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return e.stopPropagation(), onClose(), anchor.focus();
      if (e.key !== 'Tab' || !ref.current) return;
      // The panel is portalled to the end of the page: keep Tab inside it while it is open.
      const stops = [...ref.current.querySelectorAll<HTMLElement>('button, input:not(.sr-only)')].filter((el) => !el.hasAttribute('disabled'));
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) return;
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === ref.current)) e.preventDefault(), last.focus();
      else if (!e.shiftKey && at === last) e.preventDefault(), first.focus();
    };
    window.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', key, true);
    };
  }, [anchor, onClose]);

  const go = (to: string) => {
    onClose();
    void navigate(to);
  };

  return createPortal(
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label={translateUi('profile.account')}
      data-popup-card=""
      className="glass-alert fixed z-(--z-contextual-menus) flex w-[320px] flex-col rounded-[34px] text-primary outline-none"
      onPointerDown={(event) => {
        if (!('morphing' in event.currentTarget.dataset)) flexFrom(event.currentTarget, event.nativeEvent, 'menu', 1);
      }}
      style={{ ...at, maxHeight: `calc(100dvh - ${at.bottom}px - 12px)` }}
    >
      <GlassRim />
      <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto rounded-inherit p-3.5 [scrollbar-width:none]">
      <div className="flex items-center gap-2 px-1.5 pt-0.5">
        <h2 className="min-w-0 flex-1 type-body-emphasized">{translateUi('profile.account')}</h2>
        <button type="button" className="glass-round lens-28 grid size-7 place-items-center text-primary" aria-label={translateUi('profile.close')} onClick={onClose}>
          <SfClose size={14} />
        </button>
      </div>
      <div className={card}>
        <button type="button" className={row} onClick={() => go('/settings/account')}>
          <ProfilePicture size={48} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate type-body-emphasized">{name || translateUi('profile.default_name')}</span>
            <span className="type-callout text-secondary">{translateUi('pc.account_integrations')}</span>
          </span>
          <SfChevronRight size={14} className="text-tertiary" aria-hidden="true" />
        </button>
      </div>
      <div className={card}>
        <Row icon={<SfTransfer size={19} />} label={translateUi('profile.transfer')} onClick={() => go('/transfer')} />
        <Rule />
        {hasReplay && (
          <>
            <Row icon={<SfShowChart size={19} />} label={translateUi('profile.statistics')} onClick={() => go('/replay')} />
            <Rule />
          </>
        )}
        <Row icon={<SfPartyPopper size={19} />} label={translateUi('profile.listen_together')} value={code} onClick={() => go('/settings/listen-together')} />
      </div>
      <div className={card}>
        <div className="flex items-center gap-3.5 px-3.5 py-2.5">
          <span className="grid w-[22px] place-items-center" aria-hidden="true"><SfCloudOff size={19} /></span>
          <span className="min-w-0 flex-1 truncate type-body">{translateUi('offline.mode')}</span>
          <LiquidSwitch large label={translateUi('offline.mode')} checked={manual} onChange={(on) => useNet.getState().setManual(on)} />
        </div>
      </div>
      <div className={card}>
        <Row icon={<SfInfo size={19} />} label={translateUi('profile.about')} expanded={about} onClick={() => setAbout((v) => !v)} />
        <Unfold open={about}>
          <p className="px-3.5 pb-3 pl-[52px] type-callout text-secondary">{translateUi('profile.version', { version: __APP_VERSION__ })}</p>
        </Unfold>
      </div>
      <div className={card}>
        <button type="button" className={`${row} text-key`} onClick={() => go('/settings')}>
          <SfSettings size={19} aria-hidden="true" className="mx-[1.5px]" />
          <span className="text-key">{translateUi('profile.auden_settings')}</span>
        </button>
      </div>
      </div>
    </div>,
    document.body,
  );
}

/** The sidebar's Auden account: its picture and name, opening the panel. */
export function ProfileButton() {
  const name = useProfile((s) => s.name);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        className="flex w-full min-w-0 items-center gap-2.5 rounded-[11px] px-2.5 py-1.5 text-start type-body-reduced text-primary hover:bg-quinary aria-expanded:bg-quinary"
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <ProfilePicture size={24} />
        <span className="min-w-0 flex-1 truncate transition-opacity duration-200 sm:group-data-compact/bar:opacity-0">{name || translateUi('profile.default_name')}</span>
      </button>
      {anchor && <Panel anchor={anchor} onClose={() => setAnchor(null)} />}
    </>
  );
}
