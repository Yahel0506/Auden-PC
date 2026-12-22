import { useEffect, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { downloadPack, packReady, removePack } from '../offlineVoice';
import { settingsUi } from '@/pages/settingsStyles';

/** The voice kept for when there is no internet: download it once, or take it off (Android: AI DJ › offline voice). */
export function OfflineVoiceRow({ language }: { language: 'es' | 'en' }) {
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

  const detail = progress?.total ? translateUi('dj.offline_progress', progress) : failed ? translateUi('dj.offline_failed') : ready ? translateUi('dj.offline_ready') : translateUi('dj.offline_detail');
  return (
    <div className={`${settingsUi.row} gap-4`}>
      <span className={settingsUi.rowText}>
        <span>{translateUi('dj.offline_title')}</span>
        <span className={settingsUi.rowDetail} role="status">{detail}</span>
      </span>
      <button
        type="button"
        disabled={!!progress}
        onClick={ready ? () => void removePack(language).then(() => setReady(false)) : () => void download()}
        className="shrink-0 rounded-pill bg-quaternary px-3 py-1 type-callout font-semibold text-primary transition-[filter] hover:brightness-125 disabled:opacity-50"
      >
        {translateUi(ready ? 'dj.offline_remove' : 'dj.offline_download')}
      </button>
    </div>
  );
}
