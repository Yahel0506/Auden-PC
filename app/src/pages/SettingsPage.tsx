import { lazy, Suspense, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useDjSettings } from '@/auden/dj/settings';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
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
  SfChevronRight,
  SfCloudOff,
  SfDownloadFill,
  SfLightbulb,
  type MobileIcon,
} from '@/components/icons/mobile';
import { useAppleSettings } from '@/data/apple/motionArt';
import { desktop } from '@/desktop';
import { useAudioDsp } from '@/state/audioDsp';
import { usePlayer } from '@/state/player';
import { SettingsGroup, SettingsRow, SettingsSearch } from './settingsKit';
import { settingsUi } from './settingsStyles';

const SearchedSettings = lazy(() => import('./SearchedSettings'));

type PageId = 'playback' | 'audio' | 'dj' | 'appearance' | 'home' | 'downloads' | 'offline' | 'backup' | 'desktop';

/** The phone's one card of pages, in its order (SettingsCategory.mainGroups), each with its glyph. */
const PAGES: { id: PageId; title: string; Icon: MobileIcon }[] = [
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

/** Main settings page: the title, the search, what is suggested, the pages in one card, and the credits. */
export default function SettingsPage() {
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('pc.settings')} />
      <div className={settingsUi.body}>
        <form className="relative mx-1 mb-1 flex h-10 items-center rounded-pill bg-(--set-card) ps-2.5 pe-2" role="search" onSubmit={(e) => e.preventDefault()}>
          <span className="pointer-events-none grid size-8 flex-none place-items-center" aria-hidden="true">
            <MdSearch size={22} />
          </span>
          <input
            className="ms-1 min-w-0 flex-1 border-0 bg-transparent text-[16px] leading-5 tracking-[0.2px] text-(--set-ink) outline-none placeholder:text-(--set-muted) [&::-webkit-search-cancel-button]:hidden"
            type="search"
            value={query}
            placeholder={translateUi('pc.search_settings')}
            aria-label={translateUi('pc.search_settings')}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          {query && (
            <button type="button" className="grid size-8 flex-none place-items-center rounded-full text-(--set-muted)" aria-label={translateUi('pc.clear')} onClick={() => setQuery('')}>
              <MdClose size={20} />
            </button>
          )}
        </form>

        {searching ? (
          <SettingsSearch query={query}>
            {/* The pages whose name answers, then the rows that do, from every page: controls that work right here. */}
            <SettingsGroup>
              {PAGES.map((page) => (
                <SettingsRow key={page.id} to={`/settings/${page.id}`} title={page.title} />
              ))}
            </SettingsGroup>
            <Suspense fallback={null}>
              <SearchedSettings query={query.trim()} />
            </Suspense>
          </SettingsSearch>
        ) : (
          <>
            <Recommended />
            <div className="mt-[26px]">
              <section className={settingsUi.group}>
                {PAGES.map(({ id, title, Icon }) => (
                  <PrefetchLink
                    key={id}
                    to={`/settings/${id}`}
                    className="settings-row relative flex min-h-[52px] items-center gap-3.5 px-4 py-[11px] text-[16px] leading-5 tracking-[0.2px] text-(--set-ink) no-underline hover:bg-(--set-hover)"
                  >
                    <span data-page-icon="" aria-hidden="true" className="grid size-[30px] flex-none place-items-center">
                      <Icon size={24} />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{title}</span>
                    <SfChevronRight size={20} className={settingsUi.chevron} />
                  </PrefetchLink>
                ))}
              </section>
            </div>
            <Credits />
          </>
        )}
      </div>
    </div>
  );
}

/** Up to three things that are off and could suit the listener, never two of one page (RecommendedSettings on the phone). */
function pickTips(): { title: string; page: PageId }[] {
  const player = usePlayer.getState();
  const tips: { title: string; page: PageId; applies: boolean }[] = [
    { title: translateUi('phone.rec_automix'), page: 'playback', applies: !player.automix && player.crossfadeSec === 0 },
    { title: translateUi('phone.rec_loudness'), page: 'audio', applies: !useAudioDsp.getState().loudnessNormalization },
    { title: translateUi('phone.rec_canvas'), page: 'appearance', applies: !useAppleSettings.getState().motion },
    { title: translateUi('phone.rec_dj'), page: 'dj', applies: !useDjSettings.getState().showTab },
    { title: translateUi('phone.rec_backup'), page: 'backup', applies: true },
  ];
  return tips
    .filter((tip) => tip.applies)
    .map((tip) => ({ tip, at: Math.random() }))
    .sort((a, b) => a.at - b.at)
    .slice(0, 3)
    .map(({ tip }) => tip);
}

function Recommended() {
  // Drawn once per visit, so a tip doesn't change under the pointer.
  const [tips] = useState(pickTips);
  if (tips.length === 0) return null;
  return (
    <section aria-labelledby="settings-recommended" className="mt-[18px] squircle-[24px] border-2 border-[color-mix(in_srgb,var(--set-ink)_32%,transparent)] bg-(--set-card) pb-1.5">
      <h2 id="settings-recommended" className="flex items-center gap-2 px-[18px] pt-4 pb-1.5 text-[14px] leading-[18px] font-medium">
        <SfLightbulb size={18} />
        {translateUi('phone.settings_recommended')}
      </h2>
      {tips.map((tip) => {
        const page = PAGES.find((p) => p.id === tip.page)!;
        return (
          <PrefetchLink key={tip.page} to={`/settings/${tip.page}`} className="mx-1.5 flex items-center gap-3.5 squircle-[18px] px-3 py-2.5 text-(--set-ink) no-underline hover:bg-(--set-hover)">
            <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-full bg-(--set-ink) text-(--set-page)">
              <page.Icon size={22} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[16px] leading-5 font-medium">{tip.title}</span>
              <span className={settingsUi.rowDetail}>{translateUi('phone.settings_crumb', { a: page.title })}</span>
            </span>
            <SfChevronRight size={20} className={settingsUi.chevron} />
          </PrefetchLink>
        );
      })}
    </section>
  );
}

const CREDITS = [
  { label: 'GitHub', href: 'https://github.com/Yahel0506/Auden-PC' },
  { label: translateUi('phone.settings_developer'), href: 'https://github.com/Yahel0506' },
];

/** The foot of the page (SettingsCredits): the name, the version, where it comes from and what it leans on. */
function Credits() {
  return (
    <footer className="flex flex-col items-center px-6 pt-9 pb-4 text-center">
      <p className="text-[20px] leading-6 font-semibold">Auden</p>
      <p className="mt-1.5 text-[12px] leading-4 font-medium text-(--set-muted)">v{__APP_VERSION__}</p>
      <div className="mt-[18px] flex gap-2.5">
        {CREDITS.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-pill bg-(--set-card) px-[18px] py-[9px] text-[14px] leading-[18px] font-medium text-(--set-ink) no-underline"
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
      </div>
      <p className="mt-[18px] text-[11px] leading-[14px] font-medium tracking-[0.3px] text-(--set-muted) opacity-80">{translateUi('phone.settings_credit_services')}</p>
    </footer>
  );
}
