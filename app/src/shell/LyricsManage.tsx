import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SfDownload, SfTrash } from '@/components/icons/mobile';
import { useEffect, useState } from 'react';
import { date, t as translateUi } from '@/auden/backup/ui/i18n';
import { useJobs } from '@/auden/jobs/jobs';
import { audenKey } from '@/auden/db/queries';
import { deleteSavedVariant, selectSavedVariant } from '@/auden/lyrics/actions';
import { LYRICS_BATCH_JOB_ID, startLyricsBatch } from '@/auden/lyrics/batch';
import { exportSavedLrc, libraryBatchSongs, savedLyricsLibrary, type SavedLyricsItem } from '@/auden/lyrics/manage';
import { removeAllVariants } from '@/auden/lyrics/store';
import { syncKind } from '@/auden/lyrics/variant';
import { useLyricsSettings } from '@/lyrics/settings';

/**
 * The saved lyrics of the whole library, as the phone's lyrics management has them: how much is kept, a
 * batch lookup over the library (its progress in the job banner under the player), each saved variant
 * with Use / Export as LRC / Delete, and "Delete all" behind a confirm. The per-song list stays in the
 * provider dialog of the lyrics panel. It is the Manage page of the lyric settings dialog (no frame of
 * its own, and no offset: the timing is the panel's).
 */

const section = 'mx-1 mt-4 mb-1.5 type-subhead-emphasized uppercase tracking-[0.06em] text-secondary first:mt-0';
const group = 'overflow-hidden squircle-[14px] bg-quinary';
const small =
  'flex-none squircle-[8px] px-2.5 py-1 type-callout-emphasized text-key transition-colors enabled:hover:bg-quaternary disabled:opacity-40';
const iconButton =
  'grid size-8 flex-none place-items-center rounded-full text-secondary transition-colors duration-100 enabled:hover:bg-quaternary enabled:hover:text-primary disabled:opacity-30';
const pill = 'rounded-pill px-3.5 py-1.5 type-callout-emphasized transition-colors disabled:opacity-40';

const KEY = audenKey('lyrics_variant', 'manage');

/** "Word by word · 42 lines · 17/12/2026", or the unreadable note for a saved text that cannot be read. */
function detailOf(item: SavedLyricsItem): string {
  const when = date(new Date(item.fetchedAt));
  if (!item.result) return `${translateUi('lyrics_manage.cant_be_read')} · ${when}`;
  const kind = translateUi(
    ({ word: 'lyrics_manage.kind_word', line: 'lyrics_manage.kind_line', plain: 'lyrics_manage.kind_plain' } as const)[syncKind(item.result)],
  );
  return [kind, translateUi('lyrics_manage.lines', { count: item.result.lines.length }), when].join(' · ');
}

