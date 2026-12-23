import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { MAX_PINNED, usePins } from '@/auden/playlists/pins';
import { useEffect, useRef, useState } from 'react';
import { RECENTS_SHOWN, startRecording, useRecents, type RecentList } from '@/auden/library/recents';
import { toast } from '@/state/toast';
import { Menu, MenuItem, type MenuPoint } from '@/components/Menu';
import { ArrowUpRight, CircleArrowDown, Disc3, Folder, ListMusic, Plus, Settings, Sparkles, Tags, Pin } from 'lucide-react';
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
  NewIcon,
  SearchIcon,
  type NavIconProps,
} from '@/components/icons/NavIcons';
import { isQueueSourceCurrent } from '@/components/music/nowPlayingMatch';
import { PlayingIndicator } from '@/components/music/PlayingIndicator';
import { config } from '@/config';
import { desktop } from '@/desktop';
import { usePlaylistEntries, type PlaylistEntry } from '@/auden/library/ui/allPlaylists';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { type PlaylistSummary } from '@/auden/playlists/store';
import { useNewPlaylistFlow } from '@/auden/playlists/ui/newPlaylistFlow';
import { useCoverOf } from '@/auden/playlists/ui/cover';
import { Artwork } from '@/components/music/Artwork';
import { useExtensionUpdate } from '@/extension/useExtensionUpdate';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { AccountButton } from './AccountButton';
import { useSidebarDrop } from './sidebar/useSidebarDrop';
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
  { to: '/replay', label: translateUi('pc.replay'), Icon: ReplayNavIcon },
];

// Replay's sparkle, drawn at the nav icons' size (lucide, not one of the Apple glyphs).
function ReplayNavIcon({ size = 28, className }: NavIconProps) {
  return <span className={className} style={{ width: size, height: size }} aria-hidden="true"><Sparkles size={18} strokeWidth={1.7} /></span>;
}

// The Library block, in the order the listener asked for: each opens its own section.
const LIBRARY: NavItem[] = [
  { to: '/downloads', label: translateUi('pc.downloads'), Icon: DownloadsNavIcon },
  { to: '/library/artists', label: translateUi('pc.artists'), Icon: ArtistsIcon },
  { to: '/library/albums', label: translateUi('pc.albums'), Icon: AlbumsIcon },
  { to: '/library/genres', label: translateUi('local_library_page.tab_genres'), Icon: GenresNavIcon },
  { to: '/library/folders', label: translateUi('local_library_page.tab_folders'), Icon: FoldersNavIcon },
];

function GenresNavIcon({ size = 24, className }: NavIconProps) {
  return <span className={className} style={{ width: size, height: size }} aria-hidden="true"><Tags size={18} strokeWidth={1.7} /></span>;
}
function FoldersNavIcon({ size = 24, className }: NavIconProps) {
  return <span className={className} style={{ width: size, height: size }} aria-hidden="true"><Folder size={18} strokeWidth={1.7} /></span>;
}

/** The playlists listed in the bar before "Show more". */
export const SIDEBAR_PLAYLISTS = 5;

/** A playlist's cover at sidebar size: its artwork, or a tinted square with the list glyph when it has none. */
export function LocalPlaylistCover({ summary, size = 24 }: { summary: PlaylistSummary; size?: number }) {
  const cover = useCoverOf(summary);
  return (
    <span className="block overflow-hidden rounded-[6px]" style={{ width: size, height: size }}>
      {cover ? (
        <Artwork src={cover} displayWidth={size} radius="6px" />
      ) : (
        <span className="grid size-full place-items-center bg-[linear-gradient(135deg,color-mix(in_srgb,var(--systemPrimary)_24%,transparent),color-mix(in_srgb,var(--systemPrimary)_8%,transparent))] text-secondary">
          <ListMusic size={12} strokeWidth={1.8} />
        </span>
      )}
    </span>
  );
}

// A sidebar row; NavLink sets aria-current on the page's own row. The selection behind it is the drop (sidebar/), which
// travels between the rows of the list; the footer's rows, outside the list, keep a plain selected fill.
const item =
  'group flex h-9 items-center gap-2.5 mb-0.5 px-2.5 py-1 rounded-[11px] type-body-reduced text-primary transition-[background-color] duration-150 hover:bg-quinary aria-[current=page]:hover:bg-transparent';
const itemSelectedFill = 'aria-[current=page]:bg-[color-mix(in_srgb,var(--systemPrimary)_10%,transparent)]';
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

