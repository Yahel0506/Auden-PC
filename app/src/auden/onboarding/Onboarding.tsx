import { SfArrowBack, SfPerson } from '@/components/icons/mobile';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { photoDataUrl, useProfile } from '@/auden/profile/store';
import { useNewPlaylistFlow } from '@/auden/playlists/ui/newPlaylistFlow';
import { LiquidSwitch } from '@/components/LiquidSwitch';
import { useTurnOnAutomix } from '@/shell/AutomixWarning';
import { LinkCode } from '@/auden/connect/link/LinkCode';
import { setUpFrom } from '@/auden/connect/link/link';
import { useLinkStatus } from '@/auden/connect/link/store';
import { config } from '@/config';
import { rename } from '@/party/listenTogether';
import { usePlayer } from '@/state/player';

/**
 * The first-run setup (the phone's OnboardingScreen), for a desktop window: a greeting and the listener's
 * profile, one preference, and the way in, with their music brought from elsewhere if they like.
 */
export const ONBOARDED_KEY = 'auden:onboarded';

const primary = 'w-full rounded-pill bg-white px-5 py-3 type-body-emphasized text-black transition-[scale,opacity] duration-150 active:scale-[0.98] disabled:opacity-40';
const quiet = 'rounded-pill px-4 py-2 type-callout-emphasized text-white/70 transition-colors hover:text-white';

export function Onboarding() {
  const [done, setDone] = useState(() => {
    try {
      return localStorage.getItem(ONBOARDED_KEY) === '1' || !useProfile.getState().nameIsDefault;
    } catch {
      return true;
    }
  });
  return done ? null : <Setup onDone={() => setDone(true)} />;
}

