import { useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { NetworkSettings } from '@/auden/connect/link/DeviceNetwork';
import { useConnectSettings } from '@/auden/connect/store';
import { MdMultipleStop, SfTune, SfWaves } from '@/components/icons/mobile';
import { config } from '@/config';
import { desktop, useDesktopSettings, useSetDesktopSettings } from '@/desktop';
import { useParty } from '@/party/listenTogether';
import { AUTOMIX_BARS } from '@/playback/automix/choices';
import { useTurnOnAutomix } from '@/shell/AutomixWarning';
import { MixChoiceDialog, mixDetail, mixLabel } from '@/shell/MixChoiceDialog';
import { useAudioDsp, type AutomixPerformance } from '@/state/audioDsp';
import { useMixChoice } from '@/state/mixChoice';
import { usePlayer } from '@/state/player';
import { useMixerBypassed } from './BitPerfectSettings';
import { SettingsPageFrame } from './SettingsFrame';
import { ChoiceRow, SettingsGroup, SettingsRow, SliderRow, Toggle } from './settingsKit';

const PERFORMANCE = (['EFFICIENT', 'BALANCED', 'PERFORMANCE'] as const).map((value) => ({
  value,
  label: translateUi(`audio.automix_mode_${value.toLowerCase()}`),
  detail: translateUi(`audio.mode_${value.toLowerCase()}_detail`),
}));

/** Settings › Playback, card for card as on the phone. */
export default function PlaybackSettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('pc.playback')}>
      <PlaybackRows />
    </SettingsPageFrame>
  );
}

