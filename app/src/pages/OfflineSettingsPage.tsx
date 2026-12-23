import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useOfflineSettings } from '@/auden/offline/settings';
import { useNet } from '@/auden/offline/state';
import { SettingsPageFrame } from './SettingsFrame';
import { SettingsGroup, Toggle } from './settingsKit';

/** Settings › Offline mode, as on the phone: the switch by itself, then what it may still stream, then what is kept for it. */
export default function OfflineSettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('offline.mode')}>
      <OfflineRows />
    </SettingsPageFrame>
  );
}

export function OfflineRows() {
  const manual = useNet((s) => s.manual);
  const streamWhenManual = useNet((s) => s.streamWhenManual);
  const lyrics = useOfflineSettings((s) => s.lyricsWhenOffline);
  const topOnly = useOfflineSettings((s) => s.topPicksOfflineOnly);
  return (
    <>
      <SettingsGroup>
        <Toggle label={translateUi('offline.mode')} detail={translateUi('settings_group.offline_detail')} checked={manual} onChange={(on) => useNet.getState().setManual(on)} />
      </SettingsGroup>
      <SettingsGroup>
        <Toggle label={translateUi('offline.stream_label')} detail={translateUi('offline.stream_detail')} checked={streamWhenManual} onChange={(on) => useNet.getState().setStreamWhenManual(on)} />
      </SettingsGroup>
      <SettingsGroup>
        <Toggle label={translateUi('offline.lyrics_label')} detail={translateUi('offline.lyrics_detail')} checked={lyrics} onChange={(on) => useOfflineSettings.getState().setLyricsWhenOffline(on)} />
        <Toggle label={translateUi('offline.top_label')} detail={translateUi('offline.top_detail')} checked={topOnly} onChange={(on) => useOfflineSettings.getState().setTopPicksOfflineOnly(on)} />
      </SettingsGroup>
    </>
  );
}
