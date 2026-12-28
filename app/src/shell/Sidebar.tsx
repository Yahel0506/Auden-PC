import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { MAX_PINNED, usePins } from '@/auden/playlists/pins';
import { PinMenuItem } from '@/auden/playlists/ui/PinMenuItem';
import { useEffect, useRef, useState } from 'react';
import { recentHref, RECENTS_SHOWN, startRecording, useRecents } from '@/auden/library/recents';
import { Menu, type MenuPoint } from '@/components/Menu';
import { BcPin, MdAdd, MdMoreHoriz, SfAlbum, SfChevronRight, SfDownload, SfPlaylistPlay, SfExtension } from '@/components/icons/mobile';
import type { CSSProperties, MouseEvent } from 'react';
import { useLocation } from 'react-router';
import { PrefetchLink, PrefetchNavLink } from '@/components/PrefetchLink';
import { LogoMark } from '@/components/icons/LogoMark';
import {
  AlbumsIcon,
  ArtistsIcon,
  DjNavIcon,
  DownloadsNavIcon,
  FoldersNavIcon,
  GenresNavIcon,
  HomeIcon,
  NewIcon,
  ReplayNavIcon,
  SearchIcon,
  SidebarIcon,
  type NavIconProps,
} from '@/components/icons/NavIcons';
import { isQueueSourceCurrent } from '@/components/music/nowPlayingMatch';
import { PlayingIndicator } from '@/components/music/PlayingIndicator';
import { useDjSettings } from '@/auden/dj/settings';
import { config } from '@/config';
import { desktop } from '@/desktop';
import { usePlaylistEntries, type PlaylistEntry } from '@/auden/library/ui/allPlaylists';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { type PlaylistSummary } from '@/auden/playlists/store';
import { useNewPlaylistFlow } from '@/auden/playlists/ui/newPlaylistFlow';
import { useCoverOf } from '@/auden/playlists/ui/cover';
import { Artwork } from '@/components/music/Artwork';
import { TopPickThumb } from '@/auden/home/ui/TopPickThumb';
import { useExtensionUpdate } from '@/extension/useExtensionUpdate';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { AccountButton } from './AccountButton';
import { useSidebarDrop } from './sidebar/useSidebarDrop';
import { useHasReplay } from '@/auden/replay/ui/useReplaySummary';
import { ProfileButton } from '@/auden/profile/ProfileButton';
import { openUpdateDialog, useSoftwareUpdate } from './softwareUpdate';
import {
  getLastSearchHref,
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
  { to: '/dj', label: translateUi('pc.dj'), Icon: DjNavIcon },
];

// The Library block, in the order the listener asked for: each opens its own section.
const LIBRARY: NavItem[] = [
  { to: '/downloads', label: translateUi('pc.downloads'), Icon: DownloadsNavIcon },
  { to: '/library/artists', label: translateUi('pc.artists'), Icon: ArtistsIcon },
  { to: '/library/albums', label: translateUi('pc.albums'), Icon: AlbumsIcon },
  { to: '/library/genres', label: translateUi('local_library_page.tab_genres'), Icon: GenresNavIcon },
  { to: '/library/folders', label: translateUi('local_library_page.tab_folders'), Icon: FoldersNavIcon },
];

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
          <SfPlaylistPlay size={12} />
        </span>
      )}
    </span>
  );
}

// A sidebar row; NavLink sets aria-current on the page's own row. The selection behind it is the drop (sidebar/), which
// travels between the rows of the list; the footer's rows, outside the list, keep a plain selected fill.
// The page's own row is in the accent, glyph and words, with the drop over it and without: what lands is what the lens showed.
const item =
  'group flex h-9 items-center gap-2.5 mb-0.5 px-2.5 py-1 rounded-[11px] type-body-reduced [color:var(--systemPrimary)] transition-[background-color,color] duration-200 not-aria-[current=page]:hover:bg-quinary aria-[current=page]:[color:var(--artist-icon,var(--keyColor))]';
