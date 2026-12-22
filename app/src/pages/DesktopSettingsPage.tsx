import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Monitor } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { desktop, useDesktopSettings, useSetDesktopSettings } from '@/desktop';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

/** Desktop app window and tray/menu bar behaviour. */
export default function DesktopSettingsPage() {
  const settings = useDesktopSettings();
  const set = useSetDesktopSettings();
  const mac = desktop?.platform === 'darwin';

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('pc.desktop')} back fallback="/settings" />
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
        </section>
      </div>
    </div>
  );
}
