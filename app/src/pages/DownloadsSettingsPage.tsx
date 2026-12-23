import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { BcLyricsQuote, MdAutoAwesome, MdDownload, MdRefresh, MdUndo, SfAppearance, SfChevronRight, SfFolder, SfMusicNote, SfStorage, SfTrash } from '@/components/icons/mobile';
import { toast } from '@/state/toast';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SegmentedPills } from '@/components/SegmentedPills';
import { desktop } from '@/desktop';
import { useDownloads } from '@/playback/downloadedStore';
import { PageHeader } from '@/components/PageHeader';
import { Select } from '@/components/Select';
import {
  clampConcurrency,
  DEFAULT_FOLDER_TEMPLATE,
  FOLDER_PRESETS,
  folderBridge,
  previewFolderTemplate,
  removeDownloadsByIds,
  setDownloadSettings,
  useDownloadSettings,
  validFolderTemplate,
  type DownloadFolderStatus,
  type DownloadQuality,
  type DownloadsStorage,
  type SetFolderResult,
} from '@/playback/download';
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

const PRESET_LABELS: Record<string, string> = {
  [FOLDER_PRESETS[0]]: translateUi('set.layout_preset_artist_album'),
  [FOLDER_PRESETS[1]]: translateUi('set.layout_preset_album'),
  [FOLDER_PRESETS[2]]: translateUi('set.layout_preset_flat'),
};
const CUSTOM = 'custom';

