import { MAX_PINNED, pinnedFirst, usePins } from '@/auden/playlists/pins';
import { useState } from 'react';
import { toast } from '@/state/toast';
import { Menu, MenuItem } from '@/components/Menu';
import { ArrowUpRight, CircleArrowDown, ListMusic, Plus, Settings, Sparkles, Pin } from 'lucide-react';
import type { CSSProperties, MouseEvent } from 'react';
import { MdOutlineExtension } from 'react-icons/md';
import { useLocation, useNavigate } from 'react-router';
import { PrefetchLink, PrefetchNavLink } from '@/components/PrefetchLink';
import { LogoMark } from '@/components/icons/LogoMark';
import {
  AlbumsIcon,
  AllPlaylistsIcon,
  ArtistsIcon,
  DownloadsNavIcon,
  HomeIcon,
  MadeForYouIcon,
  NewIcon,
  RecentlyAddedIcon,
  SearchIcon,
  SongsIcon,
  type NavIconProps,
} from '@/components/icons/NavIcons';
import { hrefFor } from '@/components/music/links';
import { isQueueSourceCurrent } from '@/components/music/nowPlayingMatch';
import { PlayingIndicator } from '@/components/music/PlayingIndicator';
import { config } from '@/config';
import { desktop } from '@/desktop';
import { LIBRARY_SECTIONS, type LibrarySection } from '@/data/music/library';
import { useLibraryPlaylists, useSignedIn } from '@/data/music/queries';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useLocalPlaylists, type PlaylistSummary } from '@/auden/playlists/store';
import { useNewPlaylistFlow } from '@/auden/playlists/ui/newPlaylistFlow';
import { useCoverOf } from '@/auden/playlists/ui/cover';
import { Artwork } from '@/components/music/Artwork';
import { useSpotifyPlaylists } from '@/data/spotify/queries';
import { useExtensionUpdate } from '@/extension/useExtensionUpdate';
import { useSpotifySignedIn } from '@/extension/useSpotifyAuth';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { AccountButton } from './AccountButton';
import { ProfileButton } from '@/auden/profile/ProfileButton';
import { openUpdateDialog, useSoftwareUpdate } from './softwareUpdate';
import {
  getLastNonSettingsHref,
  getLastSearchHref,
  isSettingsPath,
  scrollPageToTop,
} from './navigationMemory';

interface NavItem {
  to: string;
  label: string;
  /** The label is a translation key, not English text. */
  translate?: boolean;
  Icon: (props: NavIconProps) => React.ReactNode;
}

const PRIMARY: NavItem[] = [
  { to: '/search', label: translateUi('pc.search'), Icon: SearchIcon },
  { to: '/home', label: translateUi('pc.home'), Icon: HomeIcon },
  { to: '/new', label: translateUi('pc.new'), Icon: NewIcon },
];

const LIBRARY_ICONS: Record<Exclude<LibrarySection, 'playlists'>, NavItem['Icon']> = {
  recent: RecentlyAddedIcon,
  artists: ArtistsIcon,
  albums: AlbumsIcon,
  songs: SongsIcon,
  'made-for-you': MadeForYouIcon,
};

// Replay's sparkle, drawn at the nav icons' size (lucide, not one of the Apple glyphs).
function ReplayNavIcon({ size = 28, className }: NavIconProps) {
  return <Sparkles size={size} strokeWidth={1.8} className={className} aria-hidden="true" />;
}

// Songs from the user's own folders: no account needed, so it is also shown signed out.
const ON_DEVICE: NavItem = { to: '/local', label: 'sidebar.on_this_device', translate: true, Icon: SongsIcon };

