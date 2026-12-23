import { t as translateUi, date as formatDate, number as formatNumber } from './i18n';
import { useRef, useState } from 'react';
import { Dialog, DialogButton } from '@/components/Dialog';
import { SettingsGroup, SettingsRow } from '@/pages/settingsKit';
import { settingsUi } from '@/pages/settingsStyles';
import { exportBackup, type ExportReport } from '../export';
import { BackupError, MAX_BACKUP_BYTES, parseBackup, type BackupFile } from '../format';
import { importBackup, isRestoring, previewImport, type ImportPreview, type ImportSummary } from '../import';
import { readHeldSettings } from '../passthrough';

const note = 'px-4 pb-3 text-[14px] leading-[18px] tracking-[0.3px] text-(--set-muted)';

const count = (n: number, key: 'songs' | 'playlists' | 'months' | 'lyrics' | 'entries' | 'folders' | 'settings' | 'items') =>
  translateUi(`backup_section.count_${key}`, { count: n });
const when = (iso: string) => (iso ? formatDate(new Date(iso)) : translateUi('backup_section.unknown_date'));
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
function backupErrorText(error: BackupError): string {
  if (error.message.includes('newer version')) return translateUi('backup_section.newer_version');
  if (error.message.includes('another app')) return translateUi('backup_section.from_another_app');
  if (error.message.includes('saved playlists are being updated')) return translateUi('backup_section.playlists_updating');
  if (error.message.includes('already running')) return translateUi('backup_section.restore_already_running');
  return translateUi('backup_section.invalid_file');
}

