import { useEffect, useId, useState, type FormEvent } from 'react';
import type { ConnectPlatform } from '@bitchord/shared/auden-connect';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton } from '@/components/Dialog';
import { BcPlus, MdDevices, SfPencil } from '@/components/icons/mobile';
import { Unfold } from '@/components/Unfold';
import { deviceId } from '@/party/listenTogether';
import { Toggle, useAnswers } from '@/pages/settingsKit';
import { settingsUi } from '@/pages/settingsStyles';
import { toast } from '@/state/toast';
import { useConnect } from '../store';
import { CONNECT_PLATFORM_ICONS } from '../ui/RemoteOutput';
import { deviceName } from '../session';
import { LinkCode, TypeCode } from './LinkCode';
import { leave, ready, remove, rename } from './link';
import type { Member } from './network';
import { isLinked, useLink, useLinkStatus, useMembers } from './store';

/*
 * The devices of the network (AUD-79): this computer first, then the others with whether they are there. Each row opens
 * into the place to rename it and to take it out, from here, whichever it is. The same rows are in Settings and in the
 * dialog that the audio output opens; the colours are the ones of where they are.
 */

const icon = (plat: string) => {
  const Icon = CONNECT_PLATFORM_ICONS[plat as ConnectPlatform] ?? MdDevices;
  return <Icon size={18} aria-hidden />;
};

/** Reached by its own channel, or seen in the room where they play: one from before the network talks to one device only. */
function useOnline(): (id: string) => boolean {
  const linked = useLinkStatus((s) => s.online);
  const room = useConnect((s) => s.devices);
  return (id) => linked.includes(id) || room.some((d) => d.online && d.deviceId === id);
}

type Look = 'settings' | 'dialog';
const ROW: Record<Look, { line: string; hover: string; detail: string; field: string; pad: string }> = {
  settings: { line: 'settings-row relative', hover: 'px-4 hover:bg-(--set-hover)', detail: 'text-(--set-muted)', field: 'bg-(--segmentTrack) text-(--set-ink) placeholder:text-(--set-muted)', pad: 'px-4' },
  dialog: { line: 'border-t border-(--menu-separator) first:border-t-0', hover: 'hover:opacity-70 transition-opacity duration-150', detail: 'text-secondary', field: 'bg-(--alert-field) text-primary placeholder:text-secondary', pad: '' },
};

function DeviceRow({ device, look, open, onOpen }: { device: Member; look: Look; open: boolean; onOpen(open: boolean): void }) {
  const mine = device.id === deviceId();
  const online = useOnline()(device.id);
  const style = ROW[look];
  const state = translateUi(mine ? 'link.this_device' : online ? 'pc.connected' : 'local_library_page.access_not_connected');
  return (
    <div className={style.line} data-device={device.id}>
      <Unfold open={!open}>
        <button type="button" className={`flex min-h-12 w-full items-center py-2 text-start text-[13px] leading-[18px] ${style.hover}`} aria-label={translateUi('link.edit', { name: device.name })} onClick={() => onOpen(true)}>
          <span className="me-3 grid size-[18px] flex-none place-items-center">{icon(device.plat)}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate">{device.name}</span>
            <span className={`flex items-center gap-1.5 text-[12px] leading-4 ${style.detail}`}>
              {!mine && online && <span className="size-1.5 rounded-full bg-green" aria-hidden />}
              {state}
            </span>
          </span>
          <SfPencil size={14} aria-hidden className={`ms-3 flex-none ${style.detail}`} />
        </button>
      </Unfold>
      <Unfold open={open}>
        <DeviceEditor device={device} look={look} onDone={() => onOpen(false)} />
      </Unfold>
    </div>
  );
}

