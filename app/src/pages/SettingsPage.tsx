import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { ArchiveRestore, ChevronRight, Disc3, Download, Monitor, Palette, PlayCircle, Puzzle, Search, User, Users, Video, X } from 'lucide-react';
import { ensureAddonsLoaded, useAddons } from '@/addons/store';
import { config } from '@/config';
import { desktop } from '@/desktop';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { useParty } from '@/party/useParty';
import { useConnectSettings } from '@/auden/connect/store';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

export function Glyph({ Icon, color, ink }: { Icon: ComponentType<{ size?: number }>; color: string; ink?: string }) {
  return (
    <span className={settingsUi.integrationIcon} style={{ backgroundColor: color, ...(ink && { color: ink }) }}>
      <Icon size={15} />
    </span>
  );
}

export function LinkRow({ to, icon, title, value }: { to: string; icon?: ReactNode; title: string; value?: string | null }) {
  return (
    <PrefetchLink to={to} className={`${icon ? settingsUi.integration : settingsUi.integrationPlain} ${settingsUi.linkRow}`}>
      {icon}
      <span className={settingsUi.integrationName}>{title}</span>
      <span className={settingsUi.value}>
        {value}
        <ChevronRight size={16} />
      </span>
    </PrefetchLink>
  );
}

/** A grouped card of navigation rows. */
function Card({ children, className = 'mb-4' }: { children: ReactNode; className?: string }) {
  return <section className={`${settingsUi.group} ${className}`.trim()}>{children}</section>;
}

/** Settings -> Addons, with how many are on. */
function AddonsLinkRow() {
  const sources = useAddons((s) => s.sources);
  const loaded = useAddons((s) => s.loaded);
  useEffect(() => void ensureAddonsLoaded(), []);
  const on = sources.filter((s) => s.enabled).length;
  const value = !loaded ? null : sources.length === 0 ? 'None' : on === 1 ? '1 on' : `${on} on`;
  return <LinkRow to="/settings/addons" icon={<Puzzle size={20} />} title={translateUi('pc.addons')} value={value} />;
}

const DESKTOP_DETAIL = desktop?.platform === 'darwin' ? 'Menu bar' : 'System tray';
const COLOPHON_LINKS = [{ label: 'GitHub', href: 'https://github.com/Yahel0506/Auden-PC' }] as const;

