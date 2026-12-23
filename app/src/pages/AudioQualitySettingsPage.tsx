import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { ensureAddonsLoaded, useAddons } from '@/addons/store';
import { LoudnessArt, SkipSilenceArt } from '@/auden/appearance/PreviewTiles';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { MdCompress, MdEqualizer, SfAutoAwesome, SfVolumeOff } from '@/components/icons/mobile';
import { useSignedIn } from '@/data/music/queries';
import { setDownloadSettings, useDownloadSettings, type DownloadQuality } from '@/playback/download';
import { useYoutubePremium } from '@/playback/youtube/premium';
import { useAudioDsp } from '@/state/audioDsp';
import { BitPerfectSettings } from './BitPerfectSettings';
import EqualizerSettingsPage from './EqualizerSettingsPage';
import { ChoiceRow, SettingsGroup, SettingsPageFrame, SettingsRow, Toggle } from './settingsKit';

const QUALITIES: { value: DownloadQuality; label: string; detail: string }[] = [
  { value: 'auto', label: translateUi('pc.auto'), detail: translateUi('ui.uses_a_download_capable_addon_when_avail') },
  { value: 'lossless', label: translateUi('pc.lossless_addons'), detail: translateUi('set.dl_lossless') },
  { value: 'high', label: translateUi('pc.high_youtube'), detail: translateUi('set.dl_high') },
  { value: 'standard', label: translateUi('pc.standard_128_kbps'), detail: translateUi('set.dl_standard') },
];

/** Settings › Audio quality, as on the phone: what a song is played and kept in, and what is done to its sound; the Equalizer is `?equalizer`. */
export default function AudioQualitySettingsPage() {
  const [params] = useSearchParams();
  if (params.has('equalizer')) return <EqualizerSettingsPage />;
  return (
    <SettingsPageFrame title={translateUi('settings_group.audio')}>
      <AudioQualityRows />
    </SettingsPageFrame>
  );
}

export function AudioQualityRows() {
  const dsp = useAudioDsp();
  const quality = useDownloadSettings((s) => s.quality);
  const signedIn = useSignedIn();
  const premium = useYoutubePremium((s) => s.enabled);
  const setPremium = useYoutubePremium((s) => s.setEnabled);
  return (
    <>
      {/* A claim about the account: only a signed-in session is offered the higher rung. */}
      {signedIn && (
        <SettingsGroup header={translateUi('phone.transfer_yt_music')}>
          <Toggle
            label={translateUi('pc.youtube_premium_audio')}
            detail={translateUi('pc.i_have_premium_stream_the_higher')}
            icon={<SfAutoAwesome size={22} />}
            checked={premium}
            onChange={setPremium}
          />
        </SettingsGroup>
      )}
      <SettingsGroup header={translateUi('phone.settings_block_aq_streaming')}>
        <SourcesRow />
      </SettingsGroup>
      <SettingsGroup header={translateUi('phone.settings_block_aq_downloads')}>
        <ChoiceRow title={translateUi('pc.download_quality')} options={QUALITIES} value={quality} onChange={(value) => setDownloadSettings({ quality: value })} />
      </SettingsGroup>
      <BitPerfectSettings />
      <SettingsGroup header={translateUi('phone.settings_block_sound_effects')} footer={translateUi('audio.bit_perfect_note')}>
        <SettingsRow
          title={translateUi('audio.equalizer')}
          detail={translateUi('audio.equalizer_footer')}
          icon={<MdEqualizer size={22} />}
          value={translateUi(dsp.equalizerEnabled ? 'audio.equalizer_row_on' : 'audio.equalizer_row_off')}
          to="/settings/audio?equalizer"
        />
        <Toggle
          label={translateUi('audio.loudness_normalization')}
          detail={translateUi('audio.loudness_normalization_subtitle')}
          icon={<MdCompress size={22} />}
          checked={dsp.loudnessNormalization}
          onChange={(on) => dsp.set({ loudnessNormalization: on })}
          under={<LoudnessArt on={dsp.loudnessNormalization} />}
        />
        <Toggle
          label={translateUi('audio.skip_silence')}
          detail={translateUi('audio.skip_silence_subtitle')}
          icon={<SfVolumeOff size={22} />}
          checked={dsp.skipSilence}
          onChange={(on) => dsp.set({ skipSilence: on })}
          under={<SkipSilenceArt on={dsp.skipSilence} />}
        />
      </SettingsGroup>
    </>
  );
}

/** Where songs come from: the addons, with how many are on. */
function SourcesRow() {
  const sources = useAddons((s) => s.sources);
  const loaded = useAddons((s) => s.loaded);
  useEffect(() => void ensureAddonsLoaded(), []);
  const on = sources.filter((s) => s.enabled).length;
  const value = !loaded ? null : sources.length === 0 ? translateUi('set.none') : translateUi('set.count_on', { count: on });
  return <SettingsRow to="/settings/addons" title={translateUi('phone.source')} value={value} keywords={`${translateUi('pc.addons')} ${translateUi('pc.sources')}`} />;
}
