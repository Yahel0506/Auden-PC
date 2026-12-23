import { MdCast, MdCompress, MdEqualizer, MdMemory, MdPhoneAndroid, MdRefresh, MdSpeaker, SfChevronRight, SfGraphicEq, SfHistory, SfMusicNote, SfPerformance, SfPlaylistPlay, SfSurroundSound, SfVolumeUp, SfWaves } from '@/components/icons/mobile';
import { Link } from 'react-router';

import { useAudioDsp, type AutomixPerformance } from '@/state/audioDsp';
import { useConnectSettings } from '@/auden/connect/store';
import { AddonsLinkRow } from './SettingsPage';
import { TransitionArt } from '@/auden/appearance/PreviewTiles';
import { t as translateUi } from '@/auden/backup/ui/i18n';

import { useEffect, useMemo } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { Select } from '@/components/Select';
import { config } from '@/config';
import {
  BIT_PERFECT_HIDDEN,
  isBitPerfectBypassActive,
  isBitPerfectEligibleDevice,
  isBluetoothOutputDevice,
  useDesktopSettings,
  useExclusiveCapabilities,
  useExclusiveDevices,
  useExclusiveSupported,
  useSetDesktopSettings,
} from '@/desktop';
import { useParty } from '@/party/listenTogether';
import { AUTOMIX_BARS } from '@/playback/automix/choices';
import { useTurnOnAutomix } from '@/shell/AutomixWarning';
import { BitPerfectMark } from '@/shell/QualityBadge';
import { CROSSFADE_CHOICES, usePlayer } from '@/state/player';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

const AUTO_EXTERNAL_VALUE = '__auto__';

function formatRateKhz(hz: number): string {
  if (!hz) return '';
  const khz = hz / 1000;
  return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
}