const LIBRARY: NavItem[] = [
  ...(Object.keys(LIBRARY_ICONS) as (keyof typeof LIBRARY_ICONS)[]).map((section) => ({
    to: `/library/${section}`,
    label: LIBRARY_SECTIONS[section].title,
    Icon: LIBRARY_ICONS[section],
  })),
  ON_DEVICE,
  { to: '/downloads', label: translateUi('pc.downloads'), Icon: DownloadsNavIcon },
  { to: '/replay', label: translateUi('pc.replay'), Icon: ReplayNavIcon },
];

const DOWNLOADS_ONLY: NavItem[] = [{ to: '/downloads', label: translateUi('pc.downloads'), Icon: DownloadsNavIcon }];

/** A playlist's cover at sidebar size: its artwork, or a tinted square with the list glyph when it has none. */
function LocalPlaylistCover({ summary }: { summary: PlaylistSummary }) {
  const cover = useCoverOf(summary);
  return (
    <span className="block size-6 overflow-hidden rounded-[6px]">
      {cover ? (
        <Artwork src={cover} displayWidth={24} radius="6px" />
      ) : (
        <span className="grid size-full place-items-center bg-[linear-gradient(135deg,color-mix(in_srgb,var(--systemPrimary)_24%,transparent),color-mix(in_srgb,var(--systemPrimary)_8%,transparent))] text-secondary">
          <ListMusic size={12} strokeWidth={1.8} />
        </span>
      )}
    </span>
  );
}

/**
 * The playlists kept on this device, under a "Playlists" sub-header with a hover-only "+" for a new one.
 * The header always shows (signed in or out); the rows only when there are any.
 */
function LocalPlaylistNav({ onNavigate }: { onNavigate: () => void }) {
  const lists = useLocalPlaylists();
  const pinned = usePins((s) => s.pinned);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; id: string } | null>(null);
  return (
    <>
      <div className="group flex items-center justify-between">
        <h2 className={sectionHeader}>{translateUi('sidebar.playlists')}</h2>
        <button
          type="button"
          aria-label={translateUi('playlists_tab.new_playlist')}
          title={translateUi('playlists_tab.new_playlist')}
          onClick={() => useNewPlaylistFlow.getState().open()}
          className="mr-1 grid size-6 place-items-center rounded-[6px] text-secondary opacity-0 transition-[opacity,color] duration-150 hover:text-primary focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
        >
          <Plus size={14} strokeWidth={2} />
        </button>
      </div>
      {lists.data?.length ? (
        <ul className={list} aria-label={translateUi('sidebar.playlists_on_this_device')}>
          {pinnedFirst(lists.data, (s) => s.playlist.id, pinned).map((summary) => (
            <li
              key={summary.playlist.id}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ anchor: e.currentTarget, id: summary.playlist.id });
              }}
            >
              <SectionNavLink
                to={`/local/playlist/${encodeURIComponent(summary.playlist.id)}`}
                className={item}
                onNavigate={onNavigate}
              >
                <span className={icon}>
                  <LocalPlaylistCover summary={summary} />
                </span>
                <span className={navLabel}>{summary.playlist.title}</span>
                {pinned.includes(summary.playlist.id) && <Pin size={12} className="ml-auto flex-none text-secondary" aria-label={translateUi('pins.pinned')} />}
              </SectionNavLink>
            </li>
          ))}
        </ul>
      ) : null}
      {menu && (
        <Menu anchor={menu.anchor} onClose={() => setMenu(null)} label={translateUi('sidebar.playlists')}>
          <MenuItem
            onSelect={() => {
              if (!usePins.getState().toggle(menu.id)) toast(translateUi('pins.limit', { count: MAX_PINNED }));
              setMenu(null);
            }}
          >
            {translateUi(pinned.includes(menu.id) ? 'pins.unpin' : 'pins.pin')}
          </MenuItem>
        </Menu>
      )}
    </>
  );
}

// A sidebar row; NavLink sets aria-current on the page's own row.
const item =
  'group flex h-9 items-center gap-2.5 mb-0.5 px-2.5 py-1 rounded-[11px] type-body-reduced text-primary transition-[background-color] duration-150 hover:bg-quinary aria-[current=page]:bg-[color-mix(in_srgb,var(--systemPrimary)_10%,transparent)]';
