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
import { PrefetchLink } from '@/components/PrefetchLink';
import { desktop } from '@/desktop';
import { SettingsGroup, SettingsRow, SettingsSearch } from './settingsKit';

const SearchedSettings = lazy(() => import('./SearchedSettings'));

export type PageId = 'playback' | 'audio' | 'dj' | 'appearance' | 'home' | 'downloads' | 'offline' | 'backup' | 'desktop';

/** The phone's one card of pages, in its order (SettingsCategory.mainGroups), each with its glyph. */
export const PAGES: { id: PageId; title: string; Icon: MobileIcon }[] = [
  { id: 'playback', title: translateUi('pc.playback'), Icon: MdPlayArrow },
  { id: 'audio', title: translateUi('settings_group.audio'), Icon: MdGraphicEq },
  { id: 'dj', title: translateUi('settings_page.auden_dj'), Icon: BcDjRing },
  { id: 'appearance', title: translateUi('pc.appearance'), Icon: MdPalette },
  { id: 'home', title: translateUi('set.home'), Icon: MdHome },
  { id: 'downloads', title: translateUi('pc.downloads'), Icon: SfDownloadFill },
  { id: 'offline', title: translateUi('offline.mode'), Icon: SfCloudOff },
  { id: 'backup', title: translateUi('phone.your_data'), Icon: MdInventory2 },
  { id: 'desktop', title: translateUi('settings_group.general'), Icon: MdSettings },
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
    <div className="mx-auto flex w-full max-w-[1120px] items-start gap-6 px-(--body-gutter) pt-7 pb-[60px] text-(--set-ink) @max-[720px]/page:block">
      <nav aria-label={translateUi('pc.settings')} className={`sticky top-7 flex h-[min(600px,calc(100dvh-64px-var(--bar-clearance)))] w-[250px] flex-none flex-col rounded-(--sidebar-radius) bg-(--set-card) p-3 shadow-[inset_0_0_0_0.5px_var(--set-line),0_4px_28px_rgb(0_0_0/0.1)] @min-[1100px]/page:w-[264px] @max-[720px]/page:static @max-[720px]/page:h-auto @max-[720px]/page:w-full ${root || searching ? '' : '@max-[720px]/page:hidden'}`}>
        <form className="relative mb-2.5 flex h-[34px] flex-none items-center rounded-pill bg-(--segmentTrack) ps-3 pe-1.5" role="search" onSubmit={(e) => e.preventDefault()}>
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
        <ul className={`-mx-1 flex min-h-0 flex-1 flex-col gap-px slim-scroll overflow-y-auto px-1 @max-[720px]/page:flex-none ${searching ? '@max-[720px]/page:hidden' : ''}`}>
          {PAGES.map(({ id, title: name, Icon }) => (
            <li key={id}>
              <PrefetchLink
                to={`/settings/${id}`}
                aria-current={!searching && lit === id ? 'page' : undefined}
                onClick={() => setQuery('')}
                className={`group/page flex h-[35px] flex-none items-center gap-3 rounded-[14px] px-3 text-[14px] leading-[18px] text-(--set-ink) no-underline hover:bg-(--set-hover) aria-[current]:bg-(--segmentTrack) aria-[current]:font-medium ${root ? '@max-[720px]/page:bg-transparent! @max-[720px]/page:font-normal!' : ''}`}
              >
                <Icon size={20} aria-hidden="true" className={`flex-none group-aria-[current]/page:text-key ${root ? '@max-[720px]/page:text-(--set-ink)!' : ''}`} />
                <span className="min-w-0 flex-1 truncate">{name}</span>
              </PrefetchLink>
            </li>
          ))}
        </ul>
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

/** The foot of the list (SettingsCredits): the name, the version, where it comes from and what it leans on. */
function Credits() {
  return (
    <footer className="mx-1 mt-2 flex-none border-t border-(--set-line) px-2 pt-2.5 pb-1 text-[11px] leading-[15px] text-(--set-muted)">
      <p className="flex items-baseline gap-3">
        <span className="flex-1 whitespace-nowrap">Auden v{__APP_VERSION__}</span>
        {CREDITS.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-(--set-ink) no-underline hover:underline"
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
      <p className="mt-1 opacity-80">{translateUi('phone.settings_credit_services')}</p>
    </footer>
  );
}