/** Playback settings: autoplay, crossfade, automix, nerd stats, and experimental direct DAC output. */
export default function PlaybackSettingsPage({ part = 'playback' }: { part?: 'playback' | 'audio' }) {
  const autoplay = usePlayer((s) => s.autoplay);
  const crossfadeSec = usePlayer((s) => s.crossfadeSec);
  const automix = usePlayer((s) => s.automix);
  const automixBars = usePlayer((s) => s.automixBars);
  const showNerdStats = usePlayer((s) => s.showNerdStats);
  const syncSong = usePlayer((s) => s.syncSong);
  const { setAutoplay, setCrossfade, setAutomixBars, setShowNerdStats, setSyncSong } = usePlayer.getState();
  const automixWarning = useTurnOnAutomix();
  const dsp = useAudioDsp();

  const settings = useDesktopSettings();
  const set = useSetDesktopSettings();
  const capabilities = useExclusiveCapabilities();
  const caps = capabilities.data;
  const exclusiveSupported = useExclusiveSupported();
  const exclusiveOn = settings.data?.bitPerfectAudio ?? false;
  const deviceId = settings.data?.bitPerfectDeviceId ?? null;
  const exclusiveState = usePlayer((s) => s.exclusiveState);
  // Windows-only (WASAPI Exclusive): macOS and Linux never see this section.
  // Hidden for now (BIT_PERFECT_HIDDEN in desktop.ts).
  const supportsPlatformAudio = !BIT_PERFECT_HIDDEN && config.desktop && caps?.backend === 'wasapi';

  const devices = useExclusiveDevices(Boolean(supportsPlatformAudio && exclusiveSupported.data));

  useEffect(() => {
    if (!supportsPlatformAudio || !exclusiveSupported.data || typeof navigator === 'undefined' || !navigator.mediaDevices) return;
    const onChange = () => void devices.refetch();
    navigator.mediaDevices.addEventListener?.('devicechange', onChange);
    return () => navigator.mediaDevices.removeEventListener?.('devicechange', onChange);
  }, [devices, exclusiveSupported.data, supportsPlatformAudio]);

  const deviceOptions = useMemo(() => {
    const list = devices.data ?? [];
    const options: { value: string; label: string }[] = [
      { value: AUTO_EXTERNAL_VALUE, label: translateUi('pc.auto_external_dac_speaker') },
    ];
    const selectable = list.filter(isBitPerfectEligibleDevice);
    for (const d of selectable) {
      const tags: string[] = [];
      if (d.isExternal) tags.push(/usb/i.test(d.enumerator) ? 'USB' : 'External');
      if (d.isDefault) tags.push('Default');
      const suffix = tags.length ? ` · ${tags.join(', ')}` : '';
      options.push({ value: d.id, label: `${d.name}${suffix}` });
    }
    if (deviceId && !selectable.some((d) => d.id === deviceId)) {
      options.push({ value: deviceId, label: translateUi('pc.disconnected_unsupported_device') });
    }
    return options;
  }, [deviceId, devices.data]);

  const activeSummary = useMemo(() => {
    if (caps && !caps.supported) {
      return caps.reason ?? `${caps.backendLabel} unavailable on ${caps.osName}`;
    }
    if (!exclusiveOn) return 'Off — standard system audio mixer';
    if (exclusiveState?.active) {
      return `Active (${caps?.backendLabel ?? 'Direct'}): ${exclusiveState.deviceName} · ${exclusiveState.outputBitDepth}-bit / ${formatRateKhz(exclusiveState.outputSampleRateHz)}`;
    }
    const list = devices.data ?? [];
    const extCount = list.filter(isBitPerfectEligibleDevice).length;
    if (!deviceId && list.some((d) => d.isDefault && isBluetoothOutputDevice(d)) && extCount === 0) {
      return 'Paused on Bluetooth output — Bit-Perfect is disabled for Bluetooth';
    }
    if (!deviceId && extCount === 0) {
      return translateUi('ui.waiting_for_an_external_speaker_or_usb_d');
    }
    return 'Standby — engages automatically on Lossless, Addon, or local audio tracks';
  }, [caps, deviceId, devices.data, exclusiveOn, exclusiveState]);

  const mixerBypassed = isBitPerfectBypassActive({
    bitPerfectAudio: exclusiveOn,
    supported: Boolean(supportsPlatformAudio && exclusiveSupported.data),
    exclusiveActive: Boolean(exclusiveState?.active),
    deviceId,
    devices: devices.data ?? [],
  });

  // In a Listen Together party every track change is a straight cut (state/player.ts, syncPartyMixing).
  const preferMusicOnly = usePlayer((state) => state.preferMusicOnly);
  const connectEnabled = useConnectSettings((state) => state.enabled);
  const setConnectEnabled = useConnectSettings((state) => state.setEnabled);
  const inParty = useParty((state) => !!state.code);
  const mixingHeld = mixerBypassed || inParty;

  const reloadForModeSwitch = () => {
    void import('@/state/player').then((m) => m.rebindAudioOutputMode());
  };

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi(part === 'audio' ? 'settings_group.audio' : 'pc.playback')} back fallback="/settings" />
      <div className={settingsUi.body}>
        {part === 'audio' && (
          <section className={settingsUi.group}>
            <AddonsLinkRow />
          </section>
        )}
        {part === 'audio' && (
          <>
            <h2 className={settingsUi.sectionHeader}>{translateUi('audio.section_sound')}</h2>
            <section className={settingsUi.group}>
              <Link to="/settings/audio?equalizer" className={`${settingsUi.controlRow} no-underline`}>
                <span className={settingsUi.rowIcon} aria-hidden="true">
                  <MdEqualizer size={18} />
                </span>
                <span className={settingsUi.rowText}>
                  <span>{translateUi('audio.equalizer')}</span>
                  <span className={settingsUi.rowDetail}>{translateUi('audio.equalizer_footer')}</span>
                </span>
                <span className={settingsUi.value}>
                  {translateUi(dsp.equalizerEnabled ? 'audio.equalizer_row_on' : 'audio.equalizer_row_off')}
                  <SfChevronRight size={16} aria-hidden="true" />
                </span>
              </Link>
              <Toggle
                label={translateUi('audio.loudness_normalization')}
                detail={translateUi('audio.loudness_normalization_subtitle')}
                icon={<SfVolumeUp size={18} />}
                checked={dsp.loudnessNormalization}
                onChange={(on) => dsp.set({ loudnessNormalization: on })}
              />
              <Toggle
                label={translateUi('audio.skip_silence')}
                detail={translateUi('audio.skip_silence_subtitle')}
                icon={<SfWaves size={18} />}
                checked={dsp.skipSilence}
                onChange={(on) => dsp.set({ skipSilence: on })}
              />
            </section>
            <p className={settingsUi.footer}>{translateUi('audio.bit_perfect_note')}</p>
          </>
        )}
        {part === 'playback' && (
          <>
        <h2 className={settingsUi.sectionHeaderFirst}>{translateUi('settings_group.transitions')}</h2>
        <section className={settingsUi.group}>
          <label
            className={`${settingsUi.controlRow} ${mixingHeld ? 'cursor-not-allowed opacity-50 hover:bg-transparent' : ''}`}
          >
            <span className={settingsUi.rowIcon} aria-hidden="true">
              <SfGraphicEq size={18} />
            </span>
            <span className={settingsUi.rowText}>
              <span>{translateUi('pc.crossfade')}</span>
              {mixerBypassed ? (
                <span className={settingsUi.rowDetail}>{translateUi('pc.unavailable_while_bit_perfect_dac_output')}</span>
              ) : (
                inParty && <span className={settingsUi.rowDetail}>{translateUi('pc.off_during_a_listen_together_party')}</span>
              )}
            </span>
            <Select<number | 'automix'>
              label={translateUi('pc.crossfade')}
              value={automix ? 'automix' : crossfadeSec}
              disabled={mixingHeld}
              options={[
                ...CROSSFADE_CHOICES.map((seconds) => ({ value: seconds, label: seconds === 0 ? translateUi('up_next.crossfade_off') : translateUi('up_next.crossfade_seconds', { count: seconds }) })),
                { value: 'automix', label: translateUi('up_next.automix') },
              ]}
              onChange={(value) => (value === 'automix' ? automixWarning.turnOn() : setCrossfade(value))}
            />
          </label>
          {/* Two songs crossing over: how long they overlap (the phone's drawing under Transitions). */}
          <div className="flex justify-center px-4 pb-3">
            <TransitionArt seconds={automix ? 12 : crossfadeSec} />
          </div>
          {automixWarning.dialog}
          {automix && (
            <label
              className={`${settingsUi.controlRow} ${mixingHeld ? 'cursor-not-allowed opacity-50 hover:bg-transparent' : ''}`}
            >
              <span className={settingsUi.rowIcon} aria-hidden="true">
                <MdCompress size={18} />
              </span>
              <span className={settingsUi.rowText}>
                <span>{translateUi('pc.blend_length')}</span>
                {mixerBypassed ? (
                  <span className={settingsUi.rowDetail}>{translateUi('pc.resumes_automatically_when_switching_back_to')}</span>
                ) : (
                  inParty && <span className={settingsUi.rowDetail}>{translateUi('pc.resumes_when_you_leave_the_party')}</span>
                )}
              </span>
              <Select
                label={translateUi('pc.blend_length')}
                value={automixBars}
                disabled={mixingHeld}
                options={AUTOMIX_BARS.map((bars) => ({ value: bars, label: translateUi('pc.up_to_bars_bars', { bars }) }))}
                onChange={setAutomixBars}
              />
            </label>
          )}
        </section>
        {automix && (
          <section className={`${settingsUi.group} mt-3 ${mixingHeld ? 'pointer-events-none opacity-50' : ''}`}>
            <label className={settingsUi.controlRow}>
              <span className={settingsUi.rowIcon} aria-hidden="true">
                <MdMemory size={18} />
              </span>
              <span className={settingsUi.rowText}>
                <span>{translateUi('audio.automix_performance')}</span>
                <span className={settingsUi.rowDetail}>{translateUi(`audio.mode_${dsp.automixPerformance.toLowerCase()}_detail`)}</span>
              </span>
              <Select<AutomixPerformance>
                label={translateUi('audio.automix_performance')}
                value={dsp.automixPerformance}
                options={(['EFFICIENT', 'BALANCED', 'PERFORMANCE'] as const).map((value) => ({ value, label: translateUi(`audio.automix_mode_${value.toLowerCase()}`) }))}
                onChange={(automixPerformance) => dsp.set({ automixPerformance })}
              />
            </label>
          </section>
        )}
        {automix && (
          <p className={`${settingsUi.footer} ${mixingHeld ? 'opacity-50' : ''}`}>
            {translateUi('pc.automix_finds_each_song_s_tempo')}
          </p>
        )}

        <h2 className={settingsUi.sectionHeader}>{translateUi('settings_group.queue')}</h2>
        <section className={settingsUi.group}>
          <Toggle
            label={translateUi('pc.autoplay')}
            detail={translateUi('pc.when_the_queue_ends_keep_playing')}
            icon={<SfPlaylistPlay size={18} />}
            checked={autoplay}
            onChange={setAutoplay}
          />
          <Toggle
            label={translateUi('audio.dont_repeat_songs')}
            detail={translateUi('audio.dont_repeat_songs_subtitle')}
            icon={<SfHistory size={18} />}
            checked={dsp.dontRepeatSuggestions}
            onChange={(on) => dsp.set({ dontRepeatSuggestions: on })}
          />
        </section>

        <h2 className={settingsUi.sectionHeader}>{translateUi('settings_group.versions')}</h2>
        <section className={settingsUi.group}>
          <Toggle
            label={translateUi('pc.prefer_music_only')}
            detail={translateUi('pc.music_videos_play_their_catalogue_song')}
            icon={<SfMusicNote size={18} />}
            checked={preferMusicOnly}
            onChange={(on) => usePlayer.getState().setPreferMusicOnly(on)}
          />
          <Toggle
            label={translateUi('audio.smart_version_alignment')}
            detail={translateUi('audio.smart_version_alignment_subtitle')}
            icon={<SfSurroundSound size={18} />}
            checked={dsp.smartVersionAlignment}
            onChange={(on) => dsp.set({ smartVersionAlignment: on })}
          />
        </section>

        <h2 className={settingsUi.sectionHeader}>{translateUi('settings_group.devices')}</h2>
        <section className={settingsUi.group}>
          {config.desktop && config.connectUrl && (
            <Toggle
              label={translateUi('settings_page.play_on_my_other_devices')}
              detail={translateUi('settings_page.shows_your_other_devices_with')}
              icon={<MdCast size={18} />}
              checked={connectEnabled}
              onChange={setConnectEnabled}
            />
          )}
          <Toggle
            label={translateUi('pc.sync_song')}
            detail={translateUi('pc.sync_your_song_across_desktop_and')}
            icon={<MdPhoneAndroid size={18} />}
            checked={syncSong}
            onChange={setSyncSong}
          />
        </section>
        {/* The desktop app keeps it in General; without that page it stays here. */}
        {!config.desktop && (
          <section className={`${settingsUi.group} mt-8`}>
            <Toggle
              label={translateUi('pc.show_stats_for_nerds')}
              detail={translateUi('pc.codec_bitrate_and_sample_rate_under')}
              icon={<SfPerformance size={18} />}
              checked={showNerdStats}
              onChange={setShowNerdStats}
            />
          </section>
        )}
          </>
        )}

        {part === 'audio' && supportsPlatformAudio && (
          <div className="mt-5">
            <h2 className={settingsUi.sectionHeader}>
              {translateUi('pc.experimental_bit_perfect_audio')}{caps?.osName ?? translateUi('pc.desktop')})
            </h2>
            <section className={settingsUi.group}>
              <Toggle
                label={translateUi('pc.backend_pass_through', { backend: caps?.backendLabel ?? 'Exclusive' })}
                detail={
                  translateUi('pc.bypass_the_windows_audio_mixer_and')
                }
                icon={<BitPerfectMark className="h-3 w-[18px]" />}
                checked={exclusiveOn}
                disabled={!exclusiveSupported.data}
                onChange={(on) => {
                  set.mutate({ bitPerfectAudio: on }, { onSuccess: reloadForModeSwitch });
                }}
              />

              {(exclusiveSupported.data || !caps?.supported) && (
                <>
                  {exclusiveSupported.data && (
                    <label className={settingsUi.controlRow}>
                      <span className={settingsUi.rowIcon} aria-hidden="true">
                        <MdSpeaker size={18} />
                      </span>
                      <span className={settingsUi.rowLabel}>{translateUi('pc.output_dac_speaker')}</span>
                      <Select<string>
                        label={translateUi('pc.output_dac_speaker')}
                        value={deviceId ?? AUTO_EXTERNAL_VALUE}
                        options={deviceOptions}
                        onChange={(next) => {
                          const normalized = next === AUTO_EXTERNAL_VALUE ? null : next;
                          set.mutate({ bitPerfectDeviceId: normalized }, { onSuccess: reloadForModeSwitch });
                        }}
                      />
                    </label>
                  )}

                  <div className={settingsUi.controlRow}>
                    <span className={settingsUi.rowIcon} aria-hidden="true">
                      <MdRefresh size={18} />
                    </span>
                    <span className={settingsUi.rowLabel}>
                      <span className="block">{translateUi('pc.status')}</span>
                      <span className="mt-0.5 block type-caption-1 font-normal text-secondary">{activeSummary}</span>
                    </span>
                    {exclusiveSupported.data && (
                      <button
                        type="button"
                        className="cursor-pointer squircle-[6px] bg-quaternary px-2.5 py-1 type-caption-1 text-primary hover:brightness-125"
                        onClick={() => void devices.refetch()}
                      >
                        {translateUi('pc.refresh')}
                      </button>
                    )}
                  </div>
                </>
              )}
            </section>
            <p className={settingsUi.footer}>
              {translateUi('pc.experimental_windows_feature_while_wasapi_exclusive')}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
