import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Ellipsis, Play, Shuffle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Artwork } from '@/components/music/Artwork';
import { PlaylistDownloadButton } from '@/components/music/PlaylistDownloadButton';
import { EmptyState } from '@/components/music/States';
import { playList, shuffleList } from '@/components/music/play';
import { TrackList } from '@/components/music/TrackList';
import { Menu, MenuItem, MenuSeparator } from '@/components/Menu';
import type { Track } from '@/data/music/types';
import { downloadPlaylist, duplicate, moveInPlaylist, removeFromPlaylist, removePlaylist } from '@/auden/playlists/actions';
import { canReviewMatches, useMatchReview } from '@/auden/playlists/matchReview';
import { useLocalPlaylist, useLocalPlaylists, usePlaylistEntries } from '@/auden/playlists/store';
import { SortButton, sortList, type ListSort } from '@/auden/playlists/ui/SortMenu';
import { useCoverOf } from '@/auden/playlists/ui/cover';
import { EditPlaylistDialog } from '@/auden/playlists/ui/EditPlaylistDialog';
import { dropBefore } from '@/auden/playlists/order';
import { useSelection } from '@/state/selection';

const actionPill = 'inline-flex h-9 w-36 items-center justify-center gap-1.5 rounded-pill px-5 type-body-emphasized transition-opacity disabled:opacity-40';
const moreButton = 'grid size-9 place-items-center rounded-full border-[0.75px] border-quaternary bg-quinary text-primary hover:bg-quaternary';

/** A row whose song has no file or YouTube version here: shown in place, never played. */
function missingRow(entryId: number, title: string | undefined): Track {
  return {
    videoId: `missing:${entryId}`,
    title: title ?? translateUi('local_playlist_page.unavailable'),
    artists: [{ name: translateUi('local_playlist_page.no_file_or_version'), id: null }],
    album: null,
    durationSec: null,
    explicit: false,
    thumbnail: null,
    index: null,
    plays: null,
    unavailable: 'missing',
  };
}

