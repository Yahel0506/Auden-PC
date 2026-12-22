import { PageHeader } from '@/components/PageHeader';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useDjSettings } from '@/auden/dj/settings';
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
            <select
              className="rounded-md bg-quinary px-2 py-1 type-callout text-primary"
              value={dj.language}
              onChange={(e) => dj.set({ language: e.target.value === 'es' ? 'es' : 'en' })}
              aria-label={translateUi('settings_page.dj_language')}
            >
              <option value="en">{translateUi('settings_page.english')}</option>
              <option value="es">{translateUi('settings_page.spanish')}</option>
            </select>
          </div>
          <div className={settingsUi.row}>
            <span className={settingsUi.rowLabel}>{translateUi('settings_page.songs_per_set')}</span>
            <span className={settingsUi.value}>{dj.blockSize}</span>
          </div>
          <div className="px-4 pb-3">
            <input
              type="range"
              min={5}
              max={12}
              step={1}
              value={dj.blockSize}
              onChange={(e) => dj.set({ blockSize: Number(e.target.value) })}
              aria-label={translateUi('settings_page.songs_per_dj_set')}
              className="w-full"
            />
          </div>
        </section>
        <p className={settingsUi.footer}>{translateUi('settings_page.start_the_dj_from_the')}</p>
      </div>
    </div>
  );
}
