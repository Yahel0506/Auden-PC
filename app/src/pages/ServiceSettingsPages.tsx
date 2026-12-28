import { useNavigate } from 'react-router';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useTransfer } from '@/auden/transfer/session';
import { Select } from '@/components/Select';
import { SfSwitchAccount, SfTransfer } from '@/components/icons/mobile';
import { useExtension } from '@/extension/useExtension';
import { openSpotifySignIn, useRefreshSpotifyAuth, useSetSpotifyConnected, useSpotifyAuth } from '@/extension/useSpotifyAuth';
import { openYouTubeSignIn, useRefreshYtAuth, useSelectChannel, useSetConnected, useYtAuth } from '@/extension/useYtAuth';
import { useHistorySettings } from '@/playback/historyReporting';
import { CanvasToggle } from './IntegrationSettings';
import { SettingsPageFrame } from './SettingsFrame';
import { ActionRow, SettingsActions, SettingsGroup, SettingsRow, Toggle } from './settingsKit';

// The page of each service in "Account & integrations" (IntegrationPages on the phone): what Auden does with the account,
// and the way out of it. Signed out, a page is where to connect again.

const ACCOUNT = '/settings/account';

/** What the service holds, to choose from and bring to Auden's library. */
function TransferRow({ source }: { source: 'ytmusic' | 'spotify' }) {
  const navigate = useNavigate();
  return (
    <SettingsRow
      title={translateUi('acct.transfer')}
      icon={<SfTransfer size={18} />}
      chevron
      onClick={() => {
        useTransfer.getState().setRoute(source, 'device');
        void navigate('/transfer');
      }}
    />
  );
}

export function YouTubeMusicSettingsPage() {
  const yt = useYtAuth();
  const extension = useExtension();
  const listens = useHistorySettings((s) => s.share);
  const connect = useSetConnected();
  const select = useSelectChannel();
  const refresh = useRefreshYtAuth();
  const auth = yt.state === 'ready' ? yt.auth : null;
  const on = !!auth?.browserSignedIn && auth.connected;
  const old = extension.state === 'present' && !extension.extension.info.capabilities.includes('yt.stats');
  const channels = auth?.accounts.flatMap((a) => a.channels) ?? [];
  return (
    <SettingsPageFrame title="YouTube Music" deep fallback={ACCOUNT}>
      {!on ? (
        <SettingsActions>
          <ActionRow label={translateUi('acct.connect')} disabled={!auth || connect.isPending} onClick={() => (auth?.browserSignedIn ? connect.mutate(true) : openYouTubeSignIn())} />
        </SettingsActions>
      ) : (
        <>
          <SettingsGroup footer={translateUi('ytm.footer')}>
            <Toggle
              label={translateUi('ytm.listens')}
              detail={translateUi(old ? 'pc.update_the_auden_extension_to_share' : 'ytm.listens_detail')}
              checked={listens}
              onChange={useHistorySettings.getState().setShare}
            />
          </SettingsGroup>
          <SettingsGroup>
            <SettingsRow
              title={translateUi('acct.listen_as')}
              icon={<SfSwitchAccount size={18} />}
              value={channels.length > 1 ? undefined : (auth.active?.name ?? undefined)}
              trailing={
                !auth.active ? (
                  <ActionRow label={translateUi('pc.retry')} disabled={refresh.isPending} onClick={() => refresh.mutate()} />
                ) : (
                  channels.length > 1 && (
                    <Select
                      label={translateUi('acct.listen_as')}
                      value={auth.active.id}
                      options={channels.map((c) => ({ value: c.id, label: c.name }))}
                      onChange={(id) => id !== auth.active?.id && select.mutate(id)}
                    />
                  )
                )
              }
            />
            <TransferRow source="ytmusic" />
          </SettingsGroup>
          <SettingsActions>
            <ActionRow red label={translateUi('acct.disconnect', { v1: 'YouTube Music' })} disabled={connect.isPending} onClick={() => connect.mutate(false)} />
          </SettingsActions>
        </>
      )}
    </SettingsPageFrame>
  );
}

export function SpotifySettingsPage() {
  const spotify = useSpotifyAuth();
  const connect = useSetSpotifyConnected();
  const retry = useRefreshSpotifyAuth();
  const auth = spotify.state === 'ready' ? spotify.auth : null;
  const on = !!auth?.browserSignedIn && auth.connected;
  return (
    <SettingsPageFrame title="Spotify" deep fallback={ACCOUNT}>
      {!on ? (
        <SettingsActions>
          <ActionRow label={translateUi('acct.connect')} disabled={!auth || connect.isPending} onClick={() => (auth?.browserSignedIn ? connect.mutate(true) : openSpotifySignIn())} />
        </SettingsActions>
      ) : (
        <>
          <SettingsGroup>
            {!auth.signedIn && (
              <SettingsRow
                title={translateUi('set.spotify_unreadable')}
                detail={auth.problem ?? undefined}
                trailing={<ActionRow label={translateUi('pc.retry')} disabled={retry.isPending} onClick={() => retry.mutate()} />}
              />
            )}
            <CanvasToggle />
            <TransferRow source="spotify" />
          </SettingsGroup>
          <SettingsActions>
            <ActionRow red label={translateUi('acct.disconnect', { v1: 'Spotify' })} disabled={connect.isPending} onClick={() => connect.mutate(false)} />
          </SettingsActions>
        </>
      )}
    </SettingsPageFrame>
  );
}
