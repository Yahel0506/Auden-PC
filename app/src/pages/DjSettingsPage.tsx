import { PageHeader } from '@/components/PageHeader';
import { SegmentedPills } from '@/components/SegmentedPills';
import { Slider } from '@/components/Slider';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useDjSettings } from '@/auden/dj/settings';
import { OfflineVoiceRow } from '@/auden/dj/ui/OfflineVoiceRow';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

/** Settings › Auden DJ: its voice, the language it speaks and how long a set is (AppSettings.kt dj_*). */
export default function DjSettingsPage() {
  const dj = useDjSettings();
  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('settings_page.auden_dj')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <Toggle
            label={translateUi('settings_page.voice')}
            detail={translateUi('settings_page.the_dj_speaks_between_sets')}
            checked={dj.voice}
            onChange={(voice) => dj.set({ voice })}
          />
          <div className={settingsUi.row}>
            <span className={settingsUi.rowLabel}>{translateUi('settings_page.language')}</span>
            <SegmentedPills
              label={translateUi('settings_page.dj_language')}
              value={dj.language}
              options={[
                { value: 'es' as const, label: translateUi('settings_page.spanish') },
                { value: 'en' as const, label: translateUi('settings_page.english') },
              ]}
              onChange={(language) => dj.set({ language })}
            />
          </div>
          <OfflineVoiceRow language={dj.language} />
          <div className={settingsUi.row}>
            <span className={settingsUi.rowLabel}>{translateUi('settings_page.songs_per_set')}</span>
            <span className={settingsUi.value}>{dj.blockSize}</span>
          </div>
          <div className="px-4 pb-3">
            <Slider min={5} max={12} value={dj.blockSize} onChange={(blockSize) => dj.set({ blockSize })} label={translateUi('settings_page.songs_per_dj_set')} />
          </div>
        </section>
        <p className={settingsUi.footer}>{translateUi('settings_page.start_the_dj_from_the')}</p>
      </div>
    </div>
  );
}
