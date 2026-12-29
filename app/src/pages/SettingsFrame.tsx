import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { BackButton } from '@/components/BackButton';
import {
  BcDjRing,
  MdClose,
  MdGraphicEq,
  MdHome,
  MdInventory2,
  MdPalette,
  MdPlayArrow,
  MdSearch,
  MdSettings,
  SfCloudOff,
  SfDownloadFill,
  type MobileIcon,
} from '@/components/icons/mobile';
import { LogoMark } from '@/components/icons/LogoMark';
import { PrefetchLink } from '@/components/PrefetchLink';
import { desktop } from '@/desktop';
import { openWhatsNew } from '@/shell/softwareUpdate';
import { SettingsGroup, SettingsRow, SettingsSearch } from './settingsKit';

const SearchedSettings = lazy(() => import('./SearchedSettings'));

export type PageId = 'playback' | 'audio' | 'dj' | 'appearance' | 'home' | 'downloads' | 'offline' | 'backup' | 'desktop';

/** The phone's one card of pages, in its order (SettingsCategory.mainGroups), each with its glyph. apart: a line and some air before it. */
export const PAGES: { id: PageId; title: string; Icon: MobileIcon; apart?: true }[] = [
  { id: 'playback', title: translateUi('pc.playback'), Icon: MdPlayArrow },
  { id: 'audio', title: translateUi('settings_group.audio'), Icon: MdGraphicEq },
  { id: 'dj', title: translateUi('settings_page.auden_dj'), Icon: BcDjRing },
  { id: 'appearance', title: translateUi('pc.appearance'), Icon: MdPalette, apart: true },
  { id: 'home', title: translateUi('set.home'), Icon: MdHome },
  { id: 'downloads', title: translateUi('pc.downloads'), Icon: SfDownloadFill, apart: true },
  { id: 'offline', title: translateUi('offline.mode'), Icon: SfCloudOff },
  { id: 'backup', title: translateUi('phone.your_data'), Icon: MdInventory2 },
  { id: 'desktop', title: translateUi('settings_group.general'), Icon: MdSettings, apart: true },
];

/**
 * The settings on a computer: the phone's main page (search, pages, credits) stays at the side, and the page picked
 * from it opens beside it. A narrow window has room for one of the two, and goes from one to the other as the phone does.
 *  - page: the one lit in the list. deep: a page opened from another's row (or from the account panel), with a way back.
 *  - lead: over the title, on the way in.
 */