function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${bytes} B`;
}

/** A settings row with the group's glyph slot, its text and what follows: the one row every group here uses. */
function ActionRow({
  icon,
  title,
  detail,
  onClick,
  disabled,
  destructive,
  trailing,
}: {
  icon: React.ReactNode;
  title: string;
  detail?: string | null;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
  trailing?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={`${settingsUi.controlRow} w-full text-start disabled:opacity-45 ${destructive ? 'text-destructive' : ''}`}
      onClick={onClick}
    >
      <span className={settingsUi.rowIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={settingsUi.rowText}>
        <span>{title}</span>
        {detail && <span className={`${settingsUi.rowDetail} break-all`}>{detail}</span>}
      </span>
      {trailing}
    </button>
  );
}

/** A row that only reports a figure. */
function InfoRow({ icon, title, value }: { icon: React.ReactNode; title: string; value: string }) {
  return (
    <div className={`${settingsUi.controlRow} cursor-default`}>
      <span className={settingsUi.rowIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={settingsUi.rowText}>
        <span>{title}</span>
      </span>
      <span className={settingsUi.value}>{value}</span>
    </div>
  );
}

/** Downloads: quality tier, where and how songs are filed, sidecar preferences, and storage. */
export default function DownloadsSettingsPage() {
  const quality = useDownloadSettings((s) => s.quality);
  const downloadLyrics = useDownloadSettings((s) => s.downloadLyrics);
  const downloadAnimatedArt = useDownloadSettings((s) => s.downloadAnimatedArt);
  const concurrency = useDownloadSettings((s) => s.concurrency);
  const syncDownloadedLists = useDownloadSettings((s) => s.syncDownloadedLists);
  const meta = useDownloads((s) => s.meta);
  const downloaded = useDownloads((s) => s.downloaded);
  const folderTemplate = useDownloadSettings((s) => s.folderTemplate);
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [confirmingCaches, setConfirmingCaches] = useState(false);
  const [folders, setFolders] = useState<DownloadFolderStatus | null>(null);
  const [storage, setStorage] = useState<DownloadsStorage | null>(null);
  const isPreset = (FOLDER_PRESETS as readonly string[]).includes(folderTemplate);
  const [customOpen, setCustomOpen] = useState(!isPreset);
  const [custom, setCustom] = useState(isPreset ? DEFAULT_FOLDER_TEMPLATE : folderTemplate);
  const customValid = validFolderTemplate(custom);
  const bridge = folderBridge();

  const refresh = useCallback(() => {
    void bridge?.folderStatus?.().then((status) => setFolders(status ?? null), () => {});
    void bridge?.storage?.().then((value) => setStorage(value ?? null), () => {});
  }, [bridge]);
  useEffect(refresh, [refresh]);

  const afterFolderChange = (result: SetFolderResult | null) => {
    if (!result) return;
    if (result.ok) {
      setFolders(result.status);
      toast(translateUi('set.folder_changed'));
    } else if (result.reason !== 'canceled') {
      toast(translateUi(`set.folder_err_${result.reason}`));
    }
  };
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
              <MdDownload size={18} />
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
              <SfAppearance size={18} />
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
            icon={<BcLyricsQuote size={18} />}
            checked={downloadLyrics}
            onChange={(on) => setDownloadSettings({ downloadLyrics: on })}
          />
          <Toggle
            label={translateUi('pc.download_animated_song_art')}
            detail={translateUi('pc.save_apple_music_or_spotify_motion')}
            icon={<MdAutoAwesome size={18} />}
            checked={downloadAnimatedArt}
            onChange={(on) => setDownloadSettings({ downloadAnimatedArt: on })}
          />
          <Toggle
            label={translateUi('set.sync_downloaded_lists')}
            detail={translateUi('set.sync_downloaded_lists_detail')}
            icon={<MdRefresh size={18} />}
            checked={syncDownloadedLists}
            onChange={(on) => setDownloadSettings({ syncDownloadedLists: on })}
          />
        </section>

        {bridge?.folderStatus && (
          <>
            <h2 className={settingsUi.sectionHeader}>{translateUi('set.folder_destination')}</h2>
            <section className={settingsUi.group}>
              <ActionRow
                icon={<SfFolder size={18} />}
                title={translateUi('set.folder_destination')}
                detail={folders ? (folders.currentAvailable ? folders.currentPath : `${folders.currentPath} · ${translateUi('set.folder_unavailable')}`) : null}
                onClick={() => void bridge.pickFolder?.().then(afterFolderChange)}
                trailing={<span className={settingsUi.value}>{translateUi('set.folder_choose')}</span>}
              />
              {folders && folders.currentPath !== folders.defaultPath && (
                <ActionRow
                  icon={<MdUndo size={18} />}
                  title={translateUi('set.folder_reset')}
                  detail={folders.defaultPath}
                  onClick={() => void bridge.resetFolder?.().then(afterFolderChange)}
                />
              )}
              {folders?.folders
                .filter((f) => !f.current)
                .map((f) => (
                  <div key={f.path} className={`${settingsUi.controlRow} cursor-default`}>
                    <span className={settingsUi.rowIcon} aria-hidden="true">
                      <SfFolder size={18} />
                    </span>
                    <span className={settingsUi.rowText}>
                      <span>{f.isDefault ? translateUi('set.folder_default') : translateUi('set.folder_earlier')}</span>
                      <span className={`${settingsUi.rowDetail} break-all`}>
                        {f.available ? f.path : `${f.path} · ${translateUi('set.folder_unavailable')}`}
                      </span>
                    </span>
                  </div>
                ))}
            </section>
            <p className={settingsUi.footer}>{translateUi('set.folder_applies')}</p>

            <h2 className={settingsUi.sectionHeader}>{translateUi('set.layout_title')}</h2>
            <section className={settingsUi.group}>
              <label className={settingsUi.controlRow}>
                <span className={settingsUi.rowIcon} aria-hidden="true">
                  <SfFolder size={18} />
                </span>
                <span className={settingsUi.rowText}>
                  <span>{translateUi('set.layout_title')}</span>
                  <span className={settingsUi.rowDetail}>
                    {translateUi('set.layout_example', { example: previewFolderTemplate(customOpen ? custom : folderTemplate) })}
                  </span>
                </span>
                <Select
                  label={translateUi('set.layout_title')}
                  value={customOpen ? CUSTOM : isPreset ? folderTemplate : CUSTOM}
                  options={[
                    ...FOLDER_PRESETS.map((value) => ({ value: value as string, label: PRESET_LABELS[value]! })),
                    { value: CUSTOM, label: translateUi('set.layout_custom') },
                  ]}
                  onChange={(value) => {
                    if (value === CUSTOM) {
                      setCustomOpen(true);
                      return;
                    }
                    setCustomOpen(false);
                    setDownloadSettings({ folderTemplate: value });
                  }}
                />
              </label>
              {customOpen && (
                <div className={`${settingsUi.controlRow} cursor-default`}>
                  <span className={settingsUi.rowIcon} aria-hidden="true" />
                  <span className={settingsUi.rowText}>
                    <input
                      aria-label={translateUi('set.layout_custom')}
                      aria-invalid={!customValid}
                      className={settingsUi.inputWide}
                      value={custom}
                      spellCheck={false}
                      onChange={(e) => setCustom(e.target.value)}
                    />
                    <span className={settingsUi.rowDetail}>
                      {customValid ? translateUi('set.layout_custom_hint') : translateUi('set.layout_invalid')}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={!customValid}
                    className={settingsUi.inlineButton}
                    onClick={() => setDownloadSettings({ folderTemplate: custom })}
                  >
                    {translateUi('pc.save')}
                  </button>
                </div>
              )}
            </section>
          </>
        )}

        <h2 className={settingsUi.sectionHeader}>{translateUi('set.storage')}</h2>
        <section className={settingsUi.group}>
          <InfoRow
            icon={<SfStorage size={18} />}
            title={translateUi('set.storage_downloads')}
            value={ids.length ? translateUi('set.storage_used', { size, count: ids.length }) : translateUi('set.storage_empty')}
          />
          {storage && (
            <>
              <InfoRow icon={<SfMusicNote size={18} />} title={translateUi('set.storage_songs')} value={formatBytes(storage.songs)} />
              <InfoRow icon={<BcLyricsQuote size={18} />} title={translateUi('set.storage_lyrics')} value={formatBytes(storage.lyrics)} />
              <InfoRow icon={<MdAutoAwesome size={18} />} title={translateUi('set.storage_covers')} value={formatBytes(storage.animatedCovers)} />
              <InfoRow icon={<SfStorage size={18} />} title={translateUi('set.storage_caches')} value={formatBytes(storage.caches)} />
            </>
          )}
          <ActionRow
            icon={<MdDownload size={18} />}
            title={translateUi('set.manage_downloads')}
            onClick={() => void navigate('/downloads')}
            trailing={<SfChevronRight size={16} className={settingsUi.chevron} />}
          />
          {desktop?.downloads && (
            <ActionRow icon={<SfFolder size={18} />} title={translateUi('set.open_folder')} onClick={() => void desktop?.downloads?.reveal(null)} />
          )}
          {bridge?.clearCaches && (
            <ActionRow icon={<SfStorage size={18} />} title={translateUi('set.clear_caches')} onClick={() => setConfirmingCaches(true)} />
          )}
          <ActionRow
            icon={<SfTrash size={18} />}
            title={translateUi('set.remove_downloads')}
            disabled={!ids.length}
            destructive
            onClick={() => setConfirming(true)}
          />
        </section>
        {confirmingCaches && (
          <ConfirmDialog
            title={translateUi('set.clear_caches_title')}
            confirmLabel={translateUi('set.clear_caches_confirm')}
            cancelLabel={translateUi('ui.cancel')}
            onConfirm={() => {
              setConfirmingCaches(false);
              void bridge?.clearCaches?.().then(() => {
                toast(translateUi('set.caches_cleared'));
                refresh();
              });
            }}
            onCancel={() => setConfirmingCaches(false)}
          >
            {translateUi('set.clear_caches_body')}
          </ConfirmDialog>
        )}
        {confirming && (
          <ConfirmDialog
            title={translateUi('set.remove_downloads_title')}
            destructive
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
