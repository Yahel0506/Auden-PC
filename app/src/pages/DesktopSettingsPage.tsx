import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Gauge, Monitor } from 'lucide-react';
import { usePlayer } from '@/state/player';
import { PageHeader } from '@/components/PageHeader';
import { desktop, useDesktopSettings, useSetDesktopSettings } from '@/desktop';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

/** Desktop app window and tray/menu bar behaviour. */
export default function DesktopSettingsPage() {
  const settings = useDesktopSettings();
  const set = useSetDesktopSettings();
  const mac = desktop?.platform === 'darwin';
  const showNerdStats = usePlayer((s) => s.showNerdStats);

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('settings_group.general')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <Toggle
            label={mac ? translateUi('pc.keep_in_menu_bar_when_closed') : translateUi('pc.keep_in_system_tray_when_closed')}
            detail={
              mac
                ? translateUi('pc.closing_the_window_keeps_the_music_2')
                : translateUi('pc.closing_the_window_keeps_the_music')
            }
            icon={<Monitor size={18} />}
            checked={settings.data?.closeToTray ?? true}
            onChange={(on) => set.mutate({ closeToTray: on })}
          />
          <Toggle
            label={translateUi('pc.show_stats_for_nerds')}
            detail={translateUi('pc.codec_bitrate_and_sample_rate_under')}
            icon={<Gauge size={18} />}
            checked={showNerdStats}
            onChange={(on) => usePlayer.getState().setShowNerdStats(on)}
          />
        </section>
      </div>
    </div>
  );
}
