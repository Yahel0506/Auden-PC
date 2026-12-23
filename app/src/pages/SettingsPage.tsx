import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { ArchiveRestore, AudioLines, ChevronRight, CloudOff, Disc3, Download, Home, Palette, PlayCircle, Puzzle, Search, Settings, User, Users, X } from 'lucide-react';
import { ensureAddonsLoaded, useAddons } from '@/addons/store';
import { config } from '@/config';
import { desktop } from '@/desktop';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { useParty } from '@/party/useParty';
import { t as translateUi } from '@/auden/backup/ui/i18n';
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
export function AddonsLinkRow() {
  const sources = useAddons((s) => s.sources);
  const loaded = useAddons((s) => s.loaded);
  useEffect(() => void ensureAddonsLoaded(), []);
  const on = sources.filter((s) => s.enabled).length;
  const value = !loaded ? null : sources.length === 0 ? translateUi('set.none') : translateUi('set.count_on', { count: on });
  return <LinkRow to="/settings/addons" icon={<Puzzle size={20} />} title={translateUi('pc.addons')} value={value} />;
}

const DESKTOP_DETAIL = desktop?.platform === 'darwin' ? translateUi('set.menu_bar_detail') : translateUi('set.tray_detail');
const COLOPHON_LINKS = [{ label: 'GitHub', href: 'https://github.com/Yahel0506/Auden-PC' }] as const;

/** Main settings page, mirroring the Android SettingsSheet layout. */
export default function SettingsPage() {
  const party = useParty();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const match = (title: string) => !q || title.toLowerCase().includes(q);
  const accountMatch = match(translateUi('pc.accounts')) || match(translateUi('pc.account_integrations'));
  const listenTogetherMatch = match(translateUi('pc.listen_together'));
  // The phone's pages, in its order. A page is found by its name or by what it holds.
  const pages = [
    { to: '/settings/playback', icon: <Glyph Icon={PlayCircle} color="#fa2d48" />, title: translateUi('pc.playback'), value: translateUi('pc.autoplay_crossfade_automix'), also: [translateUi('pc.content_preference'), translateUi('pc.prefer_music_only')] },
    ...(config.desktop
      ? [{ to: '/settings/audio', icon: <Glyph Icon={AudioLines} color="#ff9f0a" />, title: translateUi('settings_group.audio'), value: translateUi('settings_group.audio_value'), also: [translateUi('pc.addons'), translateUi('pc.sources'), 'Bit-Perfect', 'Bit Perfect', 'DAC', 'WASAPI'] }]
      : []),
    { to: '/settings/dj', icon: <Glyph Icon={Disc3} color="#bf5af2" />, title: translateUi('settings_page.auden_dj'), value: translateUi('settings_page.auden_dj_subtitle'), also: ['DJ'] },
    { to: '/settings/appearance', icon: <Glyph Icon={Palette} color="#0a84ff" />, title: translateUi('pc.appearance'), value: translateUi('pc.theme_and_artwork'), also: [] },
    { to: '/settings/home', icon: <Glyph Icon={Home} color="#ff6482" />, title: translateUi('set.home'), value: translateUi('set.home_value'), also: [translateUi('set.hide_recents'), translateUi('set.hide_videos'), translateUi('set.home_mix'), translateUi('set.home_shelves')] },
    { to: '/settings/downloads', icon: <Glyph Icon={Download} color="#30d158" />, title: translateUi('pc.downloads'), value: translateUi('pc.offline_playback'), also: [] },
    { to: '/settings/offline', icon: <Glyph Icon={CloudOff} color="#64d2ff" />, title: translateUi('offline.mode'), value: translateUi('settings_group.offline_value'), also: [] },
    { to: '/settings/backup', icon: <Glyph Icon={ArchiveRestore} color="#ac8e68" />, title: translateUi('pc.your_data'), value: translateUi('pc.backup_restore'), also: [translateUi('pc.backup'), translateUi('pc.restore')] },
    { to: '/settings/desktop', icon: <Glyph Icon={Settings} color="#8e8e93" />, title: translateUi('settings_group.general'), value: config.desktop ? DESKTOP_DETAIL : translateUi('set.general_value'), also: [translateUi('set.language'), translateUi('set.reduce_animation'), translateUi('pc.desktop'), translateUi('pc.tray'), translateUi('pc.menu_bar')] },
  ].filter((page) => [page.title, ...page.also].some(match));
  const anyMatch = accountMatch || listenTogetherMatch || pages.length > 0;

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('pc.settings')} />
      <div className={settingsUi.body}>
        <div className="relative mb-8">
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
        {(accountMatch || listenTogetherMatch) && (
          <>
            <h2 className={settingsUi.sectionHeaderFirst}>{translateUi('pc.accounts')}</h2>
            <Card>
              {accountMatch && (
                <LinkRow to="/settings/account" icon={<Glyph Icon={User} color="#5e5ce6" />} title={translateUi('pc.account_integrations')} value={translateUi('pc.youtube_music_spotify_discord_and_more')} />
              )}
              {listenTogetherMatch && (
                <LinkRow to="/settings/listen-together" icon={<Glyph Icon={Users} color="#ff375f" />} title={translateUi('pc.listen_together')} value={party.code ? translateUi('pc.in_party_code', { code: party.code }) : translateUi('pc.listen_in_sync_with_friends')} />
              )}
            </Card>
          </>
        )}

        {pages.length > 0 && (
          <Card>
            {pages.map(({ also: _also, ...page }) => (
              <LinkRow key={page.to} {...page} />
            ))}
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