function DeviceEditor({ device, look, onDone }: { device: Member; look: Look; onDone(): void }) {
  const mine = device.id === deviceId();
  // Alone there is nothing to leave.
  const linked = useLink(isLinked);
  const [name, setName] = useState(device.name);
  const [asking, setAsking] = useState(false);
  const field = useId();
  const style = ROW[look];
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onDone();
    void rename(device.id, name);
  };
  const quiet = look === 'settings' ? settingsUi.secondaryButton : 'h-7 flex-none rounded-pill bg-(--alert-quiet) px-3.5 text-[13px] leading-5 font-medium whitespace-nowrap hover:brightness-110';
  return (
    <form
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        e.nativeEvent.stopImmediatePropagation();
        onDone();
      }}
      className={`py-3 text-[13px] leading-[18px] ${style.pad}`}
    >
      {asking ? (
        <div role="alert">
          <p className="font-semibold">{translateUi(mine ? 'link.leave_title' : 'link.remove_title', { name: device.name })}</p>
          <p className={`mt-0.5 ${style.detail}`}>{translateUi(mine ? 'link.leave_body' : 'link.remove_body')}</p>
        </div>
      ) : (
        <>
          <label htmlFor={field} className={`mb-1.5 block text-[12px] leading-4 ${style.detail}`}>
            {translateUi('link.name')}
          </label>
          <input id={field} autoFocus value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.currentTarget.value)} className={`h-8 w-full rounded-[11px] border-0 px-2.5 text-[13px] leading-5 outline-none ${style.field}`} />
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!asking && linked && (
          <button type="button" className="me-auto text-[13px] text-destructive hover:opacity-70" onClick={() => setAsking(true)}>
            {translateUi(mine ? 'link.leave' : 'link.remove')}
          </button>
        )}
        <button type="button" className={`ms-auto ${quiet}`} onClick={asking ? () => setAsking(false) : onDone}>
          {translateUi('ui.cancel')}
        </button>
        {asking ? (
          <button type="button" className="h-7 flex-none rounded-pill bg-destructive px-3.5 text-[13px] leading-5 font-medium text-white hover:brightness-110" onClick={() => (onDone(), void (mine ? leave() : remove(device.id)))}>
            {translateUi(mine ? 'link.leave_yes' : 'link.remove_yes')}
          </button>
        ) : (
          <button type="submit" className={settingsUi.primaryButton} disabled={!name.trim()}>
            {translateUi('acct.save')}
          </button>
        )}
      </div>
    </form>
  );
}

/** Every device, one of them open at a time. A computer that is in no network yet is one of itself. */
function DeviceRows({ look }: { look: Look }) {
  const members = useMembers();
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => void ready(), [members.length]);
  const rows = members.length ? members : [{ id: deviceId(), plat: 'pc', name: deviceName(), in: true, t: 0, d: '', nt: 0, nd: '' } satisfies Member];
  return rows.map((m) => <DeviceRow key={m.id} device={m} look={look} open={open === m.id} onOpen={(on) => setOpen(on ? m.id : null)} />);
}

/** A code to give the other device, or the one it shows typed here. */
function AddDevice({ onDone }: { onDone(): void }) {
  const linked = (name: string) => {
    toast(translateUi('link.done', { name }));
    onDone();
  };
  return (
    <>
      <LinkCode onLinked={linked} />
      <div className="border-t border-(--menu-separator) pt-3">
        <TypeCode onLinked={linked} />
      </div>
    </>
  );
}

const AddDialog = ({ onClose, onBack }: { onClose(): void; onBack?(): void }) => (
  <Dialog title={translateUi('link.add')} description={translateUi('link.add_how')} onClose={onClose} onBack={onBack} actions={<DialogButton onClick={onClose}>{translateUi('ui.cancel')}</DialogButton>} width={380}>
    <AddDevice onDone={onBack ?? onClose} />
  </Dialog>
);

/** From the audio output: the devices, and adding one. With none yet, straight to the code. */
export function NetworkDialog({ onClose }: { onClose(): void }) {
  const [had] = useState(isLinked);
  const [adding, setAdding] = useState(!had);
  if (adding) return <AddDialog onClose={onClose} onBack={had ? () => setAdding(false) : undefined} />;
  return (
    <Dialog
      title={translateUi('link.title')}
      onClose={onClose}
      width={400}
      actions={
        <>
          <DialogButton onClick={() => setAdding(true)}>{translateUi('link.add')}</DialogButton>
          <DialogButton tone="primary" onClick={onClose}>
            {translateUi('profile.close')}
          </DialogButton>
        </>
      }
    >
      <div className="flex flex-col">
        <DeviceRows look="dialog" />
      </div>
      <p className="type-[400_12px/16px] text-secondary">{translateUi('link.names_footer')}</p>
    </Dialog>
  );
}

/** Settings › Playback › Devices. */
export function NetworkSettings() {
  const linked = useLink(isLinked);
  const { sync, setSync } = useLink();
  const [adding, setAdding] = useState(false);
  const found = useAnswers(translateUi('link.title'), translateUi('link.add'), translateUi('link.manage'));
  return (
    <>
      {found && <DeviceRows look="settings" />}
      {found && (
        <button type="button" className={`${settingsUi.row} w-full justify-start! text-key! hover:bg-(--set-hover)`} onClick={() => setAdding(true)}>
          <span className="me-3 grid size-[18px] flex-none place-items-center">
            <BcPlus size={18} aria-hidden />
          </span>
          {translateUi('link.add')}
        </button>
      )}
      {linked && <Toggle label={translateUi('link.sync')} detail={translateUi('link.sync_detail')} checked={sync} onChange={setSync} />}
      {adding && <AddDialog onClose={() => setAdding(false)} />}
    </>
  );
}
