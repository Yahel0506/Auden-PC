import { useEffect, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { SettingsRow } from '@/pages/settingsKit';
import { settingsUi } from '@/pages/settingsStyles';
import { downloadPack, packReady, removePack } from '../offlineVoice';

/** The voice kept for when there is no internet: how it stands, and the action that downloads it or takes it off. */
export function OfflineVoice({ language }: { language: 'es' | 'en' }) {
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    void packReady(language).then((v) => live && setReady(v), () => live && setReady(false));
    return () => {
      live = false;
    };
  }, [language]);

  const download = async () => {
    setFailed(false);
    setProgress({ done: 0, total: 0 });
    const result = await downloadPack(language, (done, total) => setProgress({ done, total })).catch(() => ({ failed: 'unknown' }));
    setProgress(null);
    if ('failed' in result) setFailed(true);
    else setReady(true);
  };

  const note = progress
    ? translateUi('phone.offline_dj_downloading', { a: progress.done, b: progress.total })
    : failed
      ? translateUi('dj.offline_failed')
      : translateUi(ready ? 'phone.offline_dj_ready' : 'phone.offline_dj_download_subtitle');
  return (
    <SettingsRow
      title={translateUi('phone.offline_dj_section')}
      detail={note}
      trailing={
        <button
          type="button"
          className={`${settingsUi.secondaryButton} ${ready ? 'text-destructive!' : ''}`}
          disabled={!!progress}
          onClick={ready ? () => void removePack(language).then(() => setReady(false)) : () => void download()}
        >
          {translateUi(ready ? 'phone.offline_dj_delete' : 'phone.offline_dj_download')}
        </button>
      }
      keywords={translateUi('phone.offline_dj_download')}
    />
  );
}
