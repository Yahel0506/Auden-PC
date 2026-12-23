import { t as translateUi } from '@/auden/backup/ui/i18n';
import { config } from '@/config';
import { useDiscord } from '@/extension/useDiscord';
import { DiscordIntegration, DiscordSettings } from './IntegrationSettings';
import { SettingsPageFrame } from './SettingsFrame';
import { settingsUi } from './settingsStyles';

/** Discord rich presence (DiscordScreen on the phone): the account, then how the card reads. */
export default function DiscordSettingsPage() {
  const status = useDiscord();
  return (
    <SettingsPageFrame title="Discord" deep>
        <section className={settingsUi.group}>
          <div className={settingsUi.integrationPlain}>
            <span className={settingsUi.integrationName}>{translateUi('pc.account')}</span>
            <DiscordIntegration />
          </div>
        </section>
        {status.state === 'ready' && !status.discord.connected && (
          <p className={settingsUi.footer}>
            {config.desktop
              ? translateUi('pc.connect_opens_discord_com_in_an')
              : translateUi('pc.connect_opens_a_page_from_the')}{' '}
            {translateUi('pc.this_uses_your_account_s_own')}
          </p>
        )}
        {status.state === 'ready' && status.discord.connected && (
          <>
            <h2 className={settingsUi.sectionHeader}>{translateUi('pc.presence')}</h2>
            <DiscordSettings />
          </>
        )}
    </SettingsPageFrame>
  );
}
