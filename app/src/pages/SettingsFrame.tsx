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
    <div className="mx-auto flex w-full max-w-[1040px] items-start gap-9 px-(--body-gutter) pt-7 pb-[60px] text-(--set-ink) @max-[720px]/page:block">
      <nav aria-label={translateUi('pc.settings')} className={`sticky top-7 w-[196px] flex-none @max-[720px]/page:static @max-[720px]/page:w-full ${root || searching ? '' : '@max-[720px]/page:hidden'}`}>
        <form className="relative mb-3 flex h-7 items-center rounded-pill bg-(--set-card) ps-2.5 pe-1" role="search" onSubmit={(e) => e.preventDefault()}>
          <MdSearch size={15} aria-hidden="true" className="flex-none text-(--set-muted)" />
          <input
            className="ms-1.5 min-w-0 flex-1 border-0 bg-transparent text-[13px] leading-5 text-(--set-ink) outline-none placeholder:text-(--set-muted) [&::-webkit-search-cancel-button]:hidden"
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
        <ul className={`flex flex-col gap-px ${searching ? '@max-[720px]/page:hidden' : ''}`}>
          {PAGES.map(({ id, title: name, Icon }) => (
            <li key={id}>
              <PrefetchLink
                to={`/settings/${id}`}
                aria-current={!searching && lit === id ? 'page' : undefined}
                onClick={() => setQuery('')}
                className={`flex h-[30px] items-center gap-2.5 rounded-pill px-2.5 text-[13px] leading-[18px] text-(--set-ink) no-underline hover:bg-(--set-hover) aria-[current]:bg-(--segmentTrack) aria-[current]:font-medium ${root ? '@max-[720px]/page:bg-transparent!' : ''}`}
              >
                <Icon size={17} aria-hidden="true" className="flex-none" />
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
    <footer className="mt-5 px-2 text-[11px] leading-[15px] text-(--set-muted)">
      <p>Auden v{__APP_VERSION__}</p>
      <p className="mt-1 flex gap-3">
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
      <p className="mt-2 opacity-80">{translateUi('phone.settings_credit_services')}</p>
    </footer>
  );
}
