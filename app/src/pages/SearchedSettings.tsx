import { useLayoutEffect, useRef, useState } from 'react';
import { BackupSection } from '@/auden/backup/ui/BackupSection';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { AccountRows } from './AccountSettingsPage';
import { AppearanceRows } from './AppearanceSettingsPage';
import { AudioQualityRows } from './AudioQualitySettingsPage';
import { GeneralRows } from './DesktopSettingsPage';
import { DjRows } from './DjSettingsPage';
import { DownloadsRows } from './DownloadsSettingsPage';
import { HomeRows } from './HomeSettingsPage';
import { OfflineRows } from './OfflineSettingsPage';
import { PlaybackRows } from './PlaybackSettingsPage';
import { SettingsGroup, SettingsRow } from './settingsKit';

/** Every page's rows at once: each draws itself only if it answers (settingsKit), so what is left is the result. */
export default function SearchedSettings({ query }: { query: string }) {
  const rows = useRef<HTMLDivElement>(null);
  const [empty, setEmpty] = useState(false);
  // Counted where the rows are drawn, the names of the pages (just above) included.
  useLayoutEffect(() => setEmpty(!rows.current?.parentElement?.querySelector('.settings-row')), [query]);
  return (
    <>
      <div ref={rows} className="mt-[26px]">
        <PlaybackRows />
        <AudioQualityRows />
        <DjRows />
        <AppearanceRows />
        <HomeRows />
        <DownloadsRows />
        <OfflineRows />
        <BackupSection />
        <GeneralRows />
        <AccountRows />
        <SettingsGroup>
          <SettingsRow to="/settings/listen-together" title={translateUi('pc.listen_together')} />
        </SettingsGroup>
      </div>
      {empty && <p className="py-10 text-center text-[16px] text-(--set-muted)">{translateUi('phone.settings_search_empty', { a: query })}</p>}
    </>
  );
}
