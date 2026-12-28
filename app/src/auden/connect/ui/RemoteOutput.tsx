import { MdComputer, MdPhoneAndroid, MdTv, MdWatch, type MobileIcon } from '@/components/icons/mobile';
import type { ConnectPlatform } from '@bitchord/shared/auden-connect';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useNetworkName } from '../link/store';
import { useConnect } from '../store';

/** The icon of each kind of device, as the Audio Output button and its rows show it. */
export const CONNECT_PLATFORM_ICONS: Record<ConnectPlatform, MobileIcon> = {
  web: MdComputer,
  pc: MdComputer,
  android: MdPhoneAndroid,
  tv: MdTv,
  watch: MdWatch,
};

export function connectPlatformIcon(platform: ConnectPlatform, size: number) {
  const Icon = CONNECT_PLATFORM_ICONS[platform];
  return <Icon size={size} />;
}

export interface RemoteDevice {
  name: string;
  platform: ConnectPlatform;
}

/** The device playback is on right now when it is not this computer (and it is online), else null. */
export function useRemoteDevice(): RemoteDevice | null {
  const activeId = useConnect((s) => s.activeId);
  const myId = useConnect((s) => s.myId);
  const status = useConnect((s) => s.status);
  const devices = useConnect((s) => s.devices);
  // As its network calls it, whatever it said of itself when it came in.
  const name = useNetworkName(activeId);
  if (activeId === null || activeId === myId || status !== 'online') return null;
  const device = devices.find((d) => d.deviceId === activeId);
  return device ? { name: name ?? device.name, platform: device.platform } : null;
}

/** "Playing on <device>" in the accent colour, with the device's icon; renders nothing when playback is here. */
export function RemoteLine() {
  const remote = useRemoteDevice();
  if (!remote) return null;
  return (
    <span className="inline-flex min-w-0 shrink-0 items-center gap-1 text-key">
      {connectPlatformIcon(remote.platform, 11)}
      <span className="truncate">{translateUi('connect_ui_playing_on', { name: remote.name })}</span>
    </span>
  );
}