const itemSelectedFill = 'aria-[current=page]:bg-[color-mix(in_srgb,var(--systemPrimary)_10%,transparent)]';
// Apple's glyphs, drawn at 24px (their 24-unit box), which the user preferred to Apple's own 28px.
const icon =
  'inline-grid size-6 flex-none place-items-center transition-colors duration-200 [color:var(--artist-icon,var(--systemPrimary))] group-aria-[current=page]:[color:var(--artist-icon,var(--keyColor))]';
// Compacted (`data-compact` on the bar), the bar is as wide as its icons: they stay where they are, and the words fade out.
const fadesOut = 'transition-opacity duration-200 sm:group-data-compact/bar:opacity-0';
const navLabel = `min-w-0 truncate ${fadesOut}`;
const wideOnly = 'sm:group-data-compact/bar:hidden';
// "Library", "Playlists" (report §1: 12px/15px 600, secondary, padding 4px 8px). Compacted, a line stands in for the words.
const compactRule =
  "relative after:pointer-events-none after:absolute after:inset-x-2.5 after:top-1/2 after:h-px after:bg-divider after:opacity-0 after:transition-opacity after:duration-200 after:content-[''] sm:group-data-compact/bar:after:opacity-100";
const sectionHeader = `mt-4 px-2 py-1 type-callout-emphasized text-secondary whitespace-nowrap ${compactRule}`;

/** A section's name. */
function SectionHeader({ children }: { children: string }) {
  return (
    <h2 className={sectionHeader}>
      <span className={fadesOut}>{children}</span>
    </h2>
  );
}
const list = 'flex flex-col';

