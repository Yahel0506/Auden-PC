import { useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SettingsRow, Toggle } from '@/pages/settingsKit';
import { settingsUi } from '@/pages/settingsStyles';
import { LinkDialog } from './LinkCode';
import { unlink } from './link';
import { useLink, useLinkStatus } from './store';

/** Settings › Playback › Devices: the phone this computer is linked to. */
export function LinkSettings() {
  const link = useLink((s) => s.link);
  const { sync, setSync } = useLink();
  const online = useLinkStatus((s) => s.phoneOnline);
  const [open, setOpen] = useState<'link' | 'unlink' | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <SettingsRow
        title={link ? link.phone.name : translateUi('link.title')}
        detail={translateUi(link ? (online ? 'pc.connected' : 'local_library_page.access_not_connected') : 'link.none')}
        keywords={translateUi('link.title')}
        trailing={
          <button type="button" className={settingsUi.secondaryButton} onClick={() => setOpen(link ? 'unlink' : 'link')}>
            {translateUi(link ? 'link.unlink' : 'link.link')}
          </button>
        }
      />
      {link && <Toggle label={translateUi('link.sync')} detail={translateUi('link.sync_detail')} checked={sync} onChange={setSync} />}
      {open === 'link' && <LinkDialog onClose={close} />}
      {open === 'unlink' && link && (
        <ConfirmDialog title={translateUi('link.unlink_title', { name: link.phone.name })} confirmLabel={translateUi('link.unlink')} cancelLabel={translateUi('pc.cancel')} destructive onCancel={close} onConfirm={() => (close(), void unlink())}>
          {translateUi('link.unlink_body')}
        </ConfirmDialog>
      )}
    </>
  );
}
