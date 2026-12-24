import { t as translateUi } from '@/auden/backup/ui/i18n';
import { BcAudioOutput, BcPlus, SfClose } from '@/components/icons/mobile';
import { useCallback, useRef, useState } from 'react';
import type { ConnectPlatform } from '@bitchord/shared/auden-connect';
import { config } from '@/config';
import { MAX_BACKUP_BYTES, parseBackup } from '@/auden/backup/format';
import { toast } from '@/state/toast';
import { linkPhone, phoneLink, unlinkPhone } from '../phoneLink';
import { Menu, MenuHeader, MenuItem } from '@/components/Menu';
import { switchTo } from '../session';
import { useConnect, useConnectSettings } from '../store';
import { connectPlatformIcon, useRemoteDevice } from './RemoteOutput';

function platformSubtitle(platform: ConnectPlatform): string {
  if (platform === 'android') return translateUi('connect_ui_auden_for_android');
  if (platform === 'tv') return translateUi('connect_ui_auden_for_tv');
  return 'Auden';
}

/**
 * The Audio Output button: this computer and every other device of the account that has Auden open right now,
 * as Spotify's "Connect to a device". Picking one plays there (session.ts switchTo); the list is live.
 */
export function DevicePicker({
  className,
  placement = 'above-end',
  clearBar = false,
}: {
  className?: string;
  placement?: 'above-end' | 'above-start';
  /** The button lives in the floating PlayerBar: the menu opens above the whole pill, not over it. */
  clearBar?: boolean;
}) {
  const enabled = useConnectSettings((s) => s.enabled);
  const status = useConnect((s) => s.status);
  const devices = useConnect((s) => s.devices);
  const activeId = useConnect((s) => s.activeId);
  const myId = useConnect((s) => s.myId);
  const remote = useRemoteDevice();
  const file = useRef<HTMLInputElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);

  if (!config.connectUrl || !enabled) return null;
  const online = devices.filter((d) => d.online);
  // Anywhere but this computer: that is where the sound is.
  const elsewhere = activeId !== null && activeId !== myId;
  const mine = online.find((d) => d.deviceId === myId);
  const others = online.filter((d) => d.deviceId !== myId);
  const pick = (id: string) => {
    switchTo(id);
    close();
  };
  // The phone's backup, read only for the room it waits in.
  const link = async (picked: File | undefined) => {
    if (!picked) return;
    const linked = picked.size <= MAX_BACKUP_BYTES && (await picked.text().then((text) => linkPhone(parseBackup(text))).catch(() => false));
    toast(translateUi(linked ? 'device_picker.phone_linked' : 'device_picker.phone_not_linked'));
  };
  const row = (id: string, name: string, platform: ConnectPlatform, subtitle: string) => {
    const active = activeId === id;
    return (
      <MenuItem
        key={id}
        checked={active}
        active={active}
        icon={connectPlatformIcon(platform, 16)}
        description={active ? translateUi('connect_ui_playing_on', { name }) : subtitle}
        onSelect={() => pick(id)}
      >
        {name}
      </MenuItem>
    );
  };

  return (
    <>
      <button
        className={elsewhere ? `${className ?? ''} text-key` : className}
        aria-label={translateUi('device_picker.audio_output')}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        aria-pressed={elsewhere}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        {elsewhere && remote ? connectPlatformIcon(remote.platform, 18) : <BcAudioOutput size={18} />}
      </button>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          void link(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      {anchor && (
        <Menu
          anchor={anchor}
          onClose={close}
          label={translateUi('device_picker.audio_output')}
          placement={placement}
          clearOf={clearBar ? document.querySelector<HTMLElement>('[data-player-pill]') : undefined}
        >
          <MenuHeader
            help={{
              label: translateUi('menu.help'),
              text: translateUi('device_picker.how_devices_meet'),
            }}
          >
            {translateUi('device_picker.connect_to_a_device')}
          </MenuHeader>
          {status !== 'online' && (
            <div className="px-3 py-1.5 text-[13px] leading-[17px] text-(--menu-secondary)">
              {status === 'connecting' ? translateUi('connect_ui_devicepicker_connecting') : translateUi('device_picker.not_connected_yet')}
            </div>
          )}
          {status === 'online' && mine && row(mine.deviceId, translateUi('connect_ui_this_browser'), mine.platform, mine.name)}
          {status === 'online' && others.map((d) => row(d.deviceId, d.name, d.platform, platformSubtitle(d.platform)))}
          {others.length === 0 && (
            <MenuItem icon={<BcPlus size={16} />} onSelect={() => (close(), file.current?.click())}>
              {translateUi('device_picker.link_phone')}
            </MenuItem>
          )}
          {others.length === 0 && phoneLink() && (
            <MenuItem icon={<SfClose size={16} />} onSelect={() => (close(), unlinkPhone())}>
              {translateUi('device_picker.unlink_phone')}
            </MenuItem>
          )}
        </Menu>
      )}
    </>
  );
}
