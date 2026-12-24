import { LIKED_PLAYLIST_ID } from '@/auden/library/deviceLikes';
import { isAlbumList } from '@/auden/library/listKind';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { MdChecklist, MdContentCopy, MdMoreHoriz, MdSearch, MdSync, SfFileUpload, SfPencil, SfTrash } from '@/components/icons/mobile';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { DetailHeader, detailButton } from '@/components/music/DetailHeader';
import { PlaylistDownloadButton } from '@/components/music/PlaylistDownloadButton';
import { EmptyState } from '@/components/music/States';
import { playList, shuffleList } from '@/components/music/play';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ListSearch, searchList } from '@/components/music/ListSearch';
import { TrackList } from '@/components/music/TrackList';
import { Menu, MenuItem, MenuSeparator } from '@/components/Menu';
import { PinMenuItem } from '@/auden/playlists/ui/PinMenuItem';
import type { Track } from '@/data/music/types';
import { downloadPlaylist, duplicate, moveInPlaylist, removeFromPlaylist, removePlaylist, updateFromSource } from '@/auden/playlists/actions';
import { canReviewMatches, useMatchReview } from '@/auden/playlists/matchReview';
import { useLocalPlaylist, useLocalLists, usePlaylistEntries } from '@/auden/playlists/store';
import { SortButton, sortList, type ListSort } from '@/auden/playlists/ui/SortMenu';
import { useCoverOf } from '@/auden/playlists/ui/cover';
import { EditPlaylistDialog } from '@/auden/playlists/ui/EditPlaylistDialog';
import { dropBefore } from '@/auden/playlists/order';
import { useSelection } from '@/state/selection';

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
  const summaries = useLocalLists();
  const { items, loading } = usePlaylistEntries(id);
  const summary = summaries.data?.find((s) => s.playlist.id === id);
  const cover = useCoverOf(summary);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  // The page stays mounted from one list to the next: a search belongs to the list it was typed in.
  useEffect(() => setQuery(''), [id]);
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
  // "Liked songs" is the device's own list, as on the phone: it keeps its name and stays.
  const builtIn = id === LIKED_PLAYLIST_ID;
  // A saved album is not a list to edit: its songs are numbered, in the record's own order, and it says who made it.
  const album = isAlbumList(playlist.data);
  const context = { source: { title, type: 'library' as const, id } };
  const rows = items.map((item, i) => {
    const row = item.track ?? missingRow(item.entryId, item.row?.title);
    return album ? { ...row, index: i + 1 } : row;
  });
  // Dragging reorders the list itself, so it only offers itself in the order the listener chose.
  const ordered = !album && sort === 'default' && !query.trim();
  const shown = searchList(sortList(rows, sort, (r) => r.title), query);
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
      <DetailHeader
        info={{
          title,
          subtitle: album ? (summary?.artist ?? '') : translateUi('local_playlist_page.playlist_on_this_device'),
          meta: meta + (playlist.data.sourceId && !album ? translateUi('pages_localplaylistpage_saved_copy_new_songs_from') : ''),
          description: playlist.data.note?.trim() ? playlist.data.note : null,
          thumbnail: cover,
          artists: [],
          explicit: false,
          library: null,
        }}
        source={context.source}
        canPlay={playable.length > 0}
        onPlay={() => playList(playable, 0, context)}
        onShuffle={() => shuffleList(playable, context)}
        rightActions={
          <>
            <ListSearch key={id} query={query} onChange={setQuery} />
            <SortButton sort={sort} onChange={setSort} label={title} />
            <PlaylistDownloadButton listId={id} title={title} tracks={rows.filter((r) => !r.unavailable)} />
            <button
              className={detailButton.circle}
              aria-label={translateUi('local_playlist_page.more')}
              title={translateUi('local_playlist_page.more')}
              aria-haspopup="menu"
              aria-expanded={menu !== null}
              data-open={menu !== null || undefined}
              onClick={(e) => setMenu(menu ? null : e.currentTarget)}
            >
              <MdMoreHoriz size={18} aria-hidden="true" />
            </button>
          </>
        }
      />
      {menu && (
        <Menu anchor={menu} placement="below-end" onClose={closeMenu} label={title}>
          {!selecting && items.length > 0 && (
            <>
              <MenuItem icon={<MdChecklist size={16} />} onSelect={() => (closeMenu(), useSelection.getState().enter())}>{translateUi('selection.select')}</MenuItem>
              <MenuSeparator />
            </>
          )}
          <PinMenuItem id={id} onDone={closeMenu} />
          {!builtIn && !album && <MenuItem icon={<SfPencil size={16} />} onSelect={() => (closeMenu(), setEditing(true))}>{translateUi('playlist_editor.title')}</MenuItem>}
          <MenuItem icon={<MdContentCopy size={16} />} onSelect={() => (closeMenu(), void duplicate(id).then((copy) => copy && navigate(`/local/playlist/${encodeURIComponent(copy)}`)))}>{translateUi("local_playlist_page.duplicate")}</MenuItem>
          <MenuItem icon={<SfFileUpload size={16} />} onSelect={() => (closeMenu(), void downloadPlaylist(id, 'M3U8'))}>{translateUi("local_playlist_page.m3u8_songs_with_files")}</MenuItem>
          <MenuItem icon={<SfFileUpload size={16} />} onSelect={() => (closeMenu(), void downloadPlaylist(id, 'XSPF'))}>{translateUi("local_playlist_page.xspf")}</MenuItem>
          <MenuItem icon={<SfFileUpload size={16} />} onSelect={() => (closeMenu(), void downloadPlaylist(id, 'AUDEN'))}>{translateUi("local_playlist_page.auden_json_keeps_everything")}</MenuItem>
          {playlist.data.sourceId && (
            <MenuItem icon={<MdSync size={16} />} onSelect={() => (closeMenu(), void updateFromSource(playlist.data!.sourceId!, title))}>{translateUi('local_playlist_page.update_from_source')}</MenuItem>
          )}
          {canReviewMatches(playlist.data) && (
            <MenuItem icon={<MdSearch size={16} />} onSelect={() => (closeMenu(), useMatchReview.getState().open(id))}>{translateUi('match_review.title')}</MenuItem>
          )}
          {!builtIn && (
            <>
              <MenuSeparator />
              <MenuItem
                destructive
                icon={<SfTrash size={16} />}
                onSelect={() => (closeMenu(), setDeleting(true))}
              >
                {translateUi("local_playlist_page.delete")}
              </MenuItem>
            </>
          )}
        </Menu>
      )}

      {deleting && (
        <ConfirmDialog
          title={translateUi('local_playlist_page.delete')}
          destructive
          confirmLabel={translateUi('local_playlist_page.delete')}
          onConfirm={() => (setDeleting(false), void removePlaylist(id).then(() => navigate(album ? '/library/albums' : '/library/playlists')))}
          onCancel={() => setDeleting(false)}
        >
          {translateUi('local_playlist_page.delete_confirm', { title })}
        </ConfirmDialog>
      )}

      {editing && (
        <EditPlaylistDialog playlist={playlist.data} cover={cover} songCount={items.length} onClose={() => setEditing(false)} />
      )}

      {items.length === 0 ? (
        <EmptyState title={translateUi("local_playlist_page.no_songs_yet")} detail={translateUi("local_playlist_page.use_on_any_song_and")} />
      ) : shown.length === 0 ? (
        <EmptyState title={translateUi('ui.no_results')} />
      ) : (
        <div>
          <TrackList
            tracks={shown}
            variant={album ? 'album' : 'playlist'}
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