function Setup({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [fromPhone, setFromPhone] = useState(false);
  const setup = useLinkStatus((s) => s.setup);
  const [name, setName] = useState('');
  const photo = useProfile((s) => s.photo);
  const automix = usePlayer((s) => s.automix);
  const automixAsk = useTurnOnAutomix();
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (root.current?.querySelector<HTMLElement>('[data-first]') ?? root.current)?.focus();
  }, [step, fromPhone]);

  // Everything came with the phone's own: there is nothing left to ask.
  useEffect(() => {
    if (!fromPhone || setup?.state !== 'done') return;
    localStorage.setItem(ONBOARDED_KEY, '1');
    onDone();
  }, [fromPhone, setup, onDone]);

  const leavePhone = () => {
    useLinkStatus.setState({ setup: null });
    setFromPhone(false);
  };

  const finish = (bring: boolean) => {
    if (name.trim()) rename(name);
    localStorage.setItem(ONBOARDED_KEY, '1');
    onDone();
    if (bring) useNewPlaylistFlow.getState().open('import');
  };

  const shown = name.trim();
  const steps: { title: string; body: string; content?: ReactNode; footer: ReactNode }[] = [
    {
      title: translateUi('setup.profile_title'),
      body: translateUi('setup.profile_body'),
      content: (
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            className="grid size-24 place-items-center overflow-hidden rounded-full bg-white/12 transition-colors hover:bg-white/18"
            aria-label={translateUi(photo ? 'setup.change_photo' : 'setup.photo_optional')}
            title={translateUi(photo ? 'setup.change_photo' : 'setup.photo_optional')}
            onClick={() => input.current?.click()}
          >
            {photo ? <img src={photo} alt="" className="size-full object-cover" /> : <SfPerson size={40} aria-hidden />}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void photoDataUrl(file).then(useProfile.getState().setPhoto, () => {});
              e.target.value = '';
            }}
          />
          <input
            data-first
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && shown && setStep(1)}
            placeholder={translateUi('setup.name_hint')}
            aria-label={translateUi('setup.name_hint')}
            className="w-full rounded-[14px] border-0 bg-white/10 px-4 py-3 text-center type-title-3 text-white outline-none placeholder:text-white/45 focus:bg-white/16"
          />
        </div>
      ),
      footer: (
        <>
          <button type="button" className={primary} disabled={!shown} onClick={() => setStep(1)}>
            {translateUi('setup.next')}
          </button>
          {config.connectUrl && (
            <button type="button" className={quiet} onClick={() => setFromPhone(true)}>
              {translateUi('setup.from_phone')}
            </button>
          )}
          <button type="button" className={quiet} onClick={() => finish(false)}>
            {translateUi('setup.skip')}
          </button>
        </>
      ),
    },
    {
      title: translateUi('setup.preferences_title'),
      body: translateUi('setup.preferences_body'),
      content: (
        <div className="flex items-center gap-4 rounded-[18px] bg-white/10 px-4 py-3.5 text-left">
          <span className="min-w-0 flex-1">
            <span className="block type-body-emphasized">{translateUi('setup.automix')}</span>
            <span className="block type-callout text-white/65">{translateUi('setup.automix_sub')}</span>
          </span>
          <LiquidSwitch label={translateUi('setup.automix')} checked={automix} onChange={(on) => (on ? automixAsk.turnOn() : usePlayer.getState().setAutomix(false))} />
        </div>
      ),
      footer: (
        <button data-first type="button" className={primary} onClick={() => setStep(2)}>
          {translateUi('setup.next')}
        </button>
      ),
    },
    {
      title: translateUi('setup.done_title', { name: shown }),
      body: translateUi('setup.music_body'),
      footer: (
        <>
          <button data-first type="button" className={primary} onClick={() => finish(false)}>
            {translateUi('setup.enter')}
          </button>
          <button type="button" className={quiet} onClick={() => finish(true)}>
            {translateUi('setup.bring_music')}
          </button>
        </>
      ),
    },
  ];
  const failed = setup?.state === 'failed';
  const busy = setup?.state === 'restoring';
  const page = fromPhone
    ? {
        title: translateUi('setup.from_phone'),
        body: translateUi(!setup ? 'link.how' : failed ? 'setup.phone_failed' : busy ? 'setup.phone_restoring' : 'setup.phone_receiving'),
        content: !setup ? (
          <LinkCode onLinked={(_name, id) => setUpFrom(id)} />
        ) : failed ? undefined : (
          <div role="progressbar" aria-label={translateUi('setup.from_phone')} aria-valuenow={setup.state === 'receiving' ? Math.round(setup.fraction * 100) : undefined} className="h-1.5 overflow-hidden rounded-pill bg-white/15">
            <div className="h-full origin-left rounded-pill bg-white transition-transform duration-300 ease-(--spring-soft)" style={{ transform: `scaleX(${setup.state === 'receiving' ? setup.fraction : busy ? 1 : 0.04})` }} />
          </div>
        ),
        footer: failed ? (
          <button data-first type="button" className={primary} onClick={() => setUpFrom()}>
            {translateUi('setup.phone_retry')}
          </button>
        ) : null,
      }
    : steps[step]!;

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={translateUi('setup.welcome_title')}
      onKeyDown={(e) => e.key === 'Escape' && (fromPhone ? !busy && leavePhone() : finish(false))}
      className="fixed inset-0 z-(--z-web-chrome) grid place-items-center overflow-y-auto bg-[radial-gradient(120%_90%_at_20%_0%,#5b3b8c_0%,#1d1630_45%,#0b0b10_100%)] p-6 text-white outline-none"
      data-onboarding
    >
      {(fromPhone ? !busy : step > 0) && (
        <button type="button" className="glass-round glass-dark lens-40 absolute top-14 left-6 grid size-10 place-items-center" aria-label={translateUi('setup.back')} onClick={() => (fromPhone ? leavePhone() : setStep(step - 1))}>
          <SfArrowBack size={20} />
        </button>
      )}
      <div key={fromPhone ? 'phone' : step} className="animate-profile-in flex w-[min(100%,380px)] flex-col items-center gap-6 text-center motion-reduce:animate-none">
        <header>
          {step === 0 && <p className="mb-2 type-callout-emphasized text-white/60">{translateUi('setup.welcome_title')}</p>}
          <h1 className="text-[34px] leading-[1.15] font-bold text-balance">{page.title}</h1>
          <p className="mt-2 type-body text-balance text-white/70">{page.body}</p>
        </header>
        {page.content && <div className="w-full">{page.content}</div>}
        <div className="flex w-full flex-col items-center gap-2">{page.footer}</div>
        <div className={`flex gap-1.5 ${fromPhone ? 'invisible' : ''}`} aria-hidden>
          {steps.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-pill transition-all duration-300 ease-(--spring-soft) ${i === step ? 'w-5 bg-white' : 'w-1.5 bg-white/35'}`} />
          ))}
        </div>
      </div>
      {automixAsk.dialog}
    </div>
  );
}