export function SettingsPageFrame({ title, page, deep = false, fallback = '/settings', lead, children }: { title: string; page?: PageId; deep?: boolean; fallback?: string; lead?: ReactNode; children: ReactNode }) {
  const { pathname } = useLocation();
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const root = pathname.replace(/\/$/, '') === '/settings';
  const lit = page ?? PAGES.find((p) => pathname.startsWith(`/settings/${p.id}`))?.id;
  return (
    <div className="mx-auto flex w-full max-w-[1160px] items-start gap-8 @min-[1100px]/page:gap-12 px-(--body-gutter) pt-7 pb-[60px] text-(--set-ink) @max-[720px]/page:block">
      <nav aria-label={translateUi('pc.settings')} className={`sticky top-7 flex max-h-[calc(100dvh-56px-var(--bar-clearance))] w-[256px] flex-none flex-col gap-3 [@media(max-height:790px)]:gap-2 slim-scroll overflow-y-auto rounded-(--sidebar-radius) @min-[1100px]/page:w-[276px] @max-[720px]/page:static @max-[720px]/page:max-h-none @max-[720px]/page:w-full ${root || searching ? '' : '@max-[720px]/page:hidden'}`}>
        <div className="flex-none rounded-(--sidebar-radius) bg-(--set-card) p-3 shadow-[inset_0_0_0_0.5px_var(--set-line)]">
        <form className="relative mb-3 flex h-[36px] [@media(max-height:790px)]:mb-2 [@media(max-height:790px)]:h-8 flex-none items-center rounded-pill bg-(--segmentTrack) ps-3 pe-1.5" role="search" onSubmit={(e) => e.preventDefault()}>
          <MdSearch size={17} aria-hidden="true" className="flex-none text-(--set-muted)" />
          <input
            className="ms-2 min-w-0 flex-1 border-0 bg-transparent text-[14px] leading-5 text-(--set-ink) outline-none placeholder:text-(--set-muted) [&::-webkit-search-cancel-button]:hidden"
            type="search"
            value={query}
            placeholder={translateUi('pc.search_settings')}
            aria-label={translateUi('pc.search_settings')}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          {query && (
            <button type="button" className="grid size-5 flex-none place-items-center rounded-full text-(--set-muted) hover:text-(--set-ink)" aria-label={translateUi('pc.clear')} onClick={() => setQuery('')}>
              <MdClose size={14} />
            </button>
          )}
        </form>
        <ul className={`flex flex-col gap-1 [@media(max-height:790px)]:gap-0 ${searching ? '@max-[720px]/page:hidden' : ''}`}>
          {PAGES.map(({ id, title: name, Icon, apart }) => (
            <li key={id} className={apart ? 'mt-2 border-t border-(--set-line) pt-3 [@media(max-height:790px)]:mt-1.5 [@media(max-height:790px)]:pt-1.5' : undefined}>
              <PrefetchLink
                to={`/settings/${id}`}
                aria-current={!searching && lit === id ? 'page' : undefined}
                onClick={() => setQuery('')}
                className={`group/page flex h-[38px] items-center [@media(max-height:790px)]:h-8 gap-3 rounded-[14px] px-3 text-[14px] leading-[18px] text-(--set-ink) no-underline hover:bg-(--set-hover) aria-[current]:bg-(--segmentTrack) aria-[current]:font-medium ${root ? '@max-[720px]/page:bg-transparent! @max-[720px]/page:font-normal!' : ''}`}
              >
                <Icon size={20} aria-hidden="true" className={`flex-none group-aria-[current]/page:text-key ${root ? '@max-[720px]/page:text-(--set-ink)!' : ''}`} />
                <span className="min-w-0 flex-1 truncate">{name}</span>
              </PrefetchLink>
            </li>
          ))}
        </ul>
        </div>
        {!searching && <Credits />}
      </nav>
      <div className={`min-w-0 flex-1 ${root && !searching ? '@max-[720px]/page:hidden' : ''}`}>
        {searching ? (
          <SettingsSearch query={query}>
            {/* The pages whose name answers, then the rows that do, from every page: controls that work right here. */}
            <SettingsGroup>
              {PAGES.map((p) => (
                <SettingsRow key={p.id} to={`/settings/${p.id}`} title={p.title} />
              ))}
            </SettingsGroup>
            <Suspense fallback={null}>
              <SearchedSettings query={query.trim()} />
            </Suspense>
          </SettingsSearch>
        ) : (
          <>
            {lead}
            <div className="mb-4 flex min-h-7 items-center gap-2">
              <span className={deep ? 'contents' : 'hidden @max-[720px]/page:contents'}>
                <BackButton small fallback={fallback} />
              </span>
              <h1 className="min-w-0 text-[20px] leading-6 font-semibold">{title}</h1>
            </div>
            {children}
          </>
        )}
      </div>
    </div>
  );
}

const CREDITS = [
  { label: 'GitHub', href: 'https://github.com/Yahel0506/Auden-PC' },
  { label: translateUi('phone.settings_developer'), href: 'https://github.com/Yahel0506' },
];

/** Under the list (SettingsCredits): what this is, its version and where it comes from. */
function Credits() {
  return (
    <footer className="flex-none rounded-(--sidebar-radius) bg-(--set-card) p-3 text-[13px] leading-[17px] shadow-[inset_0_0_0_0.5px_var(--set-line)]">
      <button type="button" onClick={openWhatsNew} title={translateUi('whats_new.title')} className="flex w-full items-center gap-3 rounded-[14px] px-1 text-start">
        <span className="grid size-9 flex-none place-items-center rounded-[11px] bg-(--segmentTrack)">
          <LogoMark size={20} />
        </span>
        <span className="min-w-0">
          <span className="block font-semibold">Auden</span>
          <span className="block text-[12px] text-(--set-muted)">v{__APP_VERSION__}</span>
        </span>
      </button>
      <p className="mt-3 grid grid-cols-2 gap-2 [@media(max-height:790px)]:mt-1.5">
        {CREDITS.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="grid h-[30px] place-items-center rounded-pill bg-(--segmentTrack) text-[12px] font-medium text-(--set-ink) no-underline hover:brightness-110"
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
  );
}
