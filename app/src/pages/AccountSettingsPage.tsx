import { t as translateUi } from '@/auden/backup/ui/i18n';
import { SiDiscord, SiSpotify, SiYoutubemusic } from 'react-icons/si';
import { MdOutlineExtension } from 'react-icons/md';
import { MdAutoAwesome, SfHistory } from '@/components/icons/mobile';
import { config } from '@/config';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { useDiscord } from '@/extension/useDiscord';
import { useExtension } from '@/extension/useExtension';
import { useYtAuth } from '@/extension/useYtAuth';
import { useHistorySettings } from '@/playback/historyReporting';
import { useYoutubePremium } from '@/playback/youtube/premium';
import { useSignedIn } from '@/data/music/queries';
import { Glyph, LinkRow } from './SettingsPage';
import { CanvasToggle, DiscordIntegration, SpotifyIntegration, Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

function youtubeText(auth: ReturnType<typeof useYtAuth>): string {
  if (auth.state === 'checking') return translateUi('ui.checking');
  if (auth.state === 'unavailable') return translateUi('ui.needs_the_extension');
  const { browserSignedIn, connected, active } = auth.auth;
  if (!browserSignedIn) return translateUi('ui.not_signed_in');
  if (!connected) return translateUi('set.disconnected');
  return active ? active.name : translateUi('set.signed_in');
}

/** Account Management (AccountScreen on the phone): integrations and account-scoped toggles. */
export default function AccountSettingsPage() {
  const extension = useExtension();
  const yt = useYtAuth();
  const discord = useDiscord();
  const shareHistory = useHistorySettings((s) => s.share);
  const setShareHistory = useHistorySettings((s) => s.setShare);
  const present = extension.state === 'present';
  const signedIn = useSignedIn();
  const premiumAudio = useYoutubePremium((s) => s.enabled);
  const setPremiumAudio = useYoutubePremium((s) => s.setEnabled);
  const discordText =
    discord.state === 'ready' && discord.discord.connected
      ? discord.discord.enabled
        ? translateUi('set.on')
        : translateUi('set.off')
      : discord.state === 'ready' && discord.discord.available
        ? translateUi('set.not_connected')
        : null;

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('pc.account_integrations')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <div className={settingsUi.integration}>
            <Glyph Icon={SiYoutubemusic} color="#ffffff" ink="#ff0033" />
            <span className={settingsUi.integrationName}>YouTube Music</span>
            <span className={settingsUi.value}>{youtubeText(yt)}</span>
          </div>
          <div className={settingsUi.integration}>
            <Glyph Icon={SiSpotify} color="#1ed760" />
            <span className={settingsUi.integrationName}>Spotify</span>
            {present ? <SpotifyIntegration /> : <span className={settingsUi.value}>{translateUi('pc.needs_the_extension')}</span>}
          </div>
          {present && discord.state === 'ready' && discord.discord.available && (
            <LinkRow to="/settings/discord" icon={<Glyph Icon={SiDiscord} color="#5865f2" />} title="Discord" value={discordText} />
          )}
          {!config.desktop && (
            <LinkRow
              to="/extension"
              icon={<Glyph Icon={MdOutlineExtension} color="#636366" />}
              title={translateUi('ui.auden_extension')}
              value={present ? `v${extension.extension.info.version}` : translateUi('pc.not_installed')}
            />
          )}
        </section>
        <section className={`${settingsUi.group} mt-3 empty:hidden`}>
          <Toggle
            label={translateUi('pc.share_listening_activity_to_youtube')}
            detail={
              present && !extension.extension.info.capabilities.includes('yt.stats')
                ? translateUi('pc.update_the_auden_extension_to_share')
                : translateUi('pc.songs_you_play_here_go_to')
            }
            icon={<SfHistory size={18} />}
            checked={shareHistory}
            onChange={setShareHistory}
          />
          {/* With the account because it's a claim about the account: only a signed-in Premium session is offered the higher Opus rung. */}
          {signedIn && (
            <Toggle
              label={translateUi('pc.youtube_premium_audio')}
              detail={translateUi('pc.i_have_premium_stream_the_higher')}
              icon={<MdAutoAwesome size={18} />}
              checked={premiumAudio}
              onChange={setPremiumAudio}
            />
          )}
          <CanvasToggle />
        </section>
      </div>
    </div>
  );
}