/** The lists played lately, six at first and the rest under "Show more", expanded in place. */
function RecentsNav({ onNavigate, entries }: { onNavigate: () => void; entries: PlaylistEntry[] }) {
  const lists = useRecents((s) => s.lists);
  const pinnedIds = usePins((s) => s.pinned);
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; id: string; at: MenuPoint } | null>(null);
  if (lists.length === 0) return null;
  const shown = open ? lists : lists.slice(0, RECENTS_SHOWN);
  const target = (r: RecentList) =>
    r.kind === 'radio' ? `/radio/${encodeURIComponent(r.id)}` : r.kind === 'dj' ? '/dj' : r.kind === 'album' ? `/album/${encodeURIComponent(r.id)}` : r.kind === 'spotify' ? `/spotify/playlist/${encodeURIComponent(r.id)}` : r.kind === 'local' ? `/local/playlist/${encodeURIComponent(r.id)}` : `/playlist/${encodeURIComponent(r.id)}`;
  return (
    <>
      <h2 className={sectionHeader}>{translateUi('sidebar.recents')}</h2>
      <ul className={list} aria-label={translateUi('sidebar.recents')} id="sidebar-recents">
        {shown.map((r) => {
          const own = r.kind === 'local' ? entries.find((e) => e.id === r.id)?.local : undefined;
          const pinnable = r.kind !== 'album' && r.kind !== 'radio' && r.kind !== 'dj';
          return (
            <li
              key={`${r.kind}-${r.id}`}
              onContextMenu={(e) => {
                if (!pinnable) return;
                e.preventDefault();
                setMenu({ anchor: e.currentTarget, id: r.id, at: { x: e.clientX, y: e.clientY } });
              }}
            >
              <SectionNavLink to={target(r)} className={item} onNavigate={onNavigate}>
                <span className={icon}>
                  {own ? <LocalPlaylistCover summary={own} /> : r.thumbnail ? (
                    <span className="block size-6 overflow-hidden rounded-[6px]"><Artwork src={r.thumbnail} displayWidth={24} radius="6px" /></span>
                  ) : r.kind === 'album' ? <Disc3 size={17} strokeWidth={1.8} /> : <ListMusic size={17} strokeWidth={1.8} />}
                </span>
                <span className={navLabel}>{r.title}</span>
              </SectionNavLink>
            </li>
          );
        })}
      </ul>
      {lists.length > RECENTS_SHOWN && (
        <button type="button" className={`${item} w-full text-left`} aria-expanded={open} aria-controls="sidebar-recents" onClick={() => setOpen(!open)}>
          <span className="size-6 flex-none" aria-hidden="true" />
          <span className={navLabel}>{translateUi(open ? 'sidebar.recents_less' : 'sidebar.recents_more')}</span>
        </button>
      )}
      {menu && (
        <Menu anchor={menu.anchor} at={menu.at} onClose={() => setMenu(null)} label={translateUi('sidebar.recents')}>
          <MenuItem
            onSelect={() => {
              if (!usePins.getState().toggle(menu.id)) toast(translateUi('pins.limit', { count: MAX_PINNED }));
              setMenu(null);
            }}
          >
            {translateUi(pinnedIds.includes(menu.id) ? 'pins.unpin' : 'pins.pin')}
          </MenuItem>
        </Menu>
      )}
    </>
  );
}

function PlaylistRow({ entry, onNavigate, pinned, onMenu }: { entry: PlaylistEntry; onNavigate: () => void; pinned: boolean; onMenu: (anchor: HTMLElement, id: string, at: MenuPoint) => void }) {
  const activeSource = usePlayer((s) => (s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null));
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  const isCurrent = entry.sourceType ? isQueueSourceCurrent(activeSource, entry.sourceType, entry.id) : false;
  return (
    <li
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(e.currentTarget, entry.id, { x: e.clientX, y: e.clientY });
      }}
    >
      <SectionNavLink to={entry.to} className={item} onNavigate={onNavigate}>
        <span className={icon}>
          {entry.local ? <LocalPlaylistCover summary={entry.local} /> : <ListMusic size={17} strokeWidth={1.8} />}
        </span>
        <span className={navLabel}>{entry.title}</span>
        {isCurrent ? (
          <PlayingIndicator playing={playing} plate={false} className="ml-auto shrink-0 [color:var(--artist-icon,var(--keyColor))]" />
        ) : (
          pinned && <Pin size={12} className="ml-auto flex-none text-secondary" aria-label={translateUi('pins.pinned')} />
        )}
      </SectionNavLink>
    </li>
  );
}

/**
 * Pinned, Library and Playlists, the same signed in or out: Pinned (up to six) only when something is pinned, Library's
 * five sections, then the five newest playlists of every kind and "Show more" when there are others.
 */