export function PlaybackRows() {
  const autoplay = usePlayer((s) => s.autoplay);
  const crossfadeSec = usePlayer((s) => s.crossfadeSec);
  const automix = usePlayer((s) => s.automix);
  const automixBars = usePlayer((s) => s.automixBars);
  const syncSong = usePlayer((s) => s.syncSong);
  const preferMusicOnly = usePlayer((s) => s.preferMusicOnly);
  const { setAutoplay, setCrossfade, setAutomix, setAutomixBars, setSyncSong, setPreferMusicOnly } = usePlayer.getState();
  const automixWarning = useTurnOnAutomix();
  const transition = useMixChoice((s) => s.transition);
  const [choosing, setChoosing] = useState(false);
  const dsp = useAudioDsp();
  const settings = useDesktopSettings();
  const set = useSetDesktopSettings();
  const mac = desktop?.platform === 'darwin';
  const connectEnabled = useConnectSettings((s) => s.enabled);
  const setConnectEnabled = useConnectSettings((s) => s.setEnabled);
  // In a Listen Together party every track change is a straight cut (state/player.ts, syncPartyMixing).
  const inParty = useParty((s) => !!s.code);
  const mixerBypassed = useMixerBypassed();
  const held = mixerBypassed || inParty;
  const heldWhy = mixerBypassed ? translateUi('pc.unavailable_while_bit_perfect_dac_output') : inParty ? translateUi('pc.off_during_a_listen_together_party') : undefined;

  return (
    <>
      <SettingsGroup header={translateUi('phone.settings_block_transitions')} footer={automix && translateUi('pc.automix_finds_each_song_s_tempo')}>
        {/* Automix decides the overlap by itself, so the slider goes while it is on. */}
        {!automix && (
          <SliderRow
            icon={<SfWaves size={22} />}
            title={translateUi('phone.crossfade')}
            detail={heldWhy}
            text={crossfadeSec === 0 ? translateUi('phone.off') : translateUi('up_next.crossfade_seconds', { count: crossfadeSec })}
            min={0}
            max={12}
            value={crossfadeSec}
            disabled={held}
            onChange={setCrossfade}
          />
        )}
        <Toggle
          label={translateUi('phone.automix')}
          detail={automix ? (heldWhy ?? translateUi('phone.automix_enabled_subtitle')) : translateUi('phone.automix_disabled_subtitle')}
          icon={<MdMultipleStop size={22} />}
          checked={automix}
          disabled={held}
          onChange={(on) => (on ? automixWarning.turnOn() : setAutomix(false))}
        />
        {automix && (
          <SettingsRow
            title={translateUi('mix.transition')}
            detail={mixDetail(transition)}
            icon={<SfWaves size={22} />}
            value={mixLabel(transition)}
            chevron
            disabled={held}
            onClick={() => setChoosing(true)}
          />
        )}
        {automix && (
          <ChoiceRow<AutomixPerformance>
            title={translateUi('audio.automix_performance')}
            detail={translateUi('phone.automix_performance_warning')}
            icon={<SfTune size={22} />}
            options={PERFORMANCE}
            value={dsp.automixPerformance}
            onChange={(automixPerformance) => dsp.set({ automixPerformance })}
          />
        )}
        {automix && (
          <ChoiceRow
            title={translateUi('pc.blend_length')}
            options={AUTOMIX_BARS.map((bars) => ({ value: bars, label: translateUi('pc.up_to_bars_bars', { bars }) }))}
            value={automixBars}
            disabled={held}
            onChange={setAutomixBars}
          />
        )}
      </SettingsGroup>
      {automixWarning.dialog}
      {choosing && (
        <MixChoiceDialog
          chosen={transition}
          footer={translateUi('mix.footer')}
          onChoose={(choice) => useMixChoice.getState().setTransition(choice)}
          onClose={() => setChoosing(false)}
        />
      )}

      <SettingsGroup header={translateUi('phone.settings_block_queue')}>
        <Toggle label={translateUi('pc.autoplay')} detail={translateUi('pc.when_the_queue_ends_keep_playing')} checked={autoplay} onChange={setAutoplay} />
        <Toggle
          label={translateUi('audio.dont_repeat_songs')}
          detail={translateUi('audio.dont_repeat_songs_subtitle')}
          checked={dsp.dontRepeatSuggestions}
          onChange={(on) => dsp.set({ dontRepeatSuggestions: on })}
        />
        {/* The computer's "stop the music when the app is closed". */}
        {config.desktop && (
          <Toggle
            label={translateUi(mac ? 'pc.keep_in_menu_bar_when_closed' : 'pc.keep_in_system_tray_when_closed')}
            detail={translateUi(mac ? 'pc.closing_the_window_keeps_the_music_2' : 'pc.closing_the_window_keeps_the_music')}
            checked={settings.data?.closeToTray ?? true}
            onChange={(on) => set.mutate({ closeToTray: on })}
          />
        )}
      </SettingsGroup>

      <SettingsGroup header={translateUi('phone.settings_block_versions')}>
        <Toggle
          label={translateUi('pc.prefer_music_only')}
          detail={translateUi('pc.music_videos_play_their_catalogue_song')}
          checked={preferMusicOnly}
          onChange={setPreferMusicOnly}
          keywords={translateUi('pc.content_preference')}
        />
        <Toggle
          label={translateUi('audio.smart_version_alignment')}
          detail={translateUi('audio.smart_version_alignment_subtitle')}
          checked={dsp.smartVersionAlignment}
          onChange={(on) => dsp.set({ smartVersionAlignment: on })}
        />
      </SettingsGroup>

      <SettingsGroup header={translateUi('phone.settings_block_devices')}>
        {config.desktop && config.connectUrl && (
          <Toggle
            label={translateUi('settings_page.play_on_my_other_devices')}
            detail={translateUi('settings_page.shows_your_other_devices_with')}
            checked={connectEnabled}
            onChange={setConnectEnabled}
          />
        )}
        {config.desktop && config.connectUrl && connectEnabled && <NetworkSettings />}
        <Toggle label={translateUi('pc.sync_song')} detail={translateUi('pc.sync_your_song_across_desktop_and')} checked={syncSong} onChange={setSyncSong} />
      </SettingsGroup>
    </>
  );
}
