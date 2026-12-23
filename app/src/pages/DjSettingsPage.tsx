import { t as translateUi } from '@/auden/backup/ui/i18n';
import { BLOCK_SIZE, useDjSettings } from '@/auden/dj/settings';
import { OfflineVoice } from '@/auden/dj/ui/OfflineVoice';
import { SettingsPageFrame } from './SettingsFrame';
import { ChoiceRow, SettingsGroup, SliderRow, Toggle } from './settingsKit';

/** Settings › Auden DJ, card for card as on the phone (SettingsCategory.DJ). */
export default function DjSettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('settings_page.auden_dj')}>
      <DjRows />
    </SettingsPageFrame>
  );
}

export function DjRows() {
  const dj = useDjSettings();
  return (
    <>
      <SettingsGroup header={translateUi('phone.offline_dj_section')} footer={translateUi('phone.offline_dj_section_footer')}>
        <OfflineVoice language={dj.language} />
      </SettingsGroup>
      <SettingsGroup header={translateUi('phone.settings_block_dj_app')}>
        <Toggle label={translateUi('phone.dj_nav_setting')} checked={dj.showTab} onChange={(showTab) => dj.set({ showTab })} />
      </SettingsGroup>
      <SettingsGroup header={translateUi('phone.settings_block_dj_voice')}>
        <Toggle label={translateUi('phone.dj_setting_voice')} detail={translateUi('settings_page.the_dj_speaks_between_sets')} checked={dj.voice} onChange={(voice) => dj.set({ voice })} />
        <ChoiceRow<'es' | 'en'>
          title={translateUi('phone.dj_setting_language')}
          options={[
            { value: 'es', label: translateUi('settings_page.spanish') },
            { value: 'en', label: translateUi('settings_page.english') },
          ]}
          value={dj.language}
          onChange={(language) => dj.set({ language })}
        />
      </SettingsGroup>
      <SettingsGroup header={translateUi('phone.settings_block_dj_sets')}>
        <SliderRow title={translateUi('phone.dj_setting_block')} text={String(dj.blockSize)} min={BLOCK_SIZE.min} max={BLOCK_SIZE.max} value={dj.blockSize} onChange={(blockSize) => dj.set({ blockSize })} />
      </SettingsGroup>
    </>
  );
}
