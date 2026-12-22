import { t as translateUi } from '@/auden/backup/ui/i18n';
import { ChevronRight } from 'lucide-react';
import { useState, type ComponentType } from 'react';
import { FaChrome, FaFirefoxBrowser } from 'react-icons/fa';
import { SiDiscord, SiSpotify, SiYoutubemusic } from 'react-icons/si';
import type { Capability } from '@bitchord/shared/bridge';
import { PageHeader } from '@/components/PageHeader';
import { config } from '@/config';
import { useExtension, type ExtensionStatus } from '@/extension/useExtension';
import { downloadUrl, useExtensionUpdate, usePublishedExtension, type PublishedExtension } from '@/extension/useExtensionUpdate';
import { useYtAuth, type YtAuthStatus } from '@/extension/useYtAuth';
import { PrefetchLink } from '@/components/PrefetchLink';
import { DiscordIntegration, SpotifyIntegration } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

type Browser = 'chrome' | 'firefox';

interface Download {
  browser: Browser;
  title: string;
  detail: string;
  href: string;
  Icon: ComponentType<{ size?: number; className?: string }>;
  steps: string[];
  updateSteps: string[];
}

/**
 * The two builds, as published (extension.json): the zip and the folder in it
 * carry the version, "bitchord-extension-chrome (0.4.3)". Before that file
 * has loaded, the configured URLs and the unversioned names stand in.
 */
function downloadsFor(published: PublishedExtension | null): Download[] {
  const folder = (browser: Browser) => `bitchord-extension-${browser}${published ? ` (${published.version})` : ''}`;
  return [
    {
      browser: 'chrome',
      title: translateUi('pc.download_for_chrome'),
      detail: translateUi('pc.chrome_edge_brave_and_other_chromium'),
      href: published ? downloadUrl(published.files.chrome) : config.extensionChromeUrl,
      Icon: FaChrome,
      steps: [
        translateUi('set.ext_extract', { folder: folder('chrome') }),
        translateUi('set.ext_chrome_open'),
        translateUi('set.ext_load_unpacked'),
        translateUi('ui.come_back_to_this_page_the_status_above_'),
      ],
      updateSteps: [
        translateUi('set.ext_extract_new', { folder: folder('chrome') }),
        translateUi('set.ext_chrome_update'),
        translateUi('ui.delete_the_old_folder_then_come_back_to_'),
      ],
    },
    {
      browser: 'firefox',
      title: translateUi('pc.download_for_firefox'),
      detail: translateUi('pc.firefox_128_or_newer'),
      href: published ? downloadUrl(published.files.firefox) : config.extensionFirefoxUrl,
      Icon: FaFirefoxBrowser,
      steps: [
        translateUi('set.ext_ff_extract', { folder: folder('firefox') }),
        translateUi('set.ext_ff_open'),
        translateUi('set.ext_ff_select'),
        translateUi('ui.firefox_removes_temporary_add_ons_when_i'),
      ],
      updateSteps: [
        translateUi('set.ext_extract_new', { folder: folder('firefox') }),
        translateUi('set.ext_ff_update'),
        translateUi('ui.come_back_to_this_page_the_version_above'),
      ],
    },
  ];
}

/** The browser this page is open in, to put its download first. */
const currentBrowser: Browser = /firefox/i.test(navigator.userAgent) ? 'firefox' : 'chrome';

interface Integration {
  name: string;
  Icon: ComponentType<{ size?: number; className?: string }>;
  color: string;
  capability: Capability;
  /** What the row says when the extension serves this integration. */
  ready: string;
}

const INTEGRATIONS: Integration[] = [
  { name: 'YouTube Music', Icon: SiYoutubemusic, color: '#ff0033', capability: 'yt', ready: translateUi('set.playback_ready') },
  { name: 'Spotify', Icon: SiSpotify, color: '#1ed760', capability: 'spotify', ready: translateUi('set.not_connected') },
  { name: 'Discord', Icon: SiDiscord, color: '#5865f2', capability: 'discord', ready: translateUi('set.off') },
];

/** YouTube Music's row: who requests act as, once the extension reports it. */
function youtubeStatus(auth: YtAuthStatus): string | null {
  if (auth.state !== 'ready') return null;
  const { browserSignedIn, connected, active } = auth.auth;
  if (!browserSignedIn) return translateUi('set.playback_ready');
  if (!connected) return translateUi('set.disconnected');
  return active ? translateUi('set.signed_in_as', { name: active.name }) : translateUi('ui.signed_in_no_account_could_be_read');
}

/** One integration's state, honest about what this extension version can do. */
function integrationStatus(status: ExtensionStatus, integration: Integration, auth: YtAuthStatus): string {
  if (status.state === 'checking') return translateUi('ui.checking');
  if (status.state === 'missing') return translateUi('ui.needs_the_extension');
  if (!status.extension.info.capabilities.includes(integration.capability)) return translateUi('ui.not_available_in_this_version_yet');
  return (integration.capability === 'yt' && youtubeStatus(auth)) || integration.ready;
}

