import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { MdMoreHoriz } from '@/components/icons/mobile';
import { useEffect, useState, type ReactNode } from 'react';
import { t } from '@/auden/backup/ui/i18n';
import { addToPlaylist, newPlaylist } from '@/auden/playlists/actions';
import { useLocalPlaylists } from '@/auden/playlists/store';
import { Menu, MenuItem } from '@/components/Menu';
import { AddToPlaylistIcon, DownloadIcon, LikeIcon, PlayLastIcon, PlayNextIcon, RemoveFromPlaylistIcon } from '@/components/icons/MenuIcons';
import { canLike, setDeviceLiked } from '@/auden/library/deviceLikes';
import type { Track } from '@/data/music/types';
import { downloadTrack } from '@/playback/download';
import { usePlayer } from '@/state/player';
import { useSelection } from '@/state/selection';
import { toast } from '@/state/toast';
import { useUi } from '@/state/ui';

/** Songs YouTube Music can take a like on or download: its own, not a local file, a clip or an addon's. */
const ownSong = (track: Track) => !track.unavailable && (track.source ?? 'youtube') === 'youtube' && !track.videoId.startsWith('src:');
/** Songs the queue and the playlists can take: every row that is actually a song (not a "not found" note). */
const playable = (track: Track) => !track.unavailable;

/** One action on the bar: its icon, with the label beside it where the window is wide enough. */
function BarAction({ icon, label, onClick, disabled }: { icon: ReactNode; label: string; onClick: (el: HTMLButtonElement) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => onClick(e.currentTarget)}
      className="flex h-9 flex-none items-center gap-1.5 rounded-pill px-2.5 type-body text-primary transition-colors enabled:hover:bg-quinary disabled:text-tertiary @min-[1060px]/selection:px-3"
    >
      <span className="grid place-items-center">{icon}</span>
      <span className="hidden whitespace-nowrap @min-[1060px]/selection:inline">{label}</span>
    </button>
  );
}

/**
 * The floating selection bar: a glass pill above the player bar while songs are picked, acting on
 * every picked song at once, in the order of the list on screen. Mounted once, in the app shell.
 */
