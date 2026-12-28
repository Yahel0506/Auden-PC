import { useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { ProfileSettings } from '@/auden/profile/ProfileSettings';
import { DiscordMark, SpotifyMark, YtMusicMark } from '@/components/icons/brands';
import { SfExtension } from '@/components/icons/mobile';
import { config } from '@/config';
import { useDiscord } from '@/extension/useDiscord';
import { useExtension } from '@/extension/useExtension';
import { openSpotifySignIn, useSetSpotifyConnected, useSpotifyAuth } from '@/extension/useSpotifyAuth';
import { openYouTubeSignIn, useSetConnected, useYtAuth } from '@/extension/useYtAuth';
import { SettingsPageFrame } from './SettingsFrame';
import { SettingsGroup, SettingsRow } from './settingsKit';
import { settingsUi } from './settingsStyles';

/** The Auden profile and, under it, the services it is joined to (IntegrationPages on the phone, AUD-72). Reached from the profile panel's card. */
export default function AccountSettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('pc.account_integrations')} deep>
      <AccountRows />
    </SettingsPageFrame>
  );
}

interface ServiceState {
  /** null while it is being looked up or can't be used here, which `note` says. */
  connected: boolean | null;
  /** Whose session it is, or why there is none. */
  note?: string | null;
  connect?: () => void;
}

/** A service: connected it says so and opens its options, otherwise it is connected from here. */
function ServiceRow({ name, mark, page, state }: { name: string; mark: ReactNode; page: string; state: ServiceState }) {
  const navigate = useNavigate();
  // Connected from this row: on to its options, once the session is there.
  const asked = useRef(false);
  useEffect(() => {
    if (!state.connected || !asked.current) return;
    asked.current = false;
    void navigate(page);
  }, [state.connected, navigate, page]);
  return (
    <SettingsRow
      title={name}
      detail={state.note || undefined}
      media={<span className="grid size-8 place-items-center rounded-full bg-(--segmentTrack)" aria-hidden="true">{mark}</span>}
      to={state.connected ? page : undefined}
      value={state.connected ? translateUi('acct.connected') : undefined}
      trailing={
        state.connected === false && (
          <button
            type="button"
            className={settingsUi.connectButton}
            onClick={() => {
              asked.current = true;
              state.connect?.();
            }}
          >
            {translateUi('acct.connect')}
          </button>
        )
      }
    />
  );
}

export function AccountRows() {
  const extension = useExtension();
  const navigate = useNavigate();
  const present = extension.state === 'present';

  const yt = useYtAuth();
  const connectYt = useSetConnected();
  const ytState: ServiceState =
    yt.state !== 'ready'
      ? { connected: null, note: translateUi(yt.state === 'checking' ? 'ui.checking' : 'ui.needs_the_extension') }
      : {
          connected: yt.auth.browserSignedIn && yt.auth.connected,
          note: yt.auth.connected ? yt.auth.active?.name : null,
          connect: () => (yt.auth.browserSignedIn ? connectYt.mutate(true) : openYouTubeSignIn()),
        };

  const spotify = useSpotifyAuth();
  const connectSpotify = useSetSpotifyConnected();
  const spotifyState: ServiceState =
    spotify.state !== 'ready'
      ? { connected: null, note: translateUi(spotify.state === 'checking' ? 'ui.checking' : present ? 'ui.not_available_in_this_version_yet' : 'pc.needs_the_extension') }
      : {
          connected: spotify.auth.browserSignedIn && spotify.auth.connected,
          note: spotify.auth.connected && spotify.auth.browserSignedIn ? (spotify.auth.signedIn ? spotify.auth.user?.name : translateUi('set.spotify_unreadable')) : null,
          connect: () => (spotify.auth.browserSignedIn ? connectSpotify.mutate(true) : openSpotifySignIn()),
        };

  const discord = useDiscord();
  const presence = discord.state === 'ready' && discord.discord.available ? discord.discord : null;

  return (
    <>
      <ProfileSettings />
      <SettingsGroup header={translateUi('acct.integrations')}>
        <ServiceRow name="YouTube Music" mark={<YtMusicMark size={18} />} page="/settings/youtube-music" state={ytState} />
        <ServiceRow name="Spotify" mark={<SpotifyMark size={18} />} page="/settings/spotify" state={spotifyState} />
        {presence && (
          <ServiceRow
            name="Discord"
            mark={<DiscordMark size={18} />}
            page="/settings/discord"
            state={{
              connected: presence.connected,
              // A session that can be switched off without ending it says so, in place of whose it is.
              note: !presence.connected ? null : presence.enabled ? presence.user?.name : translateUi('acct.off'),
              // Its page is where it is connected from, and what it would share is there to read first.
              connect: () => void navigate('/settings/discord'),
            }}
          />
        )}
        {!config.desktop && (
          <SettingsRow
            title={translateUi('ui.auden_extension')}
            media={<span className="grid size-8 place-items-center rounded-full bg-(--segmentTrack)" aria-hidden="true"><SfExtension size={18} /></span>}
            value={present ? `v${extension.extension.info.version}` : translateUi('pc.not_installed')}
            to="/extension"
          />
        )}
      </SettingsGroup>
    </>
  );
}
