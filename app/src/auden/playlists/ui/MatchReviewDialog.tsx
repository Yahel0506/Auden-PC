import type { SpotifyTrack } from '@bitchord/shared/bridge';
import { useCallback, useEffect, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton } from '@/components/Dialog';
import type { Track } from '@/data/music/types';
import { useMatchDialog } from '@/data/spotify/matchDialog';
import { subscribeToStores } from '@/auden/db/notify';
import { cloudDeps } from '../cloudDeps';
import { resaveCopy } from '../cloudSaver';
import { getPlaylist } from '../store';
import type { PlaylistRow } from '../../db/schema';
import {
  canReviewMatches,
  readReviewRows,
  readSpotifyList,
  retryMissing,
  type ReviewRow,
  undoPick,
  useMatchReview,
} from '../matchReview';
import { toast } from '@/state/toast';

const STATUS_TEXT = {
  matched: 'match_review.matched',
  fixed: 'match_review.fixed',
  missing: 'match_review.not_found',
} as const;

/** The Spotify song as the match dialog's row: its title and artists, keyed by its Spotify id. */
const trackOf = (row: ReviewRow): Track => ({
  videoId: `spotify:${row.spotifyId}`,
  title: row.title,
  artists: row.artist ? row.artist.split(', ').map((name) => ({ name, id: null })) : [],
  album: null,
  durationSec: null,
  explicit: false,
  thumbnail: null,
  index: null,
  plays: null,
  spotifyId: row.spotifyId,
});

/** Opened from a saved Spotify copy's menu (useMatchReview.open). Mounted once in the shell. */
export function MatchReviewHost() {
  const playlistId = useMatchReview((s) => s.playlistId);
  const hide = useMatchReview((s) => s.hide);
  return playlistId ? <MatchReviewDialog key={playlistId} playlistId={playlistId} onClose={hide} /> : null;
}

function MatchReviewDialog({ playlistId, onClose }: { playlistId: string; onClose: () => void }) {
  const [playlist, setPlaylist] = useState<PlaylistRow | null | undefined>(undefined);
  // undefined: the Spotify list is still being read; null: it could not be read.
  const [items, setItems] = useState<SpotifyTrack[] | null | undefined>(undefined);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const matchOpen = useMatchDialog((s) => s.open);
  const wasMatchOpen = useRef(false);
  const sourceId = playlist && canReviewMatches(playlist) ? playlist.sourceId! : null;

  const refresh = useCallback(
    async (list: SpotifyTrack[] | null) => setRows(await readReviewRows(playlistId, list)),
    [playlistId],
  );

  // The playlist and its Spotify list, read once for this opening.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const found = (await getPlaylist(playlistId)) ?? null;
      if (!alive) return;
      setPlaylist(found);
      const list = found && canReviewMatches(found) ? await readSpotifyList(playlistId) : null;
      if (!alive) return;
      setItems(list);
      await readReviewRows(playlistId, list).then((r) => alive && setRows(r));
    })();
    return () => {
      alive = false;
    };
  }, [playlistId]);

  // Picks, copies and their songs change under the dialog: the rows follow (from the database only).
  useEffect(() => {
    if (items === undefined) return;
    return subscribeToStores((stores) => {
      if (stores.some((s) => s === 'spotify_match' || s === 'playlist_entry' || s === 'track')) void refresh(items);
    });
  }, [items, refresh]);

  // A pick made in the match dialog: the copy takes the song the pick brings (or gains it), so it is brought up to date.
  useEffect(() => {
    if (matchOpen) {
      wasMatchOpen.current = true;
      return;
    }
    if (!wasMatchOpen.current) return;
    wasMatchOpen.current = false;
    if (sourceId && playlist) {
      void resaveCopy(cloudDeps, sourceId, playlist.title).then((outcome) => {
        if ('failed' in outcome) toast(translateUi('match_review.failed'));
        return refresh(items ?? null);
      });
    }
  }, [matchOpen, sourceId, playlist, items, refresh]);

  const resave = () => resaveCopy(cloudDeps, sourceId!, playlist!.title);

  const act = async (key: string, job: () => Promise<boolean>, doneText?: string) => {
    setBusy(key);
    try {
      const ok = await job();
      if (!ok) toast(translateUi('match_review.failed'));
      else if (doneText) toast(doneText);
    } catch {
      toast(translateUi('match_review.failed'));
    } finally {
      setBusy(null);
      await refresh(items ?? null);
    }
  };

  const missing = rows.filter((r) => r.status === 'missing' && r.spotify).length;
  const canAct = !!sourceId && items !== undefined && items !== null && busy === null;

  return (
    <Dialog
      title={translateUi('match_review.title')}
      description={translateUi('match_review.description')}
      onClose={onClose}
      actions={
        <>
          {missing > 0 && (
            <DialogButton
              disabled={!canAct}
              onClick={() => void act('retry', () => retryMissing(rows, resave))}
            >
              {translateUi('match_review.retry')}
            </DialogButton>
          )}
          <DialogButton tone="primary" onClick={onClose}>
            {translateUi('match_review.done')}
          </DialogButton>
        </>
      }
    >
      {items === undefined && <p className="type-callout text-secondary">{translateUi('match_review.loading')}</p>}
      {items === null && <p className="type-callout text-secondary">{translateUi('match_review.offline')}</p>}
      {playlist !== undefined && !sourceId && <p className="type-callout text-secondary">{translateUi('match_review.empty')}</p>}
      {rows.length > 0 && (
        <ul className="max-h-[55vh] slim-scroll overflow-y-auto rounded-[10px] bg-quinary">
          {rows.map((row) => (
            <li key={row.spotifyId} className="flex items-center gap-3 px-3 py-2 [&+&]:border-t-[0.5px] [&+&]:border-t-divider">
              <div className="min-w-0 flex-1">
                <div className="truncate type-body-emphasized">{row.title}</div>
                <div className="truncate type-callout text-secondary">{row.artist}</div>
                <div className="truncate type-caption-1 text-tertiary">
                  {row.ytTitle ? `→ ${row.ytTitle}${row.ytArtist ? ` · ${row.ytArtist}` : ''}` : translateUi(STATUS_TEXT.missing)}
                </div>
              </div>
              <span className="flex-none rounded-pill bg-page px-2 py-0.5 type-caption-1 text-secondary">{translateUi(STATUS_TEXT[row.status])}</span>
              <button
                className="flex-none rounded-[10px] px-2 py-1 type-callout-emphasized text-key hover:bg-quaternary disabled:opacity-45"
                disabled={busy !== null}
                onClick={() => useMatchDialog.getState().show(trackOf(row))}
              >
                {translateUi('match_review.fix')}
              </button>
              {row.status === 'fixed' && (
                <button
                  className="flex-none rounded-[10px] px-2 py-1 type-callout-emphasized text-secondary hover:bg-quaternary disabled:opacity-45"
                  disabled={!canAct || !row.spotify}
                  onClick={() => void act(row.spotifyId, () => undoPick(row, resave), translateUi('match_review.undone'))}
                >
                  {translateUi('match_review.undo')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {items !== undefined && rows.length === 0 && <p className="type-callout text-secondary">{translateUi('match_review.empty')}</p>}
    </Dialog>
  );
}