function SectionNavLink({
  to,
  end,
  className,
  onNavigate,
  children,
  label,
  current = 'page',
}: {
  to: string;
  end?: boolean;
  className: string;
  /** The row's words, which are all it has to go by once the bar is compacted. */
  label?: string;
  /** False for a second way to a page whose own row is another: it never wears the selection. */
  current?: 'page' | false;
  onNavigate: () => void;
  children: React.ReactNode;
}) {
  const location = useLocation();
  const target = to === '/search' && location.pathname !== '/search' ? getLastSearchHref() : to;
  const targetPath = target.split(/[?#]/)[0] ?? target;
  const sameHref = `${location.pathname}${location.search}` === target;
  const compact = useUi((s) => s.sidebarCompact);

  return (
    <PrefetchNavLink
      to={target}
      end={end}
      state={{ restoreScroll: true }}
      className={className}
      // The router compares paths only: a device group's page is its section's plus `?group=`, and is current only as a whole.
      aria-current={!current || (target.includes('?group=') && !sameHref) ? 'false' : 'page'}
      title={compact ? label : undefined}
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
          <SectionNavLink to={to} className={item} onNavigate={onNavigate} label={translate ? translateUi(label) : label}>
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
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; id: string; at: MenuPoint } | null>(null);
  if (lists.length === 0) return null;
  const shown = open ? lists : lists.slice(0, RECENTS_SHOWN);
  return (
    <>
      <SectionHeader>{translateUi('sidebar.recents')}</SectionHeader>
      <ul className={list} aria-label={translateUi('sidebar.recents')} id="sidebar-recents">
        {shown.map((r) => {
          const own = r.kind === 'local' ? entries.find((e) => e.id === r.id)?.local : undefined;
          // Only a list of the library: Pinned has no other to show.
          const pinnable = entries.some((e) => e.id === r.id);
          return (
            <li
              key={`${r.kind}-${r.id}`}
              onContextMenu={(e) => {
                if (!pinnable) return;
                e.preventDefault();
                setMenu({ anchor: e.currentTarget, id: r.id, at: { x: e.clientX, y: e.clientY } });
              }}
            >
              <SectionNavLink to={recentHref(r)} className={item} onNavigate={onNavigate} label={r.title}>
                <span className={icon}>
                  {own ? <LocalPlaylistCover summary={own} /> : r.kind === 'pick' ? <TopPickThumb kind={r.id} fallback={r.thumbnail} /> : r.thumbnail ? (
                    <span className={`block size-6 overflow-hidden ${r.kind === 'artist' ? 'rounded-full' : 'rounded-[6px]'}`}><Artwork src={r.thumbnail} displayWidth={24} radius={r.kind === 'artist' ? '50%' : '6px'} /></span>
                  ) : r.kind === 'album' || r.kind === 'device-album' ? <SfAlbum size={17} /> : r.kind === 'artist' || r.kind === 'device-artist' ? <ArtistsIcon size={24} /> : <SfPlaylistPlay size={17} />}
                </span>
                <span className={navLabel}>{r.title}</span>
              </SectionNavLink>
            </li>
          );
        })}
      </ul>
      {lists.length > RECENTS_SHOWN && (
        <button type="button" className={`${item} w-full text-left`} aria-expanded={open} aria-controls="sidebar-recents" title={translateUi(open ? 'sidebar.recents_less' : 'sidebar.recents_more')} onClick={() => setOpen(!open)}>
          <span className="grid size-6 flex-none place-items-center text-secondary opacity-0 transition-opacity duration-200 sm:group-data-compact/bar:opacity-100" aria-hidden="true">
            <MdMoreHoriz size={20} />
          </span>
          <span className={navLabel}>{translateUi(open ? 'sidebar.recents_less' : 'sidebar.recents_more')}</span>
        </button>
      )}
      {menu && (
        <Menu anchor={menu.anchor} at={menu.at} onClose={() => setMenu(null)} label={translateUi('sidebar.recents')}>
          <PinMenuItem id={menu.id} onDone={() => setMenu(null)} />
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
      <SectionNavLink to={entry.to} className={item} onNavigate={onNavigate} label={entry.title}>
        <span className={icon}>
          {entry.local ? <LocalPlaylistCover summary={entry.local} /> : <SfPlaylistPlay size={17} />}
        </span>
        <span className={navLabel}>{entry.title}</span>
        {isCurrent ? (
          <PlayingIndicator playing={playing} plate={false} className={`ml-auto shrink-0 [color:var(--artist-icon,var(--keyColor))] ${wideOnly}`} />
        ) : (
          pinned && <BcPin size={12} className={`ml-auto flex-none text-secondary ${wideOnly}`} aria-label={translateUi('pins.pinned')} />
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
          <SectionHeader>{translateUi('sidebar.pinned')}</SectionHeader>
          <ul className={list} aria-label={translateUi('sidebar.pinned')}>
            {pinned.map((entry) => (
              <PlaylistRow key={`${entry.kind}-${entry.id}`} entry={entry} onNavigate={onNavigate} pinned onMenu={onMenu} />
            ))}
          </ul>
        </>
      )}
      <RecentsNav onNavigate={onNavigate} entries={entries} />
      <SectionHeader>{translateUi('pc.library')}</SectionHeader>
      <NavList items={LIBRARY} onNavigate={onNavigate} />
      {/* The whole bar of the section opens the playlists' own screen; the "+" at its end makes a new one. A row like the others, so the selection comes down on it. */}
      <div className="group/playlists relative mt-2.5 -mb-1">
        <h2>
          <SectionNavLink to="/library/playlists" end className={`${item} pl-2!`} onNavigate={onNavigate} label={translateUi('sidebar.open_playlists')}>
            <span className={`flex min-w-0 items-center gap-1 type-callout-emphasized text-secondary group-aria-[current=page]:text-[inherit] ${wideOnly}`}>
              <span className="truncate">{translateUi('sidebar.playlists')}</span>
              <SfChevronRight size={11} className="flex-none opacity-70 transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
            <span className="hidden size-6 flex-none place-items-center sm:group-data-compact/bar:grid sm:group-data-compact/bar:ml-0.5">
              <SfPlaylistPlay size={24} />
            </span>
          </SectionNavLink>
        </h2>
        <button
          type="button"
          aria-label={translateUi('playlists_tab.new_playlist')}
          title={translateUi('playlists_tab.new_playlist')}
          onClick={() => useNewPlaylistFlow.getState().open()}
          className={`absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-[6px] text-secondary opacity-0 transition-[opacity,color] duration-150 hover:text-primary focus-visible:opacity-100 group-focus-within/playlists:opacity-100 group-hover/playlists:opacity-100 ${wideOnly}`}
        >
          <MdAdd size={14} />
        </button>
      </div>
      <ul className={list} aria-label={translateUi('sidebar.playlists')}>
        {rest.slice(0, SIDEBAR_PLAYLISTS).map((entry) => (
          <PlaylistRow key={`${entry.kind}-${entry.id}`} entry={entry} onNavigate={onNavigate} pinned={false} onMenu={onMenu} />
        ))}
        {rest.length > SIDEBAR_PLAYLISTS && (
          <li className={wideOnly}>
            <SectionNavLink to="/library/playlists" end className={item} onNavigate={onNavigate} current={false}>
              <span className={icon}>
                <SfPlaylistPlay size={24} />
              </span>
              <span className={navLabel}>{translateUi('sidebar.show_more')}</span>
            </SectionNavLink>
          </li>
        )}
      </ul>
      {menu && (
        <Menu anchor={menu.anchor} at={menu.at} onClose={() => setMenu(null)} label={translateUi('sidebar.playlists')}>
          <PinMenuItem id={menu.id} onDone={() => setMenu(null)} />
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
  const drawerOpen = useUi((s) => s.drawerOpen);
  const setDrawerOpen = useUi((s) => s.setDrawerOpen);
  const update = useExtensionUpdate();
  const softwareUpdate = useSoftwareUpdate();
  const close = () => setDrawerOpen(false);
  const compact = useUi((s) => s.sidebarCompact);
  const setCompact = useUi((s) => s.setSidebarCompact);
  const djTab = useDjSettings((s) => s.showTab);
  const hasReplay = useHasReplay();
  const scrollRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  useSidebarDrop(scrollRef, fillRef, lensRef, `${location.pathname}${location.search}`);

  return (
    <>
      {/* Below 484px the sidebar is a drawer opened from the top bar's menu button. */}
      <nav
        className="group/bar nav-inset absolute top-(--sidebar-inset) bottom-(--sidebar-inset) left-(--sidebar-inset) z-(--z-web-chrome) flex w-[calc(var(--web-navigation-width)-var(--sidebar-inset)-var(--sidebar-gap))] flex-col overflow-hidden rounded-(--sidebar-radius) squircle-exact [box-shadow:0_0_0_0.85px_rgb(0_0_0/0.12),0_4px_28px_rgb(0_0_0/0.1)] [contain:layout_style] max-sm:w-[min(280px,calc(100vw-var(--sidebar-inset)*2))] max-sm:-translate-x-[calc(100%+var(--sidebar-inset)*2)] max-sm:transition-[transform,translate] max-sm:duration-(--duration-panel) max-sm:ease-panel max-sm:will-change-transform max-sm:data-[open=true]:translate-none"
        data-open={drawerOpen}
        data-compact={compact || undefined}
        aria-label={translateUi('pc.main')}
      >
        {/* The bar's glass is a layer of its own under the rows, not the nav itself: a filter on the nav would be a backdrop root and the drop's lens could not see the rows through it. */}
        <div className="glass-layer pointer-events-none absolute inset-0 rounded-(--sidebar-radius) [--glass-r:28px]" aria-hidden="true">
          <GlassRim />
        </div>
        {MAC_TRAFFIC_LIGHTS && (
          <div className="relative z-1 h-7 flex-none" style={{ WebkitAppRegion: 'drag' } as CSSProperties} aria-hidden="true" />
        )}
        <div className={`relative z-1 flex items-center px-4.5 ${MAC_TRAFFIC_LIGHTS ? 'h-12' : 'mt-1 h-15'}`}>
          <PrefetchLink
            to="/home"
            state={{ restoreScroll: true }}
            // Compacted, the button that opens the bar again has this place.
            className="inline-flex items-center gap-2 rounded-[6px] transition-[opacity,visibility] duration-200 sm:group-data-compact/bar:invisible sm:group-data-compact/bar:opacity-0"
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
          {/* At the bar's top right corner, which compacted is over the icons' own column. */}
          <button
            type="button"
            className="absolute top-1/2 right-3 grid size-9 -translate-y-1/2 place-items-center rounded-[11px] text-secondary transition-[right,color,background-color] duration-(--duration-panel) ease-panel hover:bg-quinary hover:text-primary sm:group-data-compact/bar:right-4 max-sm:hidden"
            aria-label={translateUi(compact ? 'sidebar.expand' : 'sidebar.compact')}
            title={translateUi(compact ? 'sidebar.expand' : 'sidebar.compact')}
            aria-expanded={!compact}
            onClick={() => setCompact(!compact)}
          >
            <SidebarIcon size={20} />
          </button>
        </div>
        <div className="relative z-1 min-h-0 flex-1">
          <div ref={fillRef} className="pointer-events-none absolute inset-x-0 top-[calc(var(--drop-bleed)*-1)] bottom-[calc(var(--drop-bleed)*-1)] z-0 overflow-hidden" aria-hidden="true" />
          <div ref={scrollRef} className="relative z-1 size-full overflow-y-auto overscroll-contain px-3 py-1 [mask-image:linear-gradient(180deg,transparent_0%,#000_10px,#000_calc(100%-12px),transparent_100%)] [scrollbar-width:none]">
            <NavList items={PRIMARY.filter((item) => (djTab || item.to !== '/dj') && (hasReplay || item.to !== '/replay'))} onNavigate={close} />
            <LibraryNav onNavigate={close} />
          </div>
          <div ref={lensRef} className="pointer-events-none absolute inset-x-0 top-[calc(var(--drop-bleed)*-1)] bottom-[calc(var(--drop-bleed)*-1)] z-2 overflow-hidden" aria-hidden="true" />
        </div>
        <div className="relative z-1 flex flex-col gap-2 px-3 pt-2.5 pb-4">
          {!config.desktop && (
            <SectionNavLink to="/extension" className={`${item} ${itemSelectedFill}`} onNavigate={close}>
              {/* Chrome's own toolbar glyph for extensions (Material "extension"). */}
              <span className={icon}>
                <SfExtension size={18} />
              </span>
              <span className={navLabel}>{translateUi('ui.auden_extension')}</span>
              {update.state === 'available' && (
                <span className={`ml-auto rounded-[10px] bg-key px-[7px] py-0.5 type-subhead-emphasized text-white ${wideOnly}`} title={translateUi('pc.version_version_is_available', { version: update.latest.version })}>
                  {translateUi('pc.update')}
                </span>
              )}
            </SectionNavLink>
          )}
          {config.desktop && softwareUpdate?.available && (
            <button type="button" className={`${item} w-full text-left`} onClick={openUpdateDialog}>
              <span className={`${icon} sm:group-data-compact/bar:[color:var(--keyColor)]`}>
                <SfDownload size={18} />
              </span>
              <span className={navLabel}>
                {softwareUpdate.download.state === 'ready'
                  ? translateUi('pc.install_update')
                  : softwareUpdate.download.state === 'downloading'
                    ? translateUi('pc.downloading_update')
                    : translateUi('pc.software_update')}
              </span>
              <span className={`ml-auto rounded-[10px] bg-key px-[7px] py-0.5 type-subhead-emphasized text-white ${wideOnly}`} title={translateUi('pc.auden_version_is_available', { version: softwareUpdate.available.version })}>
                {softwareUpdate.available.version}
              </span>
            </button>
          )}
          <AccountButton />
          <ProfileButton />
          {!config.desktop && (
            <a className="inline-flex items-center gap-1 ps-1 sm:group-data-compact/bar:hidden type-callout text-primary hover:underline" href={config.androidAppUrl} target="_blank" rel="noreferrer">
              <span>{translateUi('pc.get_the_android_app')}</span>
              <SfChevronRight size={14} className="transition-colors duration-200 [color:var(--artist-icon,currentColor)]" />
            </a>
          )}
        </div>
      </nav>
      {drawerOpen && <div className="absolute inset-0 z-[calc(var(--z-web-chrome)-1)] hidden bg-scrim max-sm:block" onClick={close} aria-hidden="true" />}
    </>
  );
}