function LibraryNav({ onNavigate }: { onNavigate: () => void }) {
  const entries = usePlaylistEntries();
  useEffect(() => startRecording(), []);
  const pinnedIds = usePins((s) => s.pinned);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; id: string; at: MenuPoint } | null>(null);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const pinned = pinnedIds.map((id) => byId.get(id)).filter((e): e is PlaylistEntry => !!e).slice(0, MAX_PINNED);
  const rest = entries.filter((e) => !pinned.includes(e));
  const onMenu = (anchor: HTMLElement, id: string, at: MenuPoint) => setMenu({ anchor, id, at });
  return (
    <>
      {pinned.length > 0 && (
        <>
          <h2 className={sectionHeader}>{translateUi('sidebar.pinned')}</h2>
          <ul className={list} aria-label={translateUi('sidebar.pinned')}>
            {pinned.map((entry) => (
              <PlaylistRow key={`${entry.kind}-${entry.id}`} entry={entry} onNavigate={onNavigate} pinned onMenu={onMenu} />
            ))}
          </ul>
        </>
      )}
      <RecentsNav onNavigate={onNavigate} entries={entries} />
      <h2 className={sectionHeader}>{translateUi('pc.library')}</h2>
      <NavList items={LIBRARY} onNavigate={onNavigate} />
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
      <ul className={list} aria-label={translateUi('sidebar.playlists')}>
        {rest.slice(0, SIDEBAR_PLAYLISTS).map((entry) => (
          <PlaylistRow key={`${entry.kind}-${entry.id}`} entry={entry} onNavigate={onNavigate} pinned={false} onMenu={onMenu} />
        ))}
        {rest.length > SIDEBAR_PLAYLISTS && (
          <li>
            <SectionNavLink to="/library/playlists" end className={item} onNavigate={onNavigate}>
              <span className={icon}>
                <AllPlaylistsIcon size={24} />
              </span>
              <span className={navLabel}>{translateUi('sidebar.show_more')}</span>
            </SectionNavLink>
          </li>
        )}
      </ul>
      {menu && (
        <Menu anchor={menu.anchor} at={menu.at} onClose={() => setMenu(null)} label={translateUi('sidebar.playlists')}>
          <MenuItem
            onSelect={() => {
              if (!usePins.getState().toggle(menu.id)) toast(translateUi('pins.limit', { count: MAX_PINNED }));
              setMenu(null);
            }}
          >
            {translateUi(pinnedIds.includes(menu.id) ? 'pins.unpin' : 'pins.pin')}
          </MenuItem>
        </Menu>
      )}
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
  const close = () => setDrawerOpen(false);
  const inSettings = isSettingsPath(location.pathname);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  useSidebarDrop(scrollRef, fillRef, lensRef, barRef, `${location.pathname}${location.search}`);

  return (
    <>
      {/* Below 484px the sidebar is a drawer opened from the top bar's menu button. */}
      <nav
        ref={barRef}
        className="absolute top-(--sidebar-inset) bottom-(--sidebar-inset) left-(--sidebar-inset) z-(--z-web-chrome) flex w-[calc(var(--web-navigation-width)-var(--sidebar-inset)-var(--sidebar-gap))] flex-col overflow-hidden rounded-(--sidebar-radius) [box-shadow:0_4px_28px_rgb(0_0_0/0.1)] [contain:layout_style] max-sm:w-[min(280px,calc(100vw-var(--sidebar-inset)*2))] max-sm:-translate-x-[calc(100%+var(--sidebar-inset)*2)] max-sm:transition-transform max-sm:duration-(--duration-panel) max-sm:ease-panel max-sm:will-change-transform max-sm:data-[open=true]:translate-none"
        data-open={drawerOpen}
        aria-label={translateUi('pc.main')}
      >
        {/* The bar's glass is a layer of its own under the rows, not the nav itself: a filter on the nav would be a backdrop root and the drop's lens could not see the rows through it. */}
        <div className="glass-layer pointer-events-none absolute inset-0 rounded-(--sidebar-radius) [--glass-r:28px] max-sm:glass-menu max-sm:before:hidden" aria-hidden="true">
          <GlassRim />
        </div>
        {MAC_TRAFFIC_LIGHTS && (
          <div className="relative z-1 h-7 flex-none" style={{ WebkitAppRegion: 'drag' } as CSSProperties} aria-hidden="true" />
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
        <div className="relative z-1 min-h-0 flex-1">
          <div ref={fillRef} className="pointer-events-none absolute inset-x-0 top-[calc(var(--drop-bleed)*-1)] bottom-[calc(var(--drop-bleed)*-1)] z-0 overflow-hidden" aria-hidden="true" />
          <div ref={scrollRef} className="relative z-1 size-full overflow-y-auto overscroll-contain px-3 py-1 [mask-image:linear-gradient(180deg,transparent_0%,#000_10px,#000_calc(100%-12px),transparent_100%)] [scrollbar-width:none]">
            <NavList items={PRIMARY} onNavigate={close} />
            <LibraryNav onNavigate={close} />
          </div>
          <div ref={lensRef} className="pointer-events-none absolute inset-x-0 top-[calc(var(--drop-bleed)*-1)] bottom-[calc(var(--drop-bleed)*-1)] z-2 overflow-hidden" aria-hidden="true" />
        </div>
        <div className="relative z-1 flex flex-col gap-2 px-3 pt-2.5 pb-4">
          {!config.desktop && (
            <SectionNavLink to="/extension" className={`${item} ${itemSelectedFill}`} onNavigate={close}>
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
