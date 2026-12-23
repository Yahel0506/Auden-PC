import { useEffect, useMemo } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { SfUsb } from '@/components/icons/mobile';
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
import { usePlayer } from '@/state/player';
import { ChoiceRow, SettingsGroup, SettingsRow, Toggle } from './settingsKit';
import { settingsUi } from './settingsStyles';

const AUTO_EXTERNAL_VALUE = '__auto__';

function formatRateKhz(hz: number): string {
  if (!hz) return '';
  const khz = hz / 1000;
  return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
}

/** The exclusive output's state. Windows-only (WASAPI Exclusive), and hidden for now (BIT_PERFECT_HIDDEN in desktop.ts). */
function useBitPerfect() {
  const settings = useDesktopSettings();
  const caps = useExclusiveCapabilities().data;
  const supported = useExclusiveSupported().data;
  const on = settings.data?.bitPerfectAudio ?? false;
  const deviceId = settings.data?.bitPerfectDeviceId ?? null;
  const state = usePlayer((s) => s.exclusiveState);
  const offered = !BIT_PERFECT_HIDDEN && config.desktop && caps?.backend === 'wasapi';
  const devices = useExclusiveDevices(Boolean(offered && supported));
  return { caps, supported, on, deviceId, state, offered, devices };
}

/** Whether songs go straight to the DAC, where nothing can be mixed. */
export function useMixerBypassed(): boolean {
  const { on, supported, offered, state, deviceId, devices } = useBitPerfect();
  return isBitPerfectBypassActive({
    bitPerfectAudio: on,
    supported: Boolean(offered && supported),
    exclusiveActive: Boolean(state?.active),
    deviceId,
    devices: devices.data ?? [],
  });
}

/** Audio quality › Audio output. */
export function BitPerfectSettings() {
  const { caps, supported, on, deviceId, state, offered, devices } = useBitPerfect();
  const set = useSetDesktopSettings();

  useEffect(() => {
    if (!offered || !supported || typeof navigator === 'undefined' || !navigator.mediaDevices) return;
    const onChange = () => void devices.refetch();
    navigator.mediaDevices.addEventListener?.('devicechange', onChange);
    return () => navigator.mediaDevices.removeEventListener?.('devicechange', onChange);
  }, [devices, supported, offered]);

  const options = useMemo(() => {
    const selectable = (devices.data ?? []).filter(isBitPerfectEligibleDevice);
    const list = [{ value: AUTO_EXTERNAL_VALUE, label: translateUi('pc.auto_external_dac_speaker') }];
    for (const d of selectable) {
      const tags: string[] = [];
      if (d.isExternal) tags.push(/usb/i.test(d.enumerator) ? 'USB' : 'External');
      if (d.isDefault) tags.push('Default');
      list.push({ value: d.id, label: `${d.name}${tags.length ? ` · ${tags.join(', ')}` : ''}` });
    }
    if (deviceId && !selectable.some((d) => d.id === deviceId)) list.push({ value: deviceId, label: translateUi('pc.disconnected_unsupported_device') });
    return list;
  }, [deviceId, devices.data]);

  const summary = useMemo(() => {
    if (caps && !caps.supported) return caps.reason ?? `${caps.backendLabel} unavailable on ${caps.osName}`;
    if (!on) return 'Off — standard system audio mixer';
    if (state?.active) return `Active (${caps?.backendLabel ?? 'Direct'}): ${state.deviceName} · ${state.outputBitDepth}-bit / ${formatRateKhz(state.outputSampleRateHz)}`;
    const list = devices.data ?? [];
    const external = list.filter(isBitPerfectEligibleDevice).length;
    if (!deviceId && list.some((d) => d.isDefault && isBluetoothOutputDevice(d)) && external === 0) return 'Paused on Bluetooth output — Bit-Perfect is disabled for Bluetooth';
    if (!deviceId && external === 0) return translateUi('ui.waiting_for_an_external_speaker_or_usb_d');
    return 'Standby — engages automatically on Lossless, Addon, or local audio tracks';
  }, [caps, deviceId, devices.data, on, state]);

  if (!offered) return null;
  const rebind = () => void import('@/state/player').then((m) => m.rebindAudioOutputMode());
  return (
    <SettingsGroup header={translateUi('phone.settings_block_output')} footer={translateUi('pc.experimental_windows_feature_while_wasapi_exclusive')}>
      <Toggle
        label={translateUi('pc.backend_pass_through', { backend: caps?.backendLabel ?? 'Exclusive' })}
        detail={translateUi('pc.bypass_the_windows_audio_mixer_and')}
        icon={<SfUsb size={22} />}
        checked={on}
        disabled={!supported}
        onChange={(next) => set.mutate({ bitPerfectAudio: next }, { onSuccess: rebind })}
        keywords="Bit-Perfect Bit Perfect DAC WASAPI"
      />
      {supported && (
        <ChoiceRow
          title={translateUi('pc.output_dac_speaker')}
          options={options}
          value={deviceId ?? AUTO_EXTERNAL_VALUE}
          onChange={(next) => set.mutate({ bitPerfectDeviceId: next === AUTO_EXTERNAL_VALUE ? null : next }, { onSuccess: rebind })}
        />
      )}
      {(supported || !caps?.supported) && (
        <SettingsRow
          title={translateUi('pc.status')}
          detail={summary}
          trailing={
            supported && (
              <button type="button" className={settingsUi.secondaryButton} onClick={() => void devices.refetch()}>
                {translateUi('pc.refresh')}
              </button>
            )
          }
        />
      )}
    </SettingsGroup>
  );
}