// Apple's glyphs, drawn at 24px (their 24-unit box), which the user preferred to Apple's own 28px.
const icon =
  'inline-grid size-6 flex-none place-items-center transition-colors duration-200 [color:var(--artist-icon,var(--systemPrimary))] group-aria-[current=page]:[color:var(--artist-icon,var(--keyColor))]';
const navLabel = 'min-w-0 truncate';
// "Library", "Playlists" (report §1: 12px/15px 600, secondary, padding 4px 8px).
const sectionHeader = 'mt-4 px-2 py-1 type-callout-emphasized text-secondary';
const list = 'flex flex-col';

function SectionNavLink({
  to,
  end,
  className,
  onNavigate,
  children,
}: {
  to: string;
  end?: boolean;
  className: string;
  onNavigate: () => void;
  children: React.ReactNode;
}) {
  const location = useLocation();
  const target = to === '/search' && location.pathname !== '/search' ? getLastSearchHref() : to;
  const targetPath = target.split(/[?#]/)[0] ?? target;
  const sameHref = `${location.pathname}${location.search}` === target;

  return (
    <PrefetchNavLink
      to={target}
      end={end}
      state={{ restoreScroll: true }}
      className={className}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (sameHref) {
          e.preventDefault();
          scrollPageToTop();
          if (targetPath === '/search') {
            document.querySelector<HTMLInputElement>('main input[type="search"]')?.focus();
          }
        }
        onNavigate();
      }}
    >
      {children}
    </PrefetchNavLink>
  );
}

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate: () => void }) {
  return (
    <ul className={list}>
      {items.map(({ to, label, translate, Icon }) => (
        <li key={to}>
          <SectionNavLink to={to} className={item} onNavigate={onNavigate}>
            <Icon size={24} className={icon} />
            <span className={navLabel}>{translate ? translateUi(label) : label}</span>
          </SectionNavLink>
        </li>
      ))}
    </ul>
  );
}

