import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { desktop } from '@/desktop';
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
  type DownloadsStorage,
  type SetFolderResult,
} from '@/playback/download';
import { useSpotifySignedIn } from '@/extension/useSpotifyAuth';
import { clipCounts, songsWithout, stopWantingClips, useClipDownloads, wantClips, type ClipKind } from '@/playback/clipDownloads';
import { useDownloads } from '@/playback/downloadedStore';
import { toast } from '@/state/toast';
import { SettingsPageFrame } from './SettingsFrame';
import { ActionRow, ChoiceRow, RowPills, SettingsActions, SettingsGroup, SettingsRow, Toggle } from './settingsKit';
import { settingsUi } from './settingsStyles';
import { StorageOverview } from './StorageOverview';

const PRESET_LABELS: Record<string, string> = {
  [FOLDER_PRESETS[0]]: translateUi('set.layout_preset_artist_album'),
  [FOLDER_PRESETS[1]]: translateUi('set.layout_preset_album'),
  [FOLDER_PRESETS[2]]: translateUi('set.layout_preset_flat'),
};
const CUSTOM = 'custom';

/** Settings › Downloads, card for card as on the phone: what is stored and how to free it, then how songs are filed and what comes with them. */
export default function DownloadsSettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('pc.downloads')}>
      <DownloadsStorageCards />
      <DownloadsRows />
    </SettingsPageFrame>
  );
}

function DownloadsStorageCards() {
  const downloaded = useDownloads((s) => s.downloaded);
  const navigate = useNavigate();
  const [asking, setAsking] = useState<'downloads' | 'caches' | null>(null);
  const [storage, setStorage] = useState<DownloadsStorage | null>(null);
  const bridge = folderBridge();
  const ids = Object.keys(downloaded);

  const measure = useCallback(() => void bridge?.storage?.().then((value) => setStorage(value ?? null), () => {}), [bridge]);
  useEffect(measure, [measure, ids.length]);

  return (
    <>
      {bridge?.storage && <StorageOverview usage={storage} />}
      <SettingsActions>
        <ActionRow label={translateUi('phone.storage_remove_downloads')} red disabled={!ids.length} onClick={() => setAsking('downloads')} />
        {bridge?.clearCaches && <ActionRow label={translateUi('phone.storage_clear_caches')} red onClick={() => setAsking('caches')} />}
        <ActionRow label={translateUi('set.manage_downloads')} disabled={!ids.length} onClick={() => void navigate('/downloads')} />
        {desktop?.downloads && <ActionRow label={translateUi('set.open_folder')} onClick={() => void desktop?.downloads?.reveal(null)} />}
      </SettingsActions>
      {asking === 'caches' && (
        <ConfirmDialog
          title={translateUi('set.clear_caches_title')}
          destructive
          confirmLabel={translateUi('set.clear_caches_confirm')}
          onConfirm={() => {
            setAsking(null);
            void bridge?.clearCaches?.().then(() => {
              toast(translateUi('set.caches_cleared'));
              measure();
            });
          }}
          onCancel={() => setAsking(null)}
        >
          {translateUi('set.clear_caches_body')}
        </ConfirmDialog>
      )}
      {asking === 'downloads' && (
        <ConfirmDialog
          title={translateUi('set.remove_downloads_title')}
          destructive
          confirmLabel={translateUi('set.remove_all')}
          onConfirm={() => {
            setAsking(null);
            void removeDownloadsByIds(ids);
          }}
          onCancel={() => setAsking(null)}
        >
          {translateUi('set.remove_downloads_body', { count: ids.length })}
        </ConfirmDialog>
      )}
    </>
  );
}

/** One kind of moving picture kept with the songs. Turned on with songs already here, it asks whether to get theirs too. */
function ClipRow({ kind }: { kind: ClipKind }) {
  const isCanvas = kind === 'canvas';
  const on = useDownloadSettings((s) => (isCanvas ? s.downloadCanvas : s.downloadAnimatedArt));
  const meta = useDownloads((s) => s.meta);
  const record = useClipDownloads();
  const spotify = useSpotifySignedIn();
  const [asking, setAsking] = useState<string[] | null>(null);
  const { left, kept } = clipCounts(kind, meta, record);

  const turn = (next: boolean) => {
    setDownloadSettings(isCanvas ? { downloadCanvas: next } : { downloadAnimatedArt: next });
    if (!next) return stopWantingClips(kind);
    const without = songsWithout(kind);
    if (without.length) setAsking(without);
  };

  let detail = translateUi(isCanvas ? 'dl.canvas_detail' : 'dl.covers_detail');
  if (on && isCanvas && !spotify) detail = translateUi('dl.canvas_needs_spotify');
  else if (on && left > 0) detail = translateUi('dl.clips_left', { left, kept });
  else if (kept > 0) detail = translateUi('dl.clips_kept', { kept });

  return (
    <>
      <Toggle label={translateUi(isCanvas ? 'dl.canvas' : 'dl.covers')} detail={detail} checked={on} onChange={turn} />
      {asking && (
        <ConfirmDialog
          title={translateUi('dl.clips_existing_title')}
          confirmLabel={translateUi('dl.clips_existing_all')}
          cancelLabel={translateUi('dl.clips_existing_new')}
          onConfirm={() => {
            wantClips(kind, asking);
            setAsking(null);
          }}
          onCancel={() => setAsking(null)}
        >
          {translateUi(isCanvas ? 'dl.canvas_existing' : 'dl.covers_existing', { v1: asking.length })}
        </ConfirmDialog>
      )}
    </>
  );
}

