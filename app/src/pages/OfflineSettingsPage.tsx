import { CloudOff, Radio } from 'lucide-react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useDjSettings } from '@/auden/dj/settings';
import { OfflineVoiceRow } from '@/auden/dj/ui/OfflineVoiceRow';
import { useNet } from '@/auden/offline/state';
import { PageHeader } from '@/components/PageHeader';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

/** Settings › Offline mode, as on the phone: the switch, what it may still stream, and the DJ's kept voice. */
export default function OfflineSettingsPage() {
  const manual = useNet((s) => s.manual);
  const streamWhenManual = useNet((s) => s.streamWhenManual);
  const language = useDjSettings((s) => s.language);
  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('offline.mode')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <Toggle
            label={translateUi('offline.mode')}
            detail={translateUi('settings_group.offline_detail')}
            icon={<CloudOff size={18} />}
            checked={manual}
            onChange={(on) => useNet.getState().setManual(on)}
          />
          <Toggle
            label={translateUi('offline.stream_label')}
            detail={translateUi('offline.stream_detail')}
            icon={<Radio size={18} />}
            checked={streamWhenManual}
            onChange={(on) => useNet.getState().setStreamWhenManual(on)}
          />
        </section>
        <h2 className={settingsUi.sectionHeader}>{translateUi('settings_page.auden_dj')}</h2>
        <section className={settingsUi.group}>
          <OfflineVoiceRow language={language} />
        </section>
      </div>
    </div>
  );
}
