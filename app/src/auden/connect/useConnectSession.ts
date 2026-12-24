import { useEffect } from 'react';
import { config } from '@/config';
import { recordChanges, startLink } from './link/link';
import { useLink } from './link/store';
import { startConnect } from './session';
import { useConnectSettings } from './store';

/** Keeps this computer with the phone it is linked to while the setting is on: in its room, and in their own conversation. */
export function useConnectSession(): void {
  const enabled = useConnectSettings((s) => s.enabled);
  const link = useLink((s) => s.link);
  const room = link?.room;
  const secret = link?.secret;
  // Whatever the setting: what changes meanwhile is told, with its own time, when it is on again.
  useEffect(() => (secret ? recordChanges() : undefined), [secret]);
  useEffect(() => {
    if (!enabled || !secret || !config.connectUrl) return;
    return startLink(useLink.getState().link!);
  }, [enabled, secret]);
  useEffect(() => {
    if (!enabled || !room) return;
    return startConnect(room);
  }, [enabled, room]);
}