/** A playlist kept on this device: songs from files and from YouTube, in the order the listener chose. */
export default function LocalPlaylistPage() {
  const id = useParams().id;
  const navigate = useNavigate();
  const playlist = useLocalPlaylist(id);
  const summaries = useLocalPlaylists();
  const { items, loading } = usePlaylistEntries(id);
  const summary = summaries.data?.find((s) => s.playlist.id === id);
  const cover = useCoverOf(summary);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [editing, setEditing] = useState(false);
  const [sort, setSort] = useState<ListSort>('default');
  const selecting = useSelection((s) => s.selecting);

  // The bar's Remove from playlist: the picked songs' entries, by the songs they are (a song twice here goes twice).
  useEffect(() => {
    if (!id) return;
    useSelection.getState().setContext({
      removeFromPlaylist: (tracks) => {
        const keys = new Set(tracks.map((track) => track.videoId));
        const entryIds = items
          .filter((item) => keys.has((item.track ?? missingRow(item.entryId, item.row?.title)).videoId))
          .map((item) => item.entryId);
        void (async () => {
          for (const entryId of entryIds) await removeFromPlaylist(id, entryId);
        })();
      },
    });
    return () => useSelection.getState().setContext(null);
  }, [id, items]);

  if (!id) return <EmptyState title={translateUi("local_playlist_page.playlist_not_found")} />;
  if (playlist.isPending || loading) return null;
  if (!playlist.data) return <EmptyState title={translateUi("local_playlist_page.playlist_not_found")} detail={translateUi("local_playlist_page.it_may_have_been_deleted")} />;
  const title = playlist.data.title;
  const context = { source: { title, type: 'library' as const, id } };
  const rows = items.map((item) => item.track ?? missingRow(item.entryId, item.row?.title));
  // Dragging reorders the list itself, so it only offers itself in the order the listener chose.
  const ordered = sort === 'default';
  const shown = sortList(rows, sort, (r) => r.title);
  const playable = shown.filter((r) => !r.unavailable);

  // Total playtime, as the phone shows it: "41 min", "1h 25m"; omitted when no song has a duration.
  const hasDuration = items.some((i) => i.track?.durationSec != null);
  const totalMinutes = Math.floor(items.reduce((sum, i) => sum + (i.track?.durationSec ?? 0), 0) / 60);
  const playtime =
    !hasDuration || totalMinutes <= 0
      ? null
      : totalMinutes < 60
        ? translateUi('local_playlist_page.duration_minutes', { minutes: totalMinutes })
        : translateUi('local_playlist_page.duration_hours_minutes', { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 });
  const meta = [translateUi('playlists_tab.song_count', { count: items.length }), playtime].filter(Boolean).join(' · ');
  const closeMenu = () => setMenu(null);

  return (
    <div className="pb-10">
      <div className="mx-(--body-gutter) flex items-end gap-6 pt-8 max-sm:flex-col max-sm:items-start">
        <div className="w-[180px] shrink-0">
          <Artwork src={cover} displayWidth={180} radius="var(--radius-artwork)" eager />
        </div>
        <div className="min-w-0">
          <p className="type-callout text-secondary">{translateUi("local_playlist_page.playlist_on_this_device")}</p>
          <h1 className="type-header-emphasized truncate">{title}</h1>
          <p className="mt-1 type-callout text-secondary">
            {meta}
            {playlist.data.sourceId ? translateUi("pages_localplaylistpage_saved_copy_new_songs_from") : ''}
          </p>
          {playlist.data.note && <p className="mt-2 max-w-[60ch] whitespace-pre-line type-body text-secondary">{playlist.data.note}</p>}
          <div className="mt-5 flex items-center gap-2.5">
            <button className={`${actionPill} bg-key text-white enabled:hover:opacity-90`} disabled={!playable.length} onClick={() => playList(playable, 0, context)}>
              <Play size={15} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              {translateUi("local_playlist_page.play")}
            </button>
            <button className={`${actionPill} bg-quinary text-primary enabled:hover:bg-quaternary`} disabled={!playable.length} onClick={() => shuffleList(playable, context)}>
              <Shuffle size={16} strokeWidth={2} aria-hidden="true" />
              {translateUi("local_playlist_page.shuffle")}
            </button>
            <SortButton sort={sort} onChange={setSort} label={title} />
            <PlaylistDownloadButton listId={id} title={title} tracks={playable} />
            <button
              className={moreButton}
              aria-label={translateUi("local_playlist_page.more")}
              title={translateUi("local_playlist_page.more")}
              aria-haspopup="menu"
              aria-expanded={menu !== null}
              data-open={menu !== null || undefined}
              onClick={(e) => setMenu(menu ? null : e.currentTarget)}
            >
              <Ellipsis size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      {menu && (
        <Menu anchor={menu} placement="below-end" onClose={closeMenu} label={title} panelClassName="w-[240px]">
          {!selecting && items.length > 0 && (
            <>
              <MenuItem onSelect={() => (closeMenu(), useSelection.getState().enter())}>{translateUi('selection.select')}</MenuItem>
              <MenuSeparator />
            </>
          )}
          <MenuItem onSelect={() => (closeMenu(), setEditing(true))}>{translateUi('playlist_editor.title')}</MenuItem>
          <MenuItem onSelect={() => (closeMenu(), void duplicate(id).then((copy) => copy && navigate(`/local/playlist/${encodeURIComponent(copy)}`)))}>{translateUi("local_playlist_page.duplicate")}</MenuItem>
          <MenuItem onSelect={() => (closeMenu(), void downloadPlaylist(id, 'M3U8'))}>{translateUi("local_playlist_page.m3u8_songs_with_files")}</MenuItem>
          <MenuItem onSelect={() => (closeMenu(), void downloadPlaylist(id, 'XSPF'))}>{translateUi("local_playlist_page.xspf")}</MenuItem>
          <MenuItem onSelect={() => (closeMenu(), void downloadPlaylist(id, 'AUDEN'))}>{translateUi("local_playlist_page.auden_json_keeps_everything")}</MenuItem>
          {canReviewMatches(playlist.data) && (
            <MenuItem onSelect={() => (closeMenu(), useMatchReview.getState().open(id))}>{translateUi('match_review.title')}</MenuItem>
          )}
          <MenuSeparator />
          <MenuItem
            destructive
            onSelect={() => {
              closeMenu();
              if (window.confirm(translateUi('local_playlist_page.delete_confirm', { title }))) void removePlaylist(id).then(() => navigate('/library/playlists'));
            }}
          >
            {translateUi("local_playlist_page.delete")}
          </MenuItem>
        </Menu>
      )}

      {editing && (
        <EditPlaylistDialog playlist={playlist.data} cover={cover} songCount={items.length} onClose={() => setEditing(false)} />
      )}

      {items.length === 0 ? (
        <EmptyState title={translateUi("local_playlist_page.no_songs_yet")} detail={translateUi("local_playlist_page.use_on_any_song_and")} />
      ) : (
        <div className="mt-6">
          <TrackList
            tracks={shown}
            variant="playlist"
            source={context.source}
            reorder={ordered ? {
              entryIds: items.map((i) => i.entryId),
              // Moved by entry id, never by index: the list may have changed under a stale drag.
              onDrop: (dragged, target) => void moveInPlaylist(id, dragged, dropBefore(items, dragged, target)),
            } : undefined}
            rowActions={(i) => !ordered ? null : (
              <button
                type="button"
                className="absolute end-11 top-1/2 -translate-y-1/2 type-callout text-secondary opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 hover:text-primary"
                aria-label={translateUi('local_playlist_page.remove_named', { title: rows[i]!.title })}
                onClick={() => void removeFromPlaylist(id, items[i]!.entryId)}
              >
                {translateUi("local_playlist_page.remove")}
              </button>
            )}
          />
        </div>
      )}
    </div>
  );
}
