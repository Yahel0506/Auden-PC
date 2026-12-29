import { chosenLanguage, LANGUAGES, locale, setLanguage, t as translateUi } from '@/auden/backup/ui/i18n';
import { setReduceAnimation, useReduceAnimationSetting } from '@/lib/reduceMotion';
import { usePlayer } from '@/state/player';
import { SettingsPageFrame } from './SettingsFrame';
import { desktop } from '@/desktop';
import { openWhatsNew, useSoftwareUpdate } from '@/shell/softwareUpdate';
import { ChoiceRow, SettingsGroup, SettingsRow, Toggle } from './settingsKit';

const names = new Intl.DisplayNames([locale], { type: 'language' });
const LANGUAGE_OPTIONS = [
  { value: '', label: translateUi('set.language_system') },
  ...LANGUAGES.map((code) => ({ value: code, label: new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? names.of(code) ?? code })),
];

/** Settings › General, as on the phone: the app's language, lighter effects and the advanced extras. */
export default function DesktopSettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('settings_group.general')}>
      <GeneralRows />
    </SettingsPageFrame>
  );
}

export function GeneralRows() {
  const nerdStats = usePlayer((s) => s.showNerdStats);
  const reduceAnimation = useReduceAnimationSetting();
  const update = useSoftwareUpdate();
  return (
    <>
      <SettingsGroup header={translateUi('phone.settings_block_app_language')}>
        <ChoiceRow
          title={translateUi('set.language')}
          detail={translateUi('set.language_detail')}
          options={LANGUAGE_OPTIONS}
          value={chosenLanguage ?? ''}
          onChange={(code) => setLanguage(code || null)}
        />
      </SettingsGroup>
      <SettingsGroup header={translateUi('whats_new.updates')}>
        <SettingsRow title={translateUi('whats_new.title')} value={`v${__APP_VERSION__}`} chevron onClick={openWhatsNew} />
        {update && (
          <Toggle label={translateUi('whats_new.betas')} detail={translateUi('whats_new.betas_detail')} checked={update.betas} onChange={(on) => void desktop?.updates?.setBetas(on)} />
        )}
      </SettingsGroup>
      <SettingsGroup header={translateUi('phone.settings_block_effects')}>
        <Toggle label={translateUi('set.reduce_animation')} detail={translateUi('set.reduce_animation_detail')} checked={reduceAnimation} onChange={setReduceAnimation} />
      </SettingsGroup>
      <SettingsGroup header={translateUi('phone.settings_block_advanced')} footer={translateUi('phone.settings_credit_services')}>
        <Toggle
          label={translateUi('pc.show_stats_for_nerds')}
          detail={translateUi('pc.codec_bitrate_and_sample_rate_under')}
          checked={nerdStats}
          onChange={(on) => usePlayer.getState().setShowNerdStats(on)}
        />
      </SettingsGroup>
    </>
  );
}
