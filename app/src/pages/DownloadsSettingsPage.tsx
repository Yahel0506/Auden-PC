import { t as translateUi } from '@/auden/backup/ui/i18n';
import { CloudOff, Download, Quote, Sparkles } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Select } from '@/components/Select';
import { setDownloadSettings, useDownloadSettings, type DownloadQuality } from '@/playback/download';
import { Toggle } from './IntegrationSettings';
import { useNet } from '@/auden/offline/state';
import { settingsUi } from './settingsStyles';

const QUALITIES: { value: DownloadQuality; label: string }[] = [
  { value: 'auto', label: translateUi('pc.auto') },
  { value: 'lossless', label: translateUi('pc.lossless_addons') },
  { value: 'high', label: translateUi('pc.high_youtube') },
  { value: 'standard', label: translateUi('pc.standard_128_kbps') },
];

const QUALITY_DETAILS: Record<DownloadQuality, string> = {
  auto: 'Uses a download-capable addon when available, or falls back to YouTube M4A.',
  lossless: 'Requests lossless FLAC/ALAC from addons first, falling back to YouTube M4A.',
  high: 'Saves YouTube’s highest-bitrate M4A audio without asking addons.',
  standard: 'Saves smaller ~128 kbps YouTube M4A files without asking addons.',
};

/** Downloads: quality tier plus lyrics and animated artwork sidecar preferences. */
export default function DownloadsSettingsPage() {
  const streamWhenManual = useNet((s) => s.streamWhenManual);
  const quality = useDownloadSettings((s) => s.quality);
  const downloadLyrics = useDownloadSettings((s) => s.downloadLyrics);
  const downloadAnimatedArt = useDownloadSettings((s) => s.downloadAnimatedArt);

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
          <Toggle
            label={translateUi('offline.stream_label')}
            detail={translateUi('offline.stream_detail')}
            icon={<CloudOff size={18} />}
            checked={streamWhenManual}
            onChange={(on) => useNet.getState().setStreamWhenManual(on)}
          />
        </section>
      </div>
    </div>
  );
}
