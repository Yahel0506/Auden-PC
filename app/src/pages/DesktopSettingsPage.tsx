import { t as translateUi } from '@/auden/backup/ui/i18n';
import { SfAnimation, SfAppearance, SfLanguage, SfPerformance } from '@/components/icons/mobile';
import { Select } from '@/components/Select';
import { chosenLanguage, LANGUAGES, locale, setLanguage } from '@/auden/backup/ui/i18n';
import { setReduceAnimation, useReduceAnimationSetting } from '@/lib/reduceMotion';
import { config } from '@/config';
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
  const reduceAnimation = useReduceAnimationSetting();
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  const languageOptions = [
    { value: '', label: translateUi('set.language_system') },
    ...LANGUAGES.map((code) => ({ value: code, label: new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? names.of(code) ?? code })),
  ];

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('settings_group.general')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <label className={settingsUi.controlRow}>
            <span className={settingsUi.rowIcon} aria-hidden="true">
              <SfLanguage size={18} />
            </span>
            <span className={settingsUi.rowText}>
              <span>{translateUi('set.language')}</span>
              <span className={settingsUi.rowDetail}>{translateUi('set.language_detail')}</span>
            </span>
            <Select
              label={translateUi('set.language')}
              value={chosenLanguage ?? ''}
              options={languageOptions}
              onChange={(code) => setLanguage(code || null)}
            />
          </label>
          <Toggle
            label={translateUi('set.reduce_animation')}
            detail={translateUi('set.reduce_animation_detail')}
            icon={<SfAnimation size={18} />}
            checked={reduceAnimation}
            onChange={setReduceAnimation}
          />
          {config.desktop && (
          <Toggle
            label={mac ? translateUi('pc.keep_in_menu_bar_when_closed') : translateUi('pc.keep_in_system_tray_when_closed')}
            detail={
              mac
                ? translateUi('pc.closing_the_window_keeps_the_music_2')
                : translateUi('pc.closing_the_window_keeps_the_music')
            }
            icon={<SfAppearance size={18} />}
            checked={settings.data?.closeToTray ?? true}
            onChange={(on) => set.mutate({ closeToTray: on })}
          />
          )}
          <Toggle
            label={translateUi('pc.show_stats_for_nerds')}
            detail={translateUi('pc.codec_bitrate_and_sample_rate_under')}
            icon={<SfPerformance size={18} />}
            checked={showNerdStats}
            onChange={(on) => usePlayer.getState().setShowNerdStats(on)}
          />
        </section>
      </div>
    </div>
  );
}
