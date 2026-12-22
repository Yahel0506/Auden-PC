import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useEffect } from 'react';
import { Dialog, DialogButton } from '@/components/Dialog';
import { desktop, type UpdateSnapshot } from '@/desktop';
import { ReleaseNotes } from './ReleaseNotes';
import { closeUpdateDialog, useSoftwareUpdate, useUpdateDialog } from './softwareUpdate';

/**
 * The desktop app's Software Update popup, the Android app's
 * UpdateAvailableDialog: it opens by itself once per session for each new
 * release of TeamBitChord/BitChord-PC, and the sidebar's Update row opens it
 * again. Download Now fetches this machine's installer (progress fills the
 * bar), then Install Now runs it. Closing it never cancels a download.
 */
export function SoftwareUpdateHost() {
  const snapshot = useSoftwareUpdate();
  const open = useUpdateDialog((s) => s.open);
  const version = snapshot?.available?.version ?? null;

  useEffect(() => {
    if (!version) {
      closeUpdateDialog();
      return;
    }
    if (useUpdateDialog.getState().promptedVersion !== version) {
      useUpdateDialog.setState({ open: true, promptedVersion: version });
    }
  }, [version]);

  if (!open || !snapshot?.available) return null;
  return <UpdateDialog snapshot={snapshot} onClose={closeUpdateDialog} />;
}

const INSTALL_HINT: Record<UpdateSnapshot['installKind'], string> = {
  nsis: 'Auden will close, update and open again.',
  dmg: 'Auden will close and open the installer. Drag Auden into Applications to replace this version.',
  appimage: 'Auden will restart on the new version.',
  deb: 'Your package installer will open to finish the update.',
};

export function UpdateDialog({ snapshot, onClose }: { snapshot: UpdateSnapshot; onClose: () => void }) {
  const update = snapshot.available!;
  const { download } = snapshot;
  const name = `Auden ${update.version}`;
  const updates = desktop?.updates;
  const openRelease = () => void updates?.openRelease();

  const message =
    download.state === 'downloading'
      ? `Downloading ${name}…`
      : download.state === 'ready'
        ? `${name} is ready to install. ${INSTALL_HINT[snapshot.installKind]}`
        : download.state === 'failed'
          ? `Couldn’t download ${name}.`
          : update.asset
            ? `${name} is available to download. You have ${snapshot.currentVersion}.`
            : `${name} is available on GitHub. You have ${snapshot.currentVersion}.`;

  const actions =
    download.state === 'downloading' ? (
      <DialogButton onClick={() => void updates?.cancel()}>{translateUi('ui.cancel')}</DialogButton>
    ) : download.state === 'ready' ? (
      <>
        <DialogButton onClick={onClose}>{translateUi('ui.later')}</DialogButton>
        <DialogButton tone="primary" autoFocus onClick={() => void updates?.install()}>
          {translateUi('ui.install_now')}
        </DialogButton>
      </>
    ) : download.state === 'failed' ? (
      <>
        <DialogButton onClick={openRelease}>{translateUi('ui.open_releases_page')}</DialogButton>
        <DialogButton tone="primary" autoFocus onClick={() => void updates?.download()}>
          {translateUi('ui.try_again')}
        </DialogButton>
      </>
    ) : update.asset ? (
      <>
        <DialogButton onClick={onClose}>{translateUi('ui.remind_me_later')}</DialogButton>
        <DialogButton tone="primary" autoFocus onClick={() => void updates?.download()}>
          {translateUi('ui.download_now')}
        </DialogButton>
      </>
    ) : (
      <>
        <DialogButton onClick={onClose}>{translateUi('ui.remind_me_later')}</DialogButton>
        <DialogButton tone="primary" autoFocus onClick={openRelease}>
          {translateUi('ui.open_releases_page')}
        </DialogButton>
      </>
    );

  const fraction = download.state === 'downloading' ? download.fraction : null;

  return (
    <Dialog role="alertdialog" title={translateUi('ui.software_update')} description={message} onClose={onClose} actions={actions}>
      {(download.state === 'downloading' || download.state === 'failed') && (
        <div className="flex flex-col gap-1.5">
          <div
            className="h-1 overflow-hidden rounded-full bg-quinary"
            role="progressbar"
            aria-label={translateUi('ui.download_progress')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={fraction === null ? undefined : Math.round(fraction * 100)}
          >
            {download.state === 'downloading' && (
              <div
                className={`h-full rounded-full bg-key transition-[width] duration-150 ${fraction === null ? 'w-1/3 animate-pulse' : ''}`}
                style={fraction === null ? undefined : { width: `${fraction * 100}%` }}
              />
            )}
          </div>
          {download.state === 'failed' && <p className="type-footnote text-destructive">{download.message}</p>}
        </div>
      )}
      {update.notes && (
        <div className="flex flex-col gap-1.5 border-t border-quinary pt-3">
          <h3 className="type-subhead-emphasized text-secondary">{translateUi('ui.what_s_new')}</h3>
          <div className="max-h-[220px] overflow-y-auto overscroll-contain pe-1">
            <ReleaseNotes markdown={update.notes} />
          </div>
        </div>
      )}
    </Dialog>
  );
}
