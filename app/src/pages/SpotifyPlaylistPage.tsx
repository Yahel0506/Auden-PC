import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useMutation } from '@tanstack/react-query';
import { MdPlaylistAdd } from '@/components/icons/mobile';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { DetailHeader, detailButton } from '@/components/music/DetailHeader';
import { PlaylistDownloadButton } from '@/components/music/PlaylistDownloadButton';
import { playList, shuffleList } from '@/components/music/play';
import { EmptyState, LoadError, NeedsExtension } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import { saveSpotifyToDevice } from '@/auden/playlists/actions';
import { SortButton, sortList, type ListSort } from '@/auden/playlists/ui/SortMenu';
import { SaveToDeviceButton } from '@/auden/playlists/ui/SaveToDeviceButton';
import { createPlaylist } from '@/data/music/api';
import { useSignedIn } from '@/data/music/queries';
import type { HeaderInfo } from '@/data/music/types';
import { useSpotifyPlaylistInfo, useSpotifyRows } from '@/data/spotify/queries';
import { useExtension } from '@/extension/useExtension';
import { useSpotifySignedIn } from '@/extension/useSpotifyAuth';
import { useArtworkColor } from '@/lib/artworkColor';
import { usePageTint } from '@/lib/usePageTint';
import { PlaylistSkeleton } from '@/skeletons/PageSkeletons';
import { detailFooter } from './pageStyles';

/**
 * A Spotify playlist as an ordinary playlist page (MainViewModel.openSpotifyPage):
 * Spotify's rows go up at once, each swapped for its YouTube Music song as the
 * match arrives. Import keeps the result as a YouTube Music playlist
 * (SpotifyImportAlert), with the songs that found nothing left out and named.
 */
export default function SpotifyPlaylistPage() {
  const id = decodeURIComponent(useParams().id ?? '');
  const extension = useExtension();
  const signedIn = useSpotifySignedIn();
  const info = useSpotifyPlaylistInfo(id);
  const rows = useSpotifyRows(id);
  usePageTint(useArtworkColor(info.data?.imageUrl));
  const [sort, setSort] = useState<ListSort>('default');
  const shown = useMemo(() => sortList(rows.rows, sort, (t) => t.title), [rows.rows, sort]);

  if (extension.state === 'missing') return <NeedsExtension what={translateUi('spotify_page.your_playlists')} />;
  if (!signedIn) return <EmptyState title={translateUi('ui.sign_in_to_spotify')} detail={translateUi('ui.open_spotify_in_the_sidebar_to_connect_y')} />;
  if (rows.status === 'error' && !rows.rows.length) return <LoadError error={rows.error} onRetry={rows.retry} />;
  if (!info.data || (rows.status === 'loading' && !rows.rows.length)) return <PlaylistSkeleton />;

  const playable = shown.filter((t) => !t.unavailable);
  const missing = rows.rows.filter((t) => t.unavailable === 'missing');
  const total = Math.max(rows.total, info.data.total);
  const meta = [
    translateUi('detail_meta.songs', { count: total }),
    rows.matching > 0 ? translateUi('spotify_page.finding', { done: rows.rows.length - rows.matching, total: rows.rows.length }) : null,
    rows.matching === 0 && missing.length > 0 ? translateUi('spotify_page.not_found_count', { count: missing.length }) : null,
  ]
    .filter(Boolean)
    .join(' • ');
  const headerInfo: HeaderInfo = {
    title: info.data.name,
    subtitle: translateUi('ui.spotify_playlist'),
    meta,
    description: null,
    thumbnail: info.data.imageUrl,
    artists: info.data.owner ? [{ name: info.data.owner, id: null }] : [],
    explicit: false,
    library: null,
  };
  const context = { source: { title: info.data.name, type: 'playlist' as const, id: `spotify:${id}` } };

  return (
    <>
      <DetailHeader
        info={headerInfo}
        source={context.source}
        canPlay={playable.length > 0}
        onPlay={() => playList(playable, 0, context)}
        onShuffle={() => shuffleList(playable, context)}
        rightActions={
          <>
            {shown.length > 1 && <SortButton sort={sort} onChange={setSort} label={headerInfo.title} />}
            {/* Only the songs matched to YouTube Music can download; a song matched later joins on the next press. */}
            <PlaylistDownloadButton listId={context.source.id} title={headerInfo.title} tracks={playable} complete={rows.matching === 0} />
          </>
        }
        extra={
          <>
            <SaveToDeviceButton onSave={() => saveSpotifyToDevice(id, headerInfo.title, headerInfo.thumbnail)} />
            <ImportButton title={info.data.name} videoIds={playable.map((t) => t.videoId)} ready={rows.matching === 0} />
          </>
        }
      />
      <TrackList tracks={shown} variant="playlist" source={context.source} />
      <footer className={detailFooter}>
        <p>{translateUi('ui.from_spotify_songs_are_matched_to_youtub')}</p>
      </footer>
    </>
  );
}

/** Keeps the matched songs as a private YouTube Music playlist; asks once before writing to the account. */
function ImportButton({ title, videoIds, ready }: { title: string; videoIds: string[]; ready: boolean }) {
  const ytSignedIn = useSignedIn();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const create = useMutation({
    mutationFn: () => createPlaylist(title, videoIds, translateUi('spotify_page.import_note')),
    onSuccess: (playlistId) => navigate(`/playlist/${encodeURIComponent(`VL${playlistId}`)}`),
  });
  if (!ytSignedIn) return null;
  const label = !ready
    ? translateUi('spotify_page.import_matching')
    : create.isPending
      ? translateUi('spotify_page.importing')
      : create.isError
        ? translateUi('spotify_page.import_failed')
        : confirming
          ? translateUi('dl.make_playlist', { count: videoIds.length })
          : translateUi('spotify_page.import');
  return (
    <button
      className={confirming ? detailButton.pill : detailButton.circle}
      aria-label={label}
      title={label}
      disabled={!ready || !videoIds.length || create.isPending}
      onClick={() => (confirming ? (setConfirming(false), create.mutate()) : setConfirming(true))}
      onBlur={() => setConfirming(false)}
    >
      <MdPlaylistAdd size={18} />
      {confirming && <span>{translateUi('ui.make_playlist')}</span>}
    </button>
  );
}