export function DownloadsRows() {
  const { downloadLyrics, concurrency, syncDownloadedLists, folderTemplate } = useDownloadSettings();
  const [folders, setFolders] = useState<DownloadFolderStatus | null>(null);
  const isPreset = (FOLDER_PRESETS as readonly string[]).includes(folderTemplate);
  const [customOpen, setCustomOpen] = useState(!isPreset);
  const [custom, setCustom] = useState(isPreset ? DEFAULT_FOLDER_TEMPLATE : folderTemplate);
  const customValid = validFolderTemplate(custom);
  const bridge = folderBridge();

  useEffect(() => void bridge?.folderStatus?.().then((status) => setFolders(status ?? null), () => {}), [bridge]);

  const afterFolderChange = (result: SetFolderResult | null) => {
    if (!result) return;
    if (result.ok) {
      setFolders(result.status);
      toast(translateUi('set.folder_changed'));
    } else if (result.reason !== 'canceled') {
      toast(translateUi(`set.folder_err_${result.reason}`));
    }
  };
  const path = (at: string, available: boolean) => <span className="break-all">{available ? at : `${at} · ${translateUi('set.folder_unavailable')}`}</span>;

  return (
    <>
      <SettingsGroup header={translateUi('phone.settings_block_dl_files')} footer={bridge?.folderStatus && translateUi('set.folder_applies')}>
        <SettingsRow
          title={translateUi('set.dl_concurrency')}
          detail={translateUi('set.dl_concurrency_detail')}
          trailing={
            <RowPills
              label={translateUi('set.dl_concurrency')}
              value={String(concurrency)}
              options={['1', '2', '3', '4'].map((n) => ({ value: n, label: n }))}
              onChange={(n) => setDownloadSettings({ concurrency: clampConcurrency(Number(n)) })}
            />
          }
        />
        {bridge?.folderStatus && (
          <ChoiceRow
            title={translateUi('set.layout_title')}
            detail={translateUi('set.layout_example', { example: previewFolderTemplate(customOpen ? custom : folderTemplate) })}
            options={[
              ...FOLDER_PRESETS.map((value) => ({ value: value as string, label: PRESET_LABELS[value]!, detail: previewFolderTemplate(value) })),
              { value: CUSTOM, label: translateUi('set.layout_custom') },
            ]}
            value={customOpen ? CUSTOM : isPreset ? folderTemplate : CUSTOM}
            onChange={(value) => {
              setCustomOpen(value === CUSTOM);
              if (value !== CUSTOM) setDownloadSettings({ folderTemplate: value });
            }}
            under={
              customOpen && (
                <div className="flex items-start gap-2 px-4 pb-2.5">
                  <span className={settingsUi.rowText}>
                    <input
                      aria-label={translateUi('set.layout_custom')}
                      aria-invalid={!customValid}
                      className={settingsUi.inputWide}
                      value={custom}
                      spellCheck={false}
                      onChange={(e) => setCustom(e.target.value)}
                    />
                    <span className={`mt-1 ${settingsUi.rowDetail}`}>{translateUi(customValid ? 'set.layout_custom_hint' : 'set.layout_invalid')}</span>
                  </span>
                  <button type="button" disabled={!customValid} className={settingsUi.primaryButton} onClick={() => setDownloadSettings({ folderTemplate: custom })}>
                    {translateUi('pc.save')}
                  </button>
                </div>
              )
            }
          />
        )}
        {bridge?.folderStatus && (
          <SettingsRow
            title={translateUi('set.folder_destination')}
            detail={folders && path(folders.currentPath, folders.currentAvailable)}
            chevron
            onClick={() => void bridge.pickFolder?.().then(afterFolderChange)}
          />
        )}
        {folders && folders.currentPath !== folders.defaultPath && (
          <SettingsRow title={translateUi('set.folder_reset')} detail={path(folders.defaultPath, true)} onClick={() => void bridge?.resetFolder?.().then(afterFolderChange)} />
        )}
        {folders?.folders
          .filter((f) => !f.current)
          .map((f) => (
            <SettingsRow key={f.path} title={translateUi(f.isDefault ? 'set.folder_default' : 'set.folder_earlier')} detail={path(f.path, f.available)} />
          ))}
      </SettingsGroup>

      <SettingsGroup header={translateUi('phone.settings_block_dl_lyrics')}>
        <Toggle
          label={translateUi('pc.download_lyrics_with_songs')}
          detail={translateUi('pc.save_synced_lyrics_alongside_downloaded_songs')}
          checked={downloadLyrics}
          onChange={(on) => setDownloadSettings({ downloadLyrics: on })}
        />
        {desktop && <ClipRow kind="canvas" />}
        {desktop && <ClipRow kind="cover" />}
      </SettingsGroup>

      <SettingsGroup header={translateUi('phone.settings_block_dl_playlists')}>
        <Toggle
          label={translateUi('set.sync_downloaded_lists')}
          detail={translateUi('set.sync_downloaded_lists_detail')}
          checked={syncDownloadedLists}
          onChange={(on) => setDownloadSettings({ syncDownloadedLists: on })}
        />
      </SettingsGroup>
    </>
  );
}
