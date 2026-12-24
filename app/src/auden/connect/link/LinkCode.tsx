import { useEffect, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton } from '@/components/Dialog';
import { toast } from '@/state/toast';
import { pair, type Pairing } from './link';
import { qrCode } from './qr';

/** What the QR says: the phone opens Auden on it, whatever camera reads it. */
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

/** A code to scan or type on the phone; [onLinked] once a phone has answered it. */
export function LinkCode({ onLinked }: { onLinked: (phone: string) => void }) {
  const [pairing, setPairing] = useState<Pairing>({ state: 'connecting' });
  const linked = useRef(onLinked);
  useEffect(() => void (linked.current = onLinked));
  useEffect(
    () =>
      pair((state) => {
        setPairing(state);
        if (state.state === 'linked') linked.current(state.phone);
      }),
    [],
  );
  const code = pairing.state === 'waiting' ? pairing.code : null;
  return (
    <div className="flex flex-col items-center gap-3">
      {pairing.state !== 'unsupported' && (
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
        {translateUi(pairing.state === 'unsupported' ? 'link.unsupported' : code ? 'link.waiting' : 'connect_ui_devicepicker_connecting')}
      </p>
    </div>
  );
}

export function LinkDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title={translateUi('link.title')} description={translateUi('link.how')} onClose={onClose} actions={<DialogButton onClick={onClose}>{translateUi('pc.cancel')}</DialogButton>} width={380}>
      <LinkCode
        onLinked={(phone) => {
          toast(translateUi('link.done', { name: phone }));
          onClose();
        }}
      />
    </Dialog>
  );
}
