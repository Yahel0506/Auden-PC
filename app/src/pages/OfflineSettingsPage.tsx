import { BcLyrics, MdAutoAwesome, SfCloudOff, SfRadio } from '@/components/icons/mobile';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useDjSettings } from '@/auden/dj/settings';
import { OfflineVoiceRow } from '@/auden/dj/ui/OfflineVoiceRow';
import { useOfflineSettings } from '@/auden/offline/settings';
import { useNet } from '@/auden/offline/state';
import { PageHeader } from '@/components/PageHeader';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

/** Settings › Offline mode, as on the phone: the switch, what it may still stream, and the DJ's kept voice. */
export default function OfflineSettingsPage() {
  const manual = useNet((s) => s.manual);
  const streamWhenManual = useNet((s) => s.streamWhenManual);
  const lyrics = useOfflineSettings((s) => s.lyricsWhenOffline);
  const topOnly = useOfflineSettings((s) => s.topPicksOfflineOnly);
  const language = useDjSettings((s) => s.language);
  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('offline.mode')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <Toggle
            label={translateUi('offline.mode')}
            detail={translateUi('settings_group.offline_detail')}
            icon={<SfCloudOff size={18} />}
            checked={manual}
            onChange={(on) => useNet.getState().setManual(on)}
          />
          <Toggle
            label={translateUi('offline.stream_label')}
            detail={translateUi('offline.stream_detail')}
            icon={<SfRadio size={18} />}
            checked={streamWhenManual}
            onChange={(on) => useNet.getState().setStreamWhenManual(on)}
          />
        </section>
        <section className={`${settingsUi.group} mt-3`}>
          <Toggle
            label={translateUi('offline.lyrics_label')}
            detail={translateUi('offline.lyrics_detail')}
            icon={<BcLyrics size={18} />}
            checked={lyrics}
            onChange={(on) => useOfflineSettings.getState().setLyricsWhenOffline(on)}
          />
          <Toggle
            label={translateUi('offline.top_label')}
            detail={translateUi('offline.top_detail')}
            icon={<MdAutoAwesome size={18} />}
            checked={topOnly}
            onChange={(on) => useOfflineSettings.getState().setTopPicksOfflineOnly(on)}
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