export function LyricsManage() {
  const queryClient = useQueryClient();
  const library = useQuery({ queryKey: KEY, queryFn: savedLyricsLibrary });
  const globalOffset = useLyricsSettings((s) => s.lyricsOffsetMs);
  const running = useJobs((s) => s.jobs.some((j) => j.id === LYRICS_BATCH_JOB_ID && !j.finished));
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const items = library.data?.items ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });

  // The batch saves as it goes; when it ends the list is read once more.
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: KEY });
  }, [running, queryClient]);

  const use = (item: SavedLyricsItem) => {
    if (item.id) void selectSavedVariant(item.videoId, item.id).then(refresh);
  };
  const remove = (item: SavedLyricsItem) => {
    void deleteSavedVariant(item.videoId, item.provider).then(refresh);
  };
  const exportAll = () => {
    for (const item of items) exportSavedLrc(item, globalOffset);
  };
  const getForLibrary = async () => {
    const songs = await libraryBatchSongs();
    startLyricsBatch(songs, translateUi('lyrics_manage.library'));
    void refresh();
  };
  const deleteAll = async () => {
    setDeleting(true);
    try {
      await removeAllVariants();
    } finally {
      setDeleting(false);
      setConfirmingAll(false);
      void refresh();
    }
  };

  return (
    <>
      <h3 className={section}>{translateUi('lyrics_manage.storage')}</h3>
      <ul className={group}>
        <li className="flex items-center justify-between gap-3 px-3 py-2.5">
          <span className="type-body">{translateUi('lyrics_manage.saved_count', { count: items.length })}</span>
          <span className="type-callout text-secondary tabular-nums">
            {(library.data?.bytes ?? 0) < 1024 * 1024
              ? translateUi('lyrics_manage.size_kb', { size: ((library.data?.bytes ?? 0) / 1024).toFixed(1) })
              : `${((library.data?.bytes ?? 0) / (1024 * 1024)).toFixed(1)} MB`}
          </span>
        </li>
      </ul>

      <h3 className={section}>{translateUi('lyrics_manage.library')}</h3>
      <div className={`${group} px-3 py-3`}>
        <p className="type-callout text-secondary">{translateUi('lyrics_manage.get_for_library_hint')}</p>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            className={`${pill} bg-key text-white`}
            disabled={running}
            onClick={() => void getForLibrary()}
          >
            {translateUi('lyrics_manage.get_for_library')}
          </button>
          {running && <span className="type-callout text-secondary">{translateUi('lyrics_manage.batch_running')}</span>}
        </div>
      </div>

      <div className="mx-1 mt-4 mb-1.5 flex items-center justify-between gap-3">
        <h3 className="type-subhead-emphasized uppercase tracking-[0.06em] text-secondary">{translateUi('lyrics_manage.saved_lyrics')}</h3>
        {items.length > 0 && (
          <button type="button" className={small} onClick={exportAll}>
            {translateUi('lyrics_manage.export_all')}
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="mx-1 type-callout text-secondary">{translateUi('lyrics_manage.none_saved')}</p>
      ) : (
        <ul className={group}>
          {items.map((item) => (
            <li
              key={`${item.songKey}\u0000${item.provider}`}
              className="flex items-center gap-2 px-3 py-2.5 [&+&]:border-t-[0.5px] [&+&]:border-t-divider"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate type-body-emphasized">{item.label}</span>
                <span className="block truncate type-callout text-secondary">
                  {!item.inLibrary
                    ? translateUi('lyrics_manage.unknown_song')
                    : item.artist
                      ? `${item.title} · ${item.artist}`
                      : item.title}
                </span>
                <span className="block truncate type-callout text-secondary">{detailOf(item)}</span>
              </span>
              {item.inUse ? (
                <span className="flex-none type-callout text-key">{translateUi('lyrics_manage.in_use')}</span>
              ) : (
                <button type="button" className={small} disabled={!item.id} onClick={() => use(item)}>
                  {translateUi('lyrics_manage.use')}
                </button>
              )}
              <button
                type="button"
                className={iconButton}
                aria-label={translateUi('lyrics_manage.export_lrc')}
                title={translateUi('lyrics_manage.export_lrc')}
                disabled={!item.result}
                onClick={() => exportSavedLrc(item, globalOffset)}
              >
                <SfDownload size={16} />
              </button>
              <button
                type="button"
                className={iconButton}
                aria-label={translateUi('lyrics_manage.delete')}
                title={translateUi('lyrics_manage.delete')}
                onClick={() => remove(item)}
              >
                <SfTrash size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <div className="mt-5 flex flex-col items-end gap-2">
          {confirmingAll ? (
            <>
              <p className="w-full type-callout text-secondary">
                {translateUi('lyrics_manage.delete_all_confirm', { count: items.length })}
              </p>
              <div className="flex gap-2">
                <button type="button" className={`${pill} text-key hover:bg-quinary`} disabled={deleting} onClick={() => setConfirmingAll(false)}>
                  {translateUi('lyrics_manage.cancel')}
                </button>
                <button type="button" className={`${pill} bg-destructive text-white`} disabled={deleting} onClick={() => void deleteAll()}>
                  {translateUi('lyrics_manage.delete_all')}
                </button>
              </div>
            </>
          ) : (
            <button type="button" className={`${pill} text-destructive hover:bg-quinary`} onClick={() => setConfirmingAll(true)}>
              {translateUi('lyrics_manage.delete_all')}
            </button>
          )}
        </div>
      )}
    </>
  );
}