export function SelectionBar() {
  const selecting = useSelection((s) => s.selecting);
  const count = useSelection((s) => s.count);
  const selectionContext = useSelection((s) => s.selectionContext);
  const playlists = useLocalPlaylists();
  const sidePanel = useUi((s) => s.sidePanel);
  const [playlistAnchor, setPlaylistAnchor] = useState<HTMLElement | null>(null);
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);

  // Menus hanging off the bar go with it.
  useEffect(() => {
    if (!selecting) {
      setPlaylistAnchor(null);
      setMoreAnchor(null);
    }
  }, [selecting]);

  // The picks, in the order of the list on screen, read at the moment of the action.
  const picks = () => {
    const sel = useSelection.getState();
    return sel.ordered(sel.listTracks);
  };

  const playNext = () => {
    const tracks = picks().filter(playable);
    if (!tracks.length) return;
    usePlayer.getState().playNext(tracks);
    toast(t('selection.toast_playing_next'));
  };

  const addToQueue = () => {
    const tracks = picks().filter(playable);
    if (!tracks.length) return;
    usePlayer.getState().addToQueue(tracks);
    toast(t('selection.toast_added_to_queue'));
  };

  const like = async () => {
    // From the last to the first: each goes to the top, so the first picked ends up first.
    try {
      for (const track of picks().filter((p) => canLike(p.videoId)).reverse()) await setDeviceLiked(track, true);
    } catch {
      toast(t('selection.toast_likes_failed'));
    }
  };

  const download = () => {
    const tracks = picks().filter(ownSong);
    for (const track of tracks) void downloadTrack(track, { silent: true });
    if (tracks.length) toast(t('selection.toast_downloading', { count: tracks.length }));
  };

  const removeFromPlaylist = () => {
    selectionContext?.removeFromPlaylist?.(picks());
    useSelection.getState().exit();
  };

  const addTo = (playlistId: string, title: string) => {
    const tracks = picks().filter(playable);
    setPlaylistAnchor(null);
    if (!tracks.length) return;
    void addToPlaylist(playlistId, tracks);
    toast(tracks.length > 1 ? t('selection.toast_added_many', { count: tracks.length, title }) : t('selection.toast_added_to', { title }));
    useSelection.getState().exit();
  };

  const newPlaylistWithPicks = () => {
    const tracks = picks().filter(playable);
    setPlaylistAnchor(null);
    if (!tracks.length) return;
    useSelection.getState().exit();
    void newPlaylist(tracks);
  };

  // The remove action exists only where the page set one (the playlist page); Download only where a picked song can be downloaded.
  const canRemove = !!selectionContext?.removeFromPlaylist;
  const canDownload = picks().some(ownSong);
  const none = count === 0;

  return (
    <div
      data-panel-open={sidePanel !== null}
      className="page-inset @container/selection pointer-events-none absolute right-(--page-inset-right) bottom-[calc(var(--player-bottom-offset)+var(--player-pill-height)+12px)] left-(--web-navigation-width) z-[calc(var(--z-web-chrome)-1)] flex justify-center px-5 duration-(--duration-panel) ease-panel min-[1280px]:max-[1379px]:transition-[transform,translate,--web-navigation-width] min-[1280px]:will-change-transform min-[1280px]:max-[1379px]:data-[panel-open=true]:-translate-x-[calc(var(--side-panel-width)/2)] max-sm:hidden"
    >
      <div
        role="toolbar"
        aria-label={t('selection.selected', { count })}
        aria-hidden={!selecting}
        className={`glass-bar relative flex h-12 max-w-full items-center gap-0.5 rounded-pill px-2 ${selecting ? 'pointer-events-auto' : 'pointer-events-none'}`}
        style={{
          transform: selecting ? 'translate3d(0, 0, 0)' : 'translate3d(0, calc(100% + var(--player-pill-height) + 60px), 0)',
          visibility: selecting ? 'visible' : 'hidden',
          transition: `transform 0.5s var(--spring-soft), visibility 0s ${selecting ? '0s' : '0.5s'}`,
        }}
      ><GlassRim />
        <span className="px-2 type-body-emphasized whitespace-nowrap tabular-nums text-primary">{t('selection.selected', { count })}</span>
        <BarAction icon={<PlayNextIcon size={17} />} label={t('selection.play_next')} onClick={playNext} disabled={none} />
        <BarAction icon={<PlayLastIcon size={17} />} label={t('selection.add_to_queue')} onClick={addToQueue} disabled={none} />
        <BarAction icon={<AddToPlaylistIcon size={17} />} label={t('selection.add_to_playlist')} onClick={setPlaylistAnchor} disabled={none} />
        <BarAction icon={<LikeIcon size={17} />} label={t('selection.like')} onClick={() => void like()} disabled={none} />
        {canRemove && (
          <BarAction icon={<RemoveFromPlaylistIcon size={17} />} label={t('selection.remove_from_playlist')} onClick={removeFromPlaylist} disabled={none} />
        )}
        {canDownload && (
          <button
            type="button"
            aria-label={t('selection.more')}
            title={t('selection.more')}
            aria-haspopup="menu"
            aria-expanded={moreAnchor !== null}
            disabled={none}
            onClick={(e) => setMoreAnchor(moreAnchor ? null : e.currentTarget)}
            className="grid size-9 flex-none place-items-center rounded-full text-primary transition-colors enabled:hover:bg-quinary disabled:text-tertiary"
          >
            <MdMoreHoriz size={18} aria-hidden="true" />
          </button>
        )}
        <span className="mx-1 h-5 w-px flex-none bg-divider" aria-hidden="true" />
        <button
          type="button"
          onClick={() => useSelection.getState().exit()}
          className="h-9 flex-none rounded-pill px-3 type-body-emphasized text-key transition-colors hover:bg-quinary"
        >
          {t('selection.done')}
        </button>
      </div>

      {playlistAnchor && (
        <Menu anchor={playlistAnchor} placement="above-end" onClose={() => setPlaylistAnchor(null)} label={t('selection.add_to_playlist')}>
          <MenuItem icon={<AddToPlaylistIcon size={17} />} onSelect={newPlaylistWithPicks}>
            {t('playlists_tab.new_playlist_2')}
          </MenuItem>
          {playlists.data?.map(({ playlist }) => (
            <MenuItem key={playlist.id} onSelect={() => addTo(playlist.id, playlist.title)}>
              {playlist.title}
            </MenuItem>
          ))}
        </Menu>
      )}

      {moreAnchor && (
        <Menu anchor={moreAnchor} placement="above-end" onClose={() => setMoreAnchor(null)} label={t('selection.more')}>
          <MenuItem
            icon={<DownloadIcon size={17} />}
            onSelect={() => {
              setMoreAnchor(null);
              download();
            }}
          >
            {t('selection.download')}
          </MenuItem>
        </Menu>
      )}
    </div>
  );
}
