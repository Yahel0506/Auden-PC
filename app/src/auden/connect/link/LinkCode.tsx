import { useEffect, useId, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { join, pair, type Joining, type Pairing } from './link';
import { qrCode } from './qr';

/** What the QR says: a phone opens Auden on it, whatever camera reads it. */
const linkUri = (code: string): string => `auden://link/${code}`;

function Qr({ text }: { text: string }) {
  const cells = qrCode(text);
  const size = cells.length + 8;
  const path = cells.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join('');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="size-full" shapeRendering="crispEdges" aria-hidden>
      <path d={path} fill="#000" />
    </svg>
  );
}

type OnLinked = (name: string, id: string) => void;

/** A code to scan or type on another device; [onLinked] once one has answered it. */
export function LinkCode({ onLinked }: { onLinked: OnLinked }) {
  const [pairing, setPairing] = useState<Pairing>({ state: 'connecting' });
  const linked = useRef(onLinked);
  useEffect(() => void (linked.current = onLinked));
  useEffect(
    () =>
      pair((state) => {
        setPairing(state);
        if (state.state === 'linked') linked.current(state.name, state.id);
      }),
    [],
  );
  const code = pairing.state === 'waiting' ? pairing.code : null;
  const none = pairing.state === 'unsupported' || pairing.state === 'full';
  return (
    <div className="flex flex-col items-center gap-3">
      {!none && (
        <div className="size-48 rounded-[18px] bg-white" aria-hidden>
          {code && <Qr text={linkUri(code)} />}
        </div>
      )}
      {code && (
        <p className="font-mono text-[22px] leading-7 font-semibold tracking-[0.12em] select-text" aria-label={`${translateUi('link.code')}: ${[...code].join(' ')}`} data-link-code={code}>
          {code.slice(0, 4)} {code.slice(4)}
        </p>
      )}
      <p role="status" className="text-center text-[13px] leading-[18px] text-balance opacity-65">
        {translateUi(pairing.state === 'unsupported' ? 'link.unsupported' : pairing.state === 'full' ? 'link.full' : code ? 'link.waiting' : 'connect_ui_devicepicker_connecting')}
      </p>
    </div>
  );
}

const WHY: Record<Extract<Joining, { state: 'failed' }>['why'], string> = {
  code: 'link.bad_code',
  nobody: 'link.nobody',
  silent: 'link.silent',
  offline: 'link.offline',
  full: 'link.full',
  unsupported: 'link.unsupported',
};

/** The other way round: the code that another device shows, typed here. */
export function TypeCode({ onLinked }: { onLinked: OnLinked }) {
  const [typed, setTyped] = useState('');
  const [joining, setJoining] = useState<Joining | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const field = useId();
  useEffect(() => () => stop.current?.(), []);
  const busy = joining?.state === 'connecting';
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !typed.trim()) return;
        stop.current?.();
        stop.current = join(typed, (state) => {
          setJoining(state);
          if (state.state === 'linked') onLinked(state.name, state.id);
        });
      }}
    >
      <label htmlFor={field} className="text-[13px] leading-[18px]">
        {translateUi('link.add_type')}
      </label>
      <div className="flex gap-2">
        <input
          id={field}
          value={typed}
          maxLength={16}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ABCD 2345"
          onChange={(e) => {
            setTyped(e.currentTarget.value.toUpperCase());
            if (!busy) setJoining(null);
          }}
          className="h-8 min-w-0 flex-1 rounded-[11px] border-0 bg-(--alert-field) px-2.5 font-mono text-[14px] leading-5 tracking-[0.08em] text-primary outline-none placeholder:text-secondary"
        />
        <button type="submit" disabled={busy || !typed.trim()} className="h-8 flex-none rounded-pill bg-key px-4 text-[13px] font-medium text-white enabled:hover:brightness-110 enabled:active:brightness-90 disabled:opacity-40">
          {translateUi('link.add_join')}
        </button>
      </div>
      <p role="status" className={`min-h-4 text-[12px] leading-4 text-balance ${joining?.state === 'failed' ? 'text-destructive' : 'text-secondary'}`}>
        {busy ? translateUi('link.linking') : joining?.state === 'failed' ? translateUi(WHY[joining.why]) : ''}
      </p>
    </form>
  );
}
