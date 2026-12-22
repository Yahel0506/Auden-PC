import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useState } from 'react';
import { Download, FolderOpen, HardDrive, Layers, Quote, Sparkles } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SegmentedPills } from '@/components/SegmentedPills';
import { desktop } from '@/desktop';
import { useDownloads } from '@/playback/downloadedStore';
import { PageHeader } from '@/components/PageHeader';
import { Select } from '@/components/Select';
import { clampConcurrency, removeDownloadsByIds, setDownloadSettings, useDownloadSettings, type DownloadQuality } from '@/playback/download';
import { LinkRow } from './SettingsPage';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

const QUALITIES: { value: DownloadQuality; label: string }[] = [
  { value: 'auto', label: translateUi('pc.auto') },
  { value: 'lossless', label: translateUi('pc.lossless_addons') },
  { value: 'high', label: translateUi('pc.high_youtube') },
  { value: 'standard', label: translateUi('pc.standard_128_kbps') },
];

const QUALITY_DETAILS: Record<DownloadQuality, string> = {
  auto: translateUi('ui.uses_a_download_capable_addon_when_avail'),
  lossless: translateUi('set.dl_lossless'),
  high: translateUi('set.dl_high'),
  standard: translateUi('set.dl_standard'),
};

/** Downloads: quality tier plus lyrics and animated artwork sidecar preferences. */
export default function DownloadsSettingsPage() {
  const quality = useDownloadSettings((s) => s.quality);
  const downloadLyrics = useDownloadSettings((s) => s.downloadLyrics);
  const downloadAnimatedArt = useDownloadSettings((s) => s.downloadAnimatedArt);
  const concurrency = useDownloadSettings((s) => s.concurrency);
  const meta = useDownloads((s) => s.meta);
  const downloaded = useDownloads((s) => s.downloaded);
  const [confirming, setConfirming] = useState(false);
  const ids = Object.keys(downloaded);
  const bytes = ids.reduce((sum, id) => sum + (meta[id]?.sizeBytes ?? 0), 0);
  const size = bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('pc.downloads')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <label className={settingsUi.controlRow}>
            <span className={settingsUi.rowIcon} aria-hidden="true">
              <Download size={18} />
            </span>
            <span className={settingsUi.rowText}>
              <span>{translateUi('pc.download_quality')}</span>
              <span className={settingsUi.rowDetail}>{QUALITY_DETAILS[quality]}</span>
            </span>
            <Select
              label={translateUi('pc.download_quality')}
              value={quality}
              options={QUALITIES}
              onChange={(value) => setDownloadSettings({ quality: value as DownloadQuality })}
            />
          </label>
          <div className={`${settingsUi.controlRow} cursor-default`}>
            <span className={settingsUi.rowIcon} aria-hidden="true">
              <Layers size={18} />
            </span>
            <span className={settingsUi.rowText}>
              <span>{translateUi('set.dl_concurrency')}</span>
              <span className={settingsUi.rowDetail}>{translateUi('set.dl_concurrency_detail')}</span>
            </span>
            <SegmentedPills
              label={translateUi('set.dl_concurrency')}
              value={String(concurrency)}
              options={['1', '2', '3', '4'].map((n) => ({ value: n, label: n }))}
              onChange={(n) => setDownloadSettings({ concurrency: clampConcurrency(Number(n)) })}
            />
          </div>
          <Toggle
            label={translateUi('pc.download_lyrics_with_songs')}
            detail={translateUi('pc.save_synced_lyrics_alongside_downloaded_songs')}
            icon={<Quote size={18} />}
            checked={downloadLyrics}
            onChange={(on) => setDownloadSettings({ downloadLyrics: on })}
          />
          <Toggle
            label={translateUi('pc.download_animated_song_art')}
            detail={translateUi('pc.save_apple_music_or_spotify_motion')}
            icon={<Sparkles size={18} />}
            checked={downloadAnimatedArt}
            onChange={(on) => setDownloadSettings({ downloadAnimatedArt: on })}
          />
        </section>

        <h2 className={settingsUi.sectionHeader}>{translateUi('set.storage')}</h2>
        <section className={settingsUi.group}>
          <div className={`${settingsUi.row} gap-4`}>
            <span className={settingsUi.rowIcon} aria-hidden="true">
              <HardDrive size={18} />
            </span>
            <span className={settingsUi.rowLabel}>{translateUi('set.storage_downloads')}</span>
            <span className={settingsUi.value}>
              {ids.length ? translateUi('set.storage_used', { size, count: ids.length }) : translateUi('set.storage_empty')}
            </span>
          </div>
          <LinkRow to="/downloads" title={translateUi('set.manage_downloads')} />
          {desktop?.downloads && (
            <button type="button" className={`${settingsUi.controlRow} w-full text-start`} onClick={() => void desktop?.downloads?.reveal(null)}>
              <span className={settingsUi.rowIcon} aria-hidden="true">
                <FolderOpen size={18} />
              </span>
              <span className={settingsUi.rowLabel}>{translateUi('set.open_folder')}</span>
            </button>
          )}
          <button
            type="button"
            disabled={!ids.length}
            className={`${settingsUi.controlRow} w-full text-start text-destructive disabled:opacity-45`}
            onClick={() => setConfirming(true)}
          >
            {translateUi('set.remove_downloads')}
          </button>
        </section>
        {confirming && (
          <ConfirmDialog
            title={translateUi('set.remove_downloads_title')}
            confirmLabel={translateUi('set.remove_all')}
            onConfirm={() => {
              setConfirming(false);
              void removeDownloadsByIds(ids);
            }}
            onCancel={() => setConfirming(false)}
          >
            {translateUi('set.remove_downloads_body', { count: ids.length })}
          </ConfirmDialog>
        )}
      </div>
    </div>
  );
}
