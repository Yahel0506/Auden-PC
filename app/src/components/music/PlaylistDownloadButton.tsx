import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DownloadIcon, DownloadedIcon, DownloadProgressRing } from '@/components/icons/MenuIcons';
import { detailButton } from '@/components/music/DetailHeader';
import type { Track } from '@/data/music/types';
import { desktop } from '@/desktop';
import {
  cancelAlbumDownload,
  collectionDownloadProgress,
  downloadAlbum,
  removeAlbumDownloads,
  useDownloads,
  verifyDownloadedTrack,
} from '@/playback/download';
import { toast } from '@/state/toast';

/**
 * Download a whole playlist from its header, as an album does: a circle button that starts the download, shows the
 * progress (press to cancel), and reads as downloaded once every song is here (press to remove, after asking).
 *
 * [loadTracks] returns every song of the list, all of its pages: a list that loads as it scrolls is read to its end
 * before anything downloads. [tracks] are the songs known so far and [complete] says that they are all of them.
 */
export function PlaylistDownloadButton({
  listId,
  title,
  tracks,
  complete = true,
  loadTracks,
}: {
  listId: string;
  title: string;
  tracks: Track[];
  complete?: boolean;
  loadTracks?: () => Promise<Track[]>;
}) {
  const batch = useDownloads((s) => s.collections[listId]);
  const active = useDownloads((s) => s.active);
  const downloaded = useDownloads((s) => s.downloaded);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const unique = useMemo(() => {
    const seen = new Set<string>();
    return tracks.filter((t) => {
      if (!t.videoId || t.unavailable || seen.has(t.videoId)) return false;
      seen.add(t.videoId);
      return true;
    });
  }, [tracks]);
  const allDownloaded = complete && unique.length > 0 && unique.every((t) => t.videoId in downloaded);

  // A file removed outside the app stops counting as downloaded.
  useEffect(() => {
    void Promise.all(unique.filter((t) => t.videoId in downloaded).map((t) => verifyDownloadedTrack(t.videoId)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unique]);

  if (!desktop?.downloads) return null;

  const start = async () => {
    setLoading(true);
    try {
      const all = loadTracks ? await loadTracks() : tracks;
      await downloadAlbum(listId, title, all);
    } catch {
      toast(translateUi('pl_dl.load_failed'));
    } finally {
      setLoading(false);
    }
  };

  if (batch) {
    const fraction = collectionDownloadProgress(batch, active);
    const pct = Math.round(fraction * 100);
    return (
      <button
        type="button"
        className={`${detailButton.circle} animate-fade`}
        aria-label={`${translateUi('ui.cancel_download_for')} ${title}`}
        title={pct > 0 ? `${translateUi('ui.cancel_download')}${pct}%)` : translateUi('ui.cancel_download_2')}
        onClick={() => cancelAlbumDownload(listId)}
      >
        <DownloadProgressRing fraction={fraction} size={20} stopSquare />
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        className={detailButton.circle}
        aria-label={allDownloaded ? `${translateUi('track_menu.downloaded')}: ${title}` : `${translateUi('album_menu.download_all')}: ${title}`}
        title={loading ? translateUi('pl_dl.loading') : allDownloaded ? translateUi('track_menu.remove') : translateUi('album_menu.download_all')}
        disabled={loading || (!allDownloaded && unique.length === 0)}
        onClick={() => (allDownloaded ? setConfirming(true) : void start())}
      >
        {loading ? (
          <DownloadProgressRing fraction={0} size={20} />
        ) : allDownloaded ? (
          <span className="text-primary">
            <DownloadedIcon size={18} />
          </span>
        ) : (
          <DownloadIcon size={18} />
        )}
      </button>
      {confirming && (
        <ConfirmDialog
          title={translateUi('pl_dl.remove_title')}
          destructive
          confirmLabel={translateUi('track_menu.remove')}
          cancelLabel={translateUi('ui.cancel')}
          onConfirm={() => {
            setConfirming(false);
            void removeAlbumDownloads(title, unique);
          }}
          onCancel={() => setConfirming(false)}
        >
          {translateUi('pl_dl.remove_body', { count: unique.length, title })}
        </ConfirmDialog>
      )}
    </>
  );
}
