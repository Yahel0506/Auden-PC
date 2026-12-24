import { t as translateUi } from '@/auden/backup/ui/i18n';
import { DiscordMark, SpotifyMark, YtMusicMark } from '@/components/icons/brands';
import { SfExtension } from '@/components/icons/mobile';
import { ProfileSettings } from '@/auden/profile/ProfileSettings';
import { config } from '@/config';
import { useDiscord } from '@/extension/useDiscord';
import { useExtension } from '@/extension/useExtension';
import { openYouTubeSignIn, useYtAuth } from '@/extension/useYtAuth';
import { useHistorySettings } from '@/playback/historyReporting';
import { CanvasToggle, SpotifyIntegration } from './IntegrationSettings';
import { SettingsPageFrame } from './SettingsFrame';
import { SettingsGroup, SettingsRow, Toggle } from './settingsKit';
import { settingsUi } from './settingsStyles';

function youtubeText(auth: ReturnType<typeof useYtAuth>): string {
  if (auth.state === 'checking') return translateUi('ui.checking');
  if (auth.state === 'unavailable') return translateUi('ui.needs_the_extension');
  const { browserSignedIn, connected, active } = auth.auth;
  if (!browserSignedIn) return translateUi('ui.not_signed_in');
  if (!connected) return translateUi('set.disconnected');
  return active ? active.name : translateUi('set.signed_in');
}

/** The YouTube Music row's words, and Sign in while there is no session, as the Spotify row has it. */
function YouTubeIntegration() {
  const yt = useYtAuth();
  return (
    <span className={settingsUi.value}>
      <span>{youtubeText(yt)}</span>
      {yt.state === 'ready' && !yt.auth.browserSignedIn && (
        <button className={settingsUi.inlineButton} onClick={openYouTubeSignIn}>
          {translateUi('pc.sign_in')}
        </button>
      )}
    </span>
  );
}

/** The Auden profile, the accounts it is joined to (AccountScreen on the phone) and what it tells them. Reached from the profile panel's card. */
export default function AccountSettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('pc.account_integrations')} deep>
      <AccountRows />
    </SettingsPageFrame>
  );
}

export function AccountRows() {
  const extension = useExtension();
  const discord = useDiscord();
  const shareHistory = useHistorySettings((s) => s.share);
  const setShareHistory = useHistorySettings((s) => s.setShare);
  const present = extension.state === 'present';
  const discordText =
    discord.state !== 'ready' || !discord.discord.available
      ? null
      : translateUi(!discord.discord.connected ? 'set.not_connected' : discord.discord.enabled ? 'set.on' : 'set.off');

  return (
    <>
      <ProfileSettings />
      <SettingsGroup header={translateUi('pc.accounts')}>
        <SettingsRow title="YouTube Music" icon={<YtMusicMark size={22} />} trailing={<YouTubeIntegration />} />
        <SettingsRow title="Spotify" icon={<SpotifyMark size={22} />} value={present ? undefined : translateUi('pc.needs_the_extension')} trailing={present && <SpotifyIntegration />} />
        {present && discordText && <SettingsRow title="Discord" icon={<DiscordMark size={22} />} value={discordText} to="/settings/discord" />}
        {!config.desktop && (
          <SettingsRow
            title={translateUi('ui.auden_extension')}
            icon={<SfExtension size={22} />}
            value={present ? `v${extension.extension.info.version}` : translateUi('pc.not_installed')}
            to="/extension"
          />
        )}
      </SettingsGroup>
      <SettingsGroup>
        <Toggle
          label={translateUi('pc.share_listening_activity_to_youtube')}
          detail={translateUi(present && !extension.extension.info.capabilities.includes('yt.stats') ? 'pc.update_the_auden_extension_to_share' : 'pc.songs_you_play_here_go_to')}
          checked={shareHistory}
          onChange={setShareHistory}
        />
        <CanvasToggle />
      </SettingsGroup>
    </>
  );
}