/** Main settings page, mirroring the Android SettingsSheet layout. */
export default function SettingsPage() {
  const party = useParty();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const match = (title: string) => !q || title.toLowerCase().includes(q);
  const accountMatch = match(translateUi('pc.accounts')) || match(translateUi('pc.account_integrations'));
  const listenTogetherMatch = match(translateUi('pc.listen_together'));
  const addonsMatch = config.desktop && (match(translateUi('pc.addons')) || match(translateUi('pc.sources')));
  const desktopMatch = config.desktop && (match(translateUi('pc.desktop')) || match(translateUi('pc.tray')) || match(translateUi('pc.menu_bar')));
  const playbackMatch =
    match(translateUi('pc.playback')) || (config.desktop && (match('Bit-Perfect') || match('Bit Perfect') || match('DAC') || match('WASAPI')));
  const generalMatch =
    addonsMatch ||
    desktopMatch ||
    playbackMatch ||
    [translateUi('pc.downloads'), translateUi('pc.content_preference'), translateUi('pc.appearance'), 'Auden DJ', 'DJ'].some((title) => match(title));
  const connectMatch = config.desktop && match(translateUi('pc.play_on_my_other_devices'));
  const connectEnabled = useConnectSettings((s) => s.enabled);
  const setConnectEnabled = useConnectSettings((s) => s.setEnabled);
  const dataMatch = match(translateUi('pc.backup')) || match(translateUi('pc.restore')) || match(translateUi('pc.your_data'));
  const anyMatch = accountMatch || listenTogetherMatch || connectMatch || generalMatch || dataMatch;

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('pc.settings')} />
      <div className={settingsUi.body}>
        <div className="relative mb-3">
          <form className="relative flex items-center" role="search" onSubmit={(e) => e.preventDefault()}>
            <Search size={15} strokeWidth={2.4} className="pointer-events-none absolute left-2.5 text-secondary" aria-hidden="true" />
            <input
              className="h-[38px] w-full rounded-pill border border-search-border bg-page pt-1.5 pr-[30px] pb-[5px] pl-7 type-body text-primary placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
              type="search"
              value={query}
              placeholder={translateUi('pc.search_settings')}
              aria-label={translateUi('pc.search_settings')}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setQuery(e.currentTarget.value)}
            />
            {query && (
              <button
                type="button"
                className="absolute right-[9px] grid size-4 place-items-center rounded-full bg-tertiary text-page"
                aria-label={translateUi('pc.clear')}
                onClick={() => setQuery('')}
              >
                <X size={12} strokeWidth={3} />
              </button>
            )}
          </form>
        </div>

        {/* Accounts */}
        {(accountMatch || listenTogetherMatch || connectMatch) && (
          <>
            <h2 className={settingsUi.sectionHeaderFirst}>{translateUi('pc.accounts')}</h2>
            <Card>
              {accountMatch && (
                <LinkRow to="/settings/account" icon={<User size={20} />} title={translateUi('pc.account_integrations')} value={translateUi('pc.youtube_music_spotify_discord_and_more')} />
              )}
              {listenTogetherMatch && (
                <LinkRow to="/settings/listen-together" icon={<Users size={20} />} title={translateUi('pc.listen_together')} value={party.code ? translateUi('pc.in_party_code', { code: party.code }) : translateUi('pc.listen_in_sync_with_friends')} />
              )}
            {connectMatch && config.connectUrl && (
              <Toggle
                label={translateUi('settings_page.play_on_my_other_devices')}
                detail={translateUi('settings_page.shows_your_other_devices_with')}
                checked={connectEnabled}
                onChange={setConnectEnabled}
              />
            )}
            </Card>
          </>
        )}

        {/* General settings */}
        {generalMatch && (
          <Card>
            {addonsMatch && <AddonsLinkRow />}
            {match(translateUi('pc.downloads')) && (
              <LinkRow to="/settings/downloads" icon={<Download size={20} />} title={translateUi('pc.downloads')} value={translateUi('pc.offline_playback')} />
            )}
            {playbackMatch && (
              <LinkRow to="/settings/playback" icon={<PlayCircle size={20} />} title={translateUi('pc.playback')} value={translateUi('pc.autoplay_crossfade_automix')} />
            )}
            {(match('Auden DJ') || match('DJ')) && (
              <LinkRow to="/settings/dj" icon={<Disc3 size={20} />} title={translateUi('settings_page.auden_dj')} value={translateUi('settings_page.auden_dj_subtitle')} />
            )}
            {match(translateUi('pc.content_preference')) && (
              <LinkRow to="/settings/content" icon={<Video size={20} />} title={translateUi('pc.content_preference')} value={translateUi('pc.music_only_playback')} />
            )}
            {match(translateUi('pc.appearance')) && (
              <LinkRow to="/settings/appearance" icon={<Palette size={20} />} title={translateUi('pc.appearance')} value={translateUi('pc.theme_and_artwork')} />
            )}
            {desktopMatch && (
              <LinkRow to="/settings/desktop" icon={<Monitor size={20} />} title={translateUi('pc.desktop')} value={DESKTOP_DETAIL} />
            )}
          </Card>
        )}

        {dataMatch && (
          <Card>
            <LinkRow to="/settings/backup" icon={<ArchiveRestore size={20} />} title={translateUi('pc.backup_restore')} />
          </Card>
        )}

        {q && !anyMatch && (
          <p className="py-10 text-center type-body text-secondary">{translateUi('pc.no_settings_match')}{query.trim()}”</p>
        )}

        {!q && (
          <footer className="mt-6 mb-2 text-center type-caption-1 leading-[18px] text-secondary">
            <p className="flex flex-wrap items-center justify-center gap-x-2">
              <span>{translateUi('pc.auden_desktop')}</span>
              {COLOPHON_LINKS.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-key underline"
                  onClick={(e) => {
                    if (desktop?.openExternal) {
                      e.preventDefault();
                      desktop.openExternal(link.href);
                    }
                  }}
                >
                  {link.label}
                </a>
              ))}
            </p>
          </footer>
        )}
      </div>
    </div>
  );
}
