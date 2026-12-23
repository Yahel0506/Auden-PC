import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { enterPopup, leavePopup, menuMotion } from '@/components/popup';
import { SfChevronRight, SfClose, SfCloudOff, SfInfo, SfPartyPopper, SfPerson, SfSettings, SfShowChart, SfTransfer, SfSwitchAccount } from '@/components/icons/mobile';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { config } from '@/config';
import { useConnectSettings } from '@/auden/connect/store';
import { useYtAuth } from '@/extension/useYtAuth';
import { useSpotifyAuth } from '@/extension/useSpotifyAuth';
import { useNavigate } from 'react-router';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useHasReplay } from '@/auden/replay/ui/useReplaySummary';
import { Unfold } from '@/components/Unfold';
import { useNet } from '@/auden/offline/state';
import { LiquidSwitch } from '@/components/LiquidSwitch';
import { useParty } from '@/party/listenTogether';
import { MAX_NAME, photoDataUrl, useProfile } from './store';

const row = 'flex w-full items-center gap-3.5 px-3.5 py-3 text-start type-body text-primary hover:bg-quaternary focus-visible:bg-quaternary ';
const card = 'shrink-0 overflow-hidden rounded-[20px] bg-(--alert-field)';

function Picture({ size }: { size: number }) {
  const photo = useProfile((s) => s.photo);
  const name = useProfile((s) => s.name);
  return (
    <span className="inline-grid flex-none place-items-center overflow-hidden rounded-full bg-quaternary text-secondary" style={{ width: size, height: size }} aria-hidden="true">
      {photo ? (
        <img className="size-full object-cover" src={photo} alt="" referrerPolicy="no-referrer" />
      ) : name ? (
        <span style={{ fontSize: size * 0.45, fontWeight: 600 }}>{name.slice(0, 1).toUpperCase()}</span>
      ) : (
        <SfPerson size={size * 0.56} />
      )}
    </span>
  );
}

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

/** The account card opened up: the name and the picture, both this computer's own. */
function Edit() {
  const { name, photo, setName, setPhoto } = useProfile();
  const [draft, setDraft] = useState(name);
  const file = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  // Renaming moves the local Connect room of someone with no account (useConnectSession): say so, only then.
  const connectOn = useConnectSettings((c) => c.enabled);
  const yt = useYtAuth();
  const spotify = useSpotifyAuth();
  const noAccount = yt.state === 'ready' && !yt.auth.active && spotify.state === 'ready' && !spotify.auth.signedIn;
  const movesRoom = Boolean(config.connectUrl) && connectOn && noAccount;
  return (
    <div className="flex flex-col gap-2.5 px-3.5 pt-1 pb-3.5">
      <label className="flex flex-col gap-1 type-callout text-secondary">
        {translateUi('profile.name')}
        <input
          className="rounded-[8px] border-0 bg-page px-2.5 py-2 type-body text-primary"
          value={draft}
          maxLength={MAX_NAME}
          placeholder={translateUi('profile.default_name')}
          onChange={(e) => setDraft(e.currentTarget.value)}
          onBlur={() => setName(draft)}
          onKeyDown={(e) => e.key === 'Enter' && setName(draft)}
        />
      </label>
      <p className="type-caption-1 text-secondary">{translateUi(movesRoom ? 'profile.name_footer_room' : 'profile.name_footer')}</p>
      <div className="flex gap-3">
        <button type="button" className="type-callout-emphasized text-key" onClick={() => file.current?.click()}>
          {translateUi('profile.change_photo')}
        </button>
        {photo && (
          <button type="button" className="type-callout text-secondary hover:text-primary" onClick={() => setPhoto(null)}>
            {translateUi('profile.remove_photo')}
          </button>
        )}
      </div>
      {!photo && !failed && <p className="type-caption-1 text-secondary">{translateUi('profile.photo_none')}</p>}
      {failed && <p role="alert" className="type-caption-1 text-destructive">{translateUi('profile.photo_error')}</p>}
      <input
        ref={file}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const picked = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          setFailed(false);
          if (picked) void photoDataUrl(picked).then(setPhoto, () => setFailed(true));
        }}
      />
    </div>
  );
}

/** The account panel (AccountSheet.kt), anchored to its button in place of the phone's sheet. */
function Panel({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const navigate = useNavigate();
  const name = useProfile((s) => s.name);
  const code = useParty((s) => s.code);
  const manual = useNet((s) => s.manual);
  const hasReplay = useHasReplay();
  const [editing, setEditing] = useState(false);
  const [about, setAbout] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [at] = useState(() => {
    const rect = anchor.getBoundingClientRect();
    return { left: Math.max(8, rect.left), bottom: window.innerHeight - rect.top + 8 };
  });

  useLayoutEffect(() => {
    const el = ref.current!;
    el.focus();
    const motion = menuMotion('bottom left');
    enterPopup(el, null, motion);
    return () => leavePopup(el, motion);
  }, []);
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
        <button type="button" className={row} aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
          <Picture size={48} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate type-body-emphasized">{name || translateUi('profile.default_name')}</span>
            <span className="type-callout text-secondary">{translateUi('profile.account_sub')}</span>
          </span>
          <SfChevronRight size={14} className={`text-tertiary transition-transform duration-200 ${editing ? 'rotate-90' : ''}`} aria-hidden="true" />
        </button>
        <Unfold open={editing}><Edit /></Unfold>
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
        <Rule />
        <Row icon={<SfSwitchAccount size={19} />} label={translateUi('pc.account_integrations')} onClick={() => go('/settings/account')} />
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
        className="flex w-full min-w-0 items-center gap-2 rounded-nav px-1 py-1.5 text-start type-body-reduced text-primary hover:bg-quinary aria-expanded:bg-quinary"
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <Picture size={24} />
        <span className="min-w-0 flex-1 truncate">{name || translateUi('profile.default_name')}</span>
      </button>
      {anchor && <Panel anchor={anchor} onClose={() => setAnchor(null)} />}
    </>
  );
}