/** The listener's own copy of what they have here, and the way back from one (Backup.kt on the phone). */
export function BackupSection() {
  const held = readHeldSettings();
  const [ack, setAck] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<ExportReport | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const [reading, setReading] = useState(false);
  const [pending, setPending] = useState<{ file: BackupFile; preview: ImportPreview; name: string } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restored, setRestored] = useState<ImportSummary | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const save = async () => {
    setExporting(true);
    setProblem(null);
    try {
      const { text, name, report } = await exportBackup();
      downloadText(name, text);
      setExported(report);
    } catch (error) {
      console.error('Auden backup export failed', error);
      setProblem(translateUi('backup_section.export_failed'));
    } finally {
      setExporting(false);
    }
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setRestored(null);
    setPending(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setProblem(translateUi('backup_section.file_too_large', { size: mb(file.size), limit: mb(MAX_BACKUP_BYTES) }));
      return;
    }
    setReading(true);
    try {
      const parsed = parseBackup(await file.text());
      setPending({ file: parsed, preview: await previewImport(parsed), name: file.name });
    } catch (error) {
      if (error instanceof BackupError) {
        console.warn('Auden backup was rejected', error.message);
        setProblem(backupErrorText(error));
      }
      else { console.error('Auden backup read failed', error); setProblem(translateUi('backup_section.read_failed')); }
    } finally {
      setReading(false);
      if (picker.current) picker.current.value = '';
    }
  };

  const restore = async () => {
    if (!pending) return;
    setRestoring(true);
    setProblem(null);
    try {
      setRestored(await importBackup(pending.file));
      setPending(null);
    } catch (error) {
      // Nothing was changed: the restore is one transaction.
      console.error('Auden backup restore failed', error);
      setProblem(translateUi('backup_section.restore_failed_nothing_changed'));
    } finally {
      setRestoring(false);
    }
  };

  const preview = pending?.preview;
  return (
    <>
      <SettingsGroup header={translateUi('phone.settings_block_backup')} footer={translateUi('backup_section.a_restore_replaces_it_never')}>
        <SettingsRow
          title={translateUi(exporting ? 'backup_ui_backupsection_exporting' : 'phone.export_data')}
          detail={translateUi('backup_section.songs_playlists_saved_lyrics_spotify')}
          disabled={exporting || (!held && !ack)}
          onClick={() => void save()}
          under={
            <>
              {held ? (
                <p className={note}>{translateUi('backup_section.held_phone_settings', { date: when(held.capturedAt) })}</p>
              ) : (
                <label className={`${note} flex cursor-pointer items-start gap-2`}>
                  <input type="checkbox" className="mt-0.5 accent-key" checked={ack} onChange={(e) => setAck(e.currentTarget.checked)} />
                  <span>{translateUi('backup_section.this_browser_has_no_settings')}</span>
                </label>
              )}
              {exported && (
                <p className={note} role="status">
                  {translateUi('backup_section.exported_summary', { songs: count(exported.songs, 'songs'), playlists: count(exported.playlists, 'playlists'), months: count(exported.months, 'months') })}
                  {exported.webFilesLeftOut > 0 &&
                    ` ${translateUi('backup_section.web_files_left_out', { songs: count(exported.webFilesLeftOut, 'songs'), entries: count(exported.entriesLeftOut, 'entries') })}`}
                </p>
              )}
            </>
          }
        />
        <SettingsRow
          title={translateUi(reading ? 'backup_ui_backupsection_reading' : 'phone.import_data')}
          detail={translateUi('backup_section.from_this_app_the_android')}
          disabled={reading || restoring}
          onClick={() => picker.current?.click()}
          under={
            <>
              <input ref={picker} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void choose(e.currentTarget.files?.[0])} />
              {restored && (
                <div className={note} role="status">
                  <p className="text-(--set-ink)">{translateUi('backup_section.restored')}</p>
            <p className="mt-1">
              {restored.replacedLibrary
                ? translateUi('backup_section.restored_library_summary', { songs: count(restored.songs, 'songs'), playlists: count(restored.playlists, 'playlists'), lyrics: count(restored.lyrics, 'lyrics'), months: count(restored.months, 'months') })
                : translateUi('backup_section.restored_history_summary', { months: count(restored.months, 'months') })}
              {restored.songsDropped + restored.entriesDropped > 0 && ` ${translateUi('backup_section.restored_items_dropped', { items: count(restored.songsDropped + restored.entriesDropped, 'items') })}`}
            </p>
            <p className="mt-1">{translateUi("backup_section.reload_to_see_everything_as")}</p>
                  <button className={`mt-2 ${settingsUi.secondaryButton}`} onClick={() => window.location.reload()}>
                    {translateUi('backup_section.reload')}
                  </button>
                </div>
              )}
              {problem && !pending && (
                <p className={`${note} text-red!`} role="alert">
                  {problem}
                </p>
              )}
            </>
          }
        />
      </SettingsGroup>
      {pending && preview && (
        <Dialog
          role="alertdialog"
          width={400}
          title={translateUi('phone.import_backup_title')}
          onClose={() => !restoring && setPending(null)}
          actions={
            <>
              <DialogButton disabled={restoring} onClick={() => setPending(null)}>
                {translateUi('backup_section.cancel')}
              </DialogButton>
              {/* A copy of what is here now, before it is replaced: under the same acknowledgement as Export, since that file would reset the phone's settings. */}
              <DialogButton disabled={restoring || exporting || (!held && !ack)} onClick={() => void save()}>
                {translateUi('backup_section.export_a_copy_first')}
              </DialogButton>
              <DialogButton tone="destructive" disabled={restoring || isRestoring()} onClick={() => void restore()}>
                {translateUi(restoring ? 'backup_ui_backupsection_restoring' : 'backup_ui_backupsection_replace_and_restore')}
              </DialogButton>
            </>
          }
          description={
            <>
              <p className="font-semibold">
                {translateUi('backup_section.backup_file_heading', { kind: preview.bitchord ? translateUi('backup_section.previous_app') : 'Auden', name: pending.name, date: when(preview.exportedAt) })}
                {preview.versionName ? ` (${preview.versionName})` : ''}
              </p>
            {preview.replaces === 'library' ? (
              <>
                <p>
                  {translateUi('backup_section.replace_library_summary', {
                    currentSongs: count(preview.current.songs, 'songs'), currentPlaylists: count(preview.current.playlists, 'playlists'), currentLyrics: count(preview.current.lyrics, 'lyrics'), currentMonths: count(preview.current.months, 'months'),
                    newSongs: count(preview.willWrite.songs, 'songs'), newPlaylists: count(preview.willWrite.playlists, 'playlists'), newLyrics: count(preview.willWrite.lyrics, 'lyrics'), newMonths: count(preview.willWrite.months, 'months'),
                  })}
                </p>
                {preview.kept.webFiles > 0 && (
                  <p>
                    {translateUi('backup_section.kept_local_files', { songs: count(preview.kept.webFiles, 'songs'), relinked: preview.kept.relinked ? ` (${formatNumber(preview.kept.relinked)} ${translateUi('backup_section.relinked_from_file')})` : '', folders: count(preview.kept.folders, 'folders') })}
                  </p>
                )}
                <p>{translateUi("backup_section.all_of_your_listening_here")}</p>
              </>
            ) : (
              <p>
                {translateUi('backup_section.replace_history_summary', { kind: preview.bitchord ? translateUi('backup_section.previous_app') : 'Auden', currentMonths: count(preview.current.months, 'months'), newMonths: count(preview.willWrite.months, 'months') })}
              </p>
            )}
            {(preview.entriesDropped > 0 || preview.songsDropped > 0 || preview.androidFiles > 0) && (
              <p>
                {[
                  preview.entriesDropped > 0 && translateUi('backup_section.entries_dropped', { entries: count(preview.entriesDropped, 'entries') }),
                  preview.songsDropped > 0 && translateUi('backup_section.songs_dropped', { songs: count(preview.songsDropped, 'songs') }),
                  preview.androidFiles > 0 && translateUi('backup_section.android_files', { songs: count(preview.androidFiles, 'songs') }),
                ]
                  .filter(Boolean)
                  .join('; ')}
                .
              </p>
            )}
            {preview.settings > 0 && <p>{translateUi('backup_section.phone_settings_kept', { settings: count(preview.settings, 'settings') })}</p>}
              {problem && (
                <p className="text-red" role="alert">
                  {problem}
                </p>
              )}
            </>
          }
        />
      )}
    </>
  );
}
