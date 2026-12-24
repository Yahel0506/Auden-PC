import { useEffect, useState } from 'react';
import { useSpotifyAuth } from '@/extension/useSpotifyAuth';
import { useYtAuth } from '@/extension/useYtAuth';
import { useProfile } from '@/auden/profile/store';
import { deviceNickname, PARTY_SETTINGS_EVENT, restoredRoomId } from '@/party/listenTogether';
import { PHONE_LINK_EVENT, phoneLink } from './phoneLink';
import { startConnect } from './session';
import { useConnectSettings } from './store';

const deviceIdentity = () => ({ nickname: deviceNickname().toLowerCase(), restored: restoredRoomId(), link: JSON.stringify(phoneLink()) });
const sameIdentity = (a: ReturnType<typeof deviceIdentity>, b: ReturnType<typeof deviceIdentity>) => a.nickname === b.nickname && a.restored === b.restored && a.link === b.link;

/**
 * Keeps this browser in its device list while the setting is on: the YouTube Music account's room when signed in,
 * and the one of the phone linked here; else the one a phone's backup brought, else the Spotify account's and the one for this device's name on this network.
 */
export function useConnectSession(): void {
  const auth = useYtAuth();
  const spotify = useSpotifyAuth();
  const enabled = useConnectSettings((s) => s.enabled);
  const [{ nickname, restored, link }, setDevice] = useState(deviceIdentity);
  useEffect(() => {
    const onChange = () => setDevice((was) => (sameIdentity(was, deviceIdentity()) ? was : deviceIdentity()));
    const offProfile = useProfile.subscribe(onChange);
    window.addEventListener(PARTY_SETTINGS_EVENT, onChange);
    window.addEventListener(PHONE_LINK_EVENT, onChange);
    return () => {
      offProfile();
      window.removeEventListener(PARTY_SETTINGS_EVENT, onChange);
      window.removeEventListener(PHONE_LINK_EVENT, onChange);
    };
  }, []);
  // Not decided until the auth state has been read: starting early would join the local room, then jump.
  const ready = auth.state === 'ready' && spotify.state !== 'checking';
  const accountId = auth.state === 'ready' && auth.auth.signedIn ? auth.auth.active?.id : null;
  const spotifyId = spotify.state === 'ready' && spotify.auth.signedIn ? spotify.auth.user?.id?.trim().toLowerCase() : null;
  const base = !ready ? null : accountId ? `account:${accountId}` : restored ? `restored:${restored}` : `spotify:${spotifyId ?? ''} local:${nickname}`;
  const roomKey = base && `${base} phone:${link}`;
  useEffect(() => {
    if (!enabled || !roomKey) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void startConnect().then((fn) => {
      if (cancelled) fn();
      else stop = fn;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [enabled, roomKey]);
}