export default function ExtensionPage() {
  const status = useExtension();
  const update = useExtensionUpdate();
  const DOWNLOADS = downloadsFor(usePublishedExtension());
  const auth = useYtAuth();
  const [chosen, setChosen] = useState<Browser | null>(null);
  const [updating, setUpdating] = useState(false);
  const downloads = [...DOWNLOADS].sort((a, b) => Number(b.browser === currentBrowser) - Number(a.browser === currentBrowser));
  const installedBrowser: Browser | null =
    status.state === 'present' ? (status.extension.info.browser === 'firefox' ? 'firefox' : 'chrome') : null;
  const forUpdate = DOWNLOADS.find((d) => d.browser === (installedBrowser ?? currentBrowser))!;
  const steps = DOWNLOADS.find((d) => d.browser === chosen)?.steps;

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('ui.auden_extension')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group} aria-live="polite">
          <div className={settingsUi.row}>
            <span>{translateUi('pc.status')}</span>
            <span className={settingsUi.value}>
              {status.state === 'checking' && translateUi('pc.checking')}
              {status.state === 'missing' && translateUi('pc.not_installed')}
              {status.state === 'present' && (
                <>
                  <span className={settingsUi.dot} aria-hidden="true" />
                  {translateUi('pc.installed_v')}{status.extension.info.version}
                </>
              )}
            </span>
          </div>
          {update.state !== 'unknown' && (
            <div className={settingsUi.row}>
              <span>{translateUi('pc.latest')}</span>
              <span className={settingsUi.value}>
                v{update.latest.version}
                {update.state === 'current' && translateUi('pc.up_to_date')}
              </span>
            </div>
          )}
          {status.state === 'present' && (
            <div className={settingsUi.row}>
              <span>{translateUi('pc.connection')}</span>
              <span className={settingsUi.value}>
                {status.extension.bridge.transport === 'external' ? translateUi('pc.direct') : translateUi('pc.page_relay')} ·{' '}
                {status.extension.info.browser === 'firefox' ? 'Firefox' : 'Chromium'}
              </span>
            </div>
          )}
        </section>
        {update.state === 'available' && (
          <>
            <a
              className={`${settingsUi.group} ${settingsUi.download} mt-3`}
              href={forUpdate.href}
              download
              onClick={() => setUpdating(true)}
            >
              <span className={settingsUi.updateDot} aria-hidden="true" />
              <span className={settingsUi.downloadText}>
                <span className={settingsUi.downloadTitle}>{translateUi('pc.update_to_v')}{update.latest.version}</span>
                <span className={settingsUi.downloadDetail}>
                  {translateUi('pc.you_have_v')}{update.installed}{translateUi('pc.download_the_new')} {forUpdate.browser === 'firefox' ? 'Firefox' : 'Chrome'}{' '}
                  {translateUi('pc.build_then_reload_the_extension')}
                </span>
              </span>
              <ChevronRight size={16} strokeWidth={2.4} className={settingsUi.chevron} />
            </a>
            {updating && (
              <ol className={settingsUi.steps}>
                {forUpdate.updateSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
          </>
        )}
        <p className={settingsUi.footer}>
          {translateUi('pc.the_extension_does_the_networking_and')}
        </p>

        <h2 className={settingsUi.sectionHeader}>{translateUi('pc.get_the_extension')}</h2>
        <section className={settingsUi.group}>
          {downloads.map(({ browser, title, detail, href, Icon }) => (
            <a
              key={browser}
              className={settingsUi.download}
              href={href}
              download
              onClick={() => setChosen(browser)}
            >
              <Icon size={28} className="text-primary" />
              <span className={settingsUi.downloadText}>
                <span className={settingsUi.downloadTitle}>{title}</span>
                <span className={settingsUi.downloadDetail}>
                  {detail}
                  {browser === currentBrowser && translateUi('pc.this_browser')}
                </span>
              </span>
              <ChevronRight size={16} strokeWidth={2.4} className={settingsUi.chevron} />
            </a>
          ))}
        </section>
        {steps ? (
          <ol className={settingsUi.steps}>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        ) : (
          <p className={settingsUi.footer}>{translateUi('pc.pick_your_browser_to_download_the')}</p>
        )}

        <h2 className={settingsUi.sectionHeader}>{translateUi('pc.integrations')}</h2>
        <section className={settingsUi.group}>
          {INTEGRATIONS.map((integration) => (
            <div key={integration.name} className={settingsUi.integration}>
              <span className={settingsUi.integrationIcon} style={{ backgroundColor: integration.color }}>
                <integration.Icon size={15} />
              </span>
              <span className={settingsUi.integrationName}>{integration.name}</span>
              {status.state === 'present' && integration.capability === 'spotify' ? (
                <SpotifyIntegration />
              ) : status.state === 'present' && integration.capability === 'discord' ? (
                <DiscordIntegration />
              ) : (
                <span className={settingsUi.value}>{integrationStatus(status, integration, auth)}</span>
              )}
            </div>
          ))}
        </section>
        {auth.state === 'ready' && auth.auth.problem && (
          <p className={settingsUi.footer}>{translateUi('pc.youtube_music')} {auth.auth.problem}.</p>
        )}
        <p className={settingsUi.footer}>
          {translateUi('pc.sign_ins_stay_inside_the_extension')}
        </p>
        <p className={settingsUi.footer}>
          {translateUi('pc.spotify_canvas_discord_presence_and_listen')}{' '}
          <PrefetchLink to="/settings" className={settingsUi.inlineLink}>
            {translateUi('pc.settings')}
          </PrefetchLink>
          .
        </p>
      </div>
    </div>
  );
}
