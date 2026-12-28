import { useEffect } from 'react';
import { config } from '@/config';
import { deviceId } from '@/party/listenTogether';
import { myName, ready, recordChanges, startLinks } from './link/link';
import { isLinked, useLink } from './link/store';
import { startConnect } from './session';
import { useConnectSettings } from './store';

/** Keeps this computer with the devices of its network while the setting is on: in their room, and in a conversation with each. */
export function useConnectSession(): void {
  const enabled = useConnectSettings((s) => s.enabled);
  const linked = useLink(isLinked);
  const room = useLink((s) => s.net?.room.id);
  // The link of Desktop 0.1.0 becomes a network, whatever the setting.
  useEffect(() => void (linked && ready()), [linked]);
  // Whatever the setting: what changes meanwhile is told, with its own time, when it is on again.
  useEffect(() => (linked ? recordChanges() : undefined), [linked]);
  useEffect(() => {
    if (!enabled || !linked || !config.connectUrl) return;
    return startLinks();
  }, [enabled, linked]);
  useEffect(() => {
    if (!enabled || !linked || !room) return;
    return startConnect(room, { deviceId: deviceId(), name: myName() });
  }, [enabled, linked, room]);
}