/** Library and Playlists (report §1), once YouTube requests are made as the user. */
function LibraryNav({ onNavigate }: { onNavigate: () => void }) {
  const playlists = useLibraryPlaylists();
  const activeSource = usePlayer((s) => (s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null));
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  return (
    <>
      <h2 className={sectionHeader}>{translateUi('pc.library')}</h2>
      <NavList items={LIBRARY} onNavigate={onNavigate} />
      <LocalPlaylistNav onNavigate={onNavigate} />
      <h2 className={sectionHeader}>{translateUi('pc.playlists')}</h2>
      <ul className={list}>
        <li>
          <SectionNavLink to="/library/playlists" className={item} onNavigate={onNavigate}>
            <AllPlaylistsIcon size={24} className={icon} />
            <span className={navLabel}>{LIBRARY_SECTIONS.playlists.title}</span>
          </SectionNavLink>
        </li>
        {playlists.data?.map((playlist) => {
          const isCurrent = isQueueSourceCurrent(activeSource, 'playlist', playlist.id);
          return (
            <li key={playlist.id}>
              <SectionNavLink to={hrefFor(playlist) ?? '/library/playlists'} className={item} onNavigate={onNavigate}>
                <span className={icon}>
                  <ListMusic size={17} strokeWidth={1.8} />
                </span>
                <span className={navLabel}>{playlist.title}</span>
                {isCurrent && (
                  <PlayingIndicator
                    playing={playing}
                    plate={false}
                    className="ml-auto shrink-0 [color:var(--artist-icon,var(--keyColor))]"
                  />
                )}
              </SectionNavLink>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Spotify's playlists, once the extension can read them as the user (prompt §7.1). */
function SpotifyNav({ onNavigate }: { onNavigate: () => void }) {
  const playlists = useSpotifyPlaylists();
  const activeSource = usePlayer((s) => (s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null));
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  return (
    <>
      <h2 className={sectionHeader}>Spotify</h2>
      <ul className={list}>
        <li>
          <SectionNavLink to="/spotify" end className={item} onNavigate={onNavigate}>
            <AllPlaylistsIcon size={24} className={icon} />
            <span className={navLabel}>{translateUi('pc.all_spotify_playlists')}</span>
          </SectionNavLink>
        </li>
        {playlists.data?.map((playlist) => {
          const isCurrent = isQueueSourceCurrent(activeSource, 'spotify-playlist', playlist.id);
          return (
            <li key={playlist.id}>
              <SectionNavLink to={`/spotify/playlist/${encodeURIComponent(playlist.id)}`} className={item} onNavigate={onNavigate}>
                <span className={icon}>
                  <ListMusic size={17} strokeWidth={1.8} />
                </span>
                <span className={navLabel}>{playlist.name}</span>
                {isCurrent && (
                  <PlayingIndicator
                    playing={playing}
                    plate={false}
                    className="ml-auto shrink-0 [color:var(--artist-icon,var(--keyColor))]"
                  />
                )}
              </SectionNavLink>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * macOS draws its own window buttons (the traffic lights) at the top-left of
 * the window, at desktop/src/main.ts's trafficLightPosition; the sidebar
 * keeps that strip clear, and draggable, so the logo sits below them.
 */
const MAC_TRAFFIC_LIGHTS = desktop?.platform === 'darwin';

/** The left glass sidebar (report §1). */
export function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const drawerOpen = useUi((s) => s.drawerOpen);
  const setDrawerOpen = useUi((s) => s.setDrawerOpen);
  const update = useExtensionUpdate();
  const softwareUpdate = useSoftwareUpdate();
  const signedIn = useSignedIn();
  const spotifySignedIn = useSpotifySignedIn();
  const close = () => setDrawerOpen(false);
  const inSettings = isSettingsPath(location.pathname);

  return (
    <>
      {/* Below 484px the sidebar is a drawer opened from the top bar's menu button. */}
      <nav
        className="glass-pill absolute inset-y-0 left-0 z-(--z-web-chrome) flex w-(--web-navigation-width) flex-col overflow-hidden rounded-none shadow-none! [contain:layout_style] after:shadow-[inset_-1px_0_0_var(--glassMaterialInnerStroke)]! max-sm:w-[min(280px,100vw)] max-sm:-translate-x-full max-sm:transition-transform max-sm:duration-(--duration-panel) max-sm:ease-panel max-sm:will-change-transform max-sm:data-[open=true]:translate-none"
        data-open={drawerOpen}
        aria-label={translateUi('pc.main')}
      >
        {MAC_TRAFFIC_LIGHTS && (
          <div className="relative z-1 h-10 flex-none" style={{ WebkitAppRegion: 'drag' } as CSSProperties} aria-hidden="true" />
        )}
        <div className={`relative z-1 flex items-center px-4.5 ${MAC_TRAFFIC_LIGHTS ? 'h-12' : 'mt-1 h-15'}`}>
          <PrefetchLink
            to="/home"
            state={{ restoreScroll: true }}
            className="inline-flex items-center gap-2 rounded-[6px]"
            aria-label={translateUi('pc.auden_home')}
            onClick={(e) => {
              if (location.pathname === '/home') {
                e.preventDefault();
                scrollPageToTop();
              }
              close();
            }}
          >
            {/* White on dark, as Apple's own wordmark; tints to the artist's colour on artist pages while leaving the text primary. */}
            <LogoMark size={22} className="transition-colors duration-200 [color:var(--artist-icon,var(--systemPrimary))]" />
            <span className="type-[700_19px/24px] tracking-[-0.01em]">Auden</span>
          </PrefetchLink>
        </div>
        <div className="relative z-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-1 [mask-image:linear-gradient(180deg,transparent_0%,#000_10px,#000_calc(100%-12px),transparent_100%)] [scrollbar-width:none]">
          <NavList items={PRIMARY} onNavigate={close} />
          {signedIn ? (
            <LibraryNav onNavigate={close} />
          ) : (
            <>
              <h2 className={sectionHeader}>{translateUi('pc.library')}</h2>
              <NavList items={[ON_DEVICE, ...DOWNLOADS_ONLY]} onNavigate={close} />
              <LocalPlaylistNav onNavigate={close} />
            </>
          )}
          {spotifySignedIn && <SpotifyNav onNavigate={close} />}
        </div>
        <div className="relative z-1 flex flex-col gap-2 px-3 pt-2.5 pb-4">
          {!config.desktop && (
            <SectionNavLink to="/extension" className={item} onNavigate={close}>
              {/* Chrome's own toolbar glyph for extensions (Material "extension"). */}
              <span className={icon}>
                <MdOutlineExtension size={18} />
              </span>
              <span className={navLabel}>{translateUi('ui.auden_extension')}</span>
              {update.state === 'available' && (
                <span className="ml-auto rounded-[10px] bg-key px-[7px] py-0.5 type-subhead-emphasized text-white" title={translateUi('pc.version_version_is_available', { version: update.latest.version })}>
                  {translateUi('pc.update')}
                </span>
              )}
            </SectionNavLink>
          )}
          {config.desktop && softwareUpdate?.available && (
            <button type="button" className={`${item} w-full text-left`} onClick={openUpdateDialog}>
              <span className={icon}>
                <CircleArrowDown size={18} />
              </span>
              <span className={navLabel}>
                {softwareUpdate.download.state === 'ready'
                  ? translateUi('pc.install_update')
                  : softwareUpdate.download.state === 'downloading'
                    ? translateUi('pc.downloading_update')
                    : translateUi('pc.software_update')}
              </span>
              <span className="ml-auto rounded-[10px] bg-key px-[7px] py-0.5 type-subhead-emphasized text-white" title={translateUi('pc.auden_version_is_available', { version: softwareUpdate.available.version })}>
                {softwareUpdate.available.version}
              </span>
            </button>
          )}
          <ProfileButton />
          {!config.desktop && <AccountButton />}
          <div className="flex items-center justify-between gap-2">
            {config.desktop ? (
              <div className="min-w-0 flex-1">
                <AccountButton />
              </div>
            ) : (
              <a className="inline-flex items-center gap-1 ps-1 type-callout text-primary hover:underline" href={config.androidAppUrl} target="_blank" rel="noreferrer">
                <span>{translateUi('pc.get_the_android_app')}</span>
                <ArrowUpRight size={14} strokeWidth={2} className="transition-colors duration-200 [color:var(--artist-icon,currentColor)]" />
              </a>
            )}
            <PrefetchNavLink
              to="/settings"
              className="grid size-7 flex-none place-items-center rounded-nav text-secondary hover:bg-quinary hover:text-primary aria-[current=page]:bg-quinary aria-[current=page]:text-primary"
              aria-label={inSettings ? translateUi('pc.close_settings') : translateUi('pc.settings')}
              title={inSettings ? translateUi('pc.back_to_previous_page') : translateUi('pc.settings')}
              onClick={(e) => {
                if (inSettings) {
                  e.preventDefault();
                  navigate(getLastNonSettingsHref(), { state: { restoreScroll: true } });
                }
                close();
              }}
            >
              <Settings size={17} strokeWidth={1.9} className="transition-colors duration-200 [color:var(--artist-icon,currentColor)]" />
            </PrefetchNavLink>
          </div>
        </div>
      </nav>
      {drawerOpen && <div className="absolute inset-0 z-[calc(var(--z-web-chrome)-1)] hidden bg-scrim max-sm:block" onClick={close} aria-hidden="true" />}
    </>
  );
}
