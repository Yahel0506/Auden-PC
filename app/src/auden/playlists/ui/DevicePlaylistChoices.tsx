import { t as translateUi } from '@/auden/backup/ui/i18n';
import { SfAdd, SfArrowBack } from '@/components/icons/mobile';
import { MenuHeader, MenuItem, MenuSeparator } from '@/components/Menu';
import type { Track } from '@/data/music/types';
import { toast } from '@/state/toast';
import { addToPlaylist, newPlaylist } from '../actions';
import { useLocalPlaylists, useMembership } from '../store';

/** "Add to Playlist" for playlists on this device: shows which already hold a single song, and works signed out. */
export function DevicePlaylistChoices({ tracks, onDone, onBack }: { tracks: Track[]; onDone: () => void; onBack: () => void }) {
  const lists = useLocalPlaylists();
  const has = useMembership(tracks.length === 1 ? tracks[0] : null).data;
  return (
    <>
      <MenuItem icon={<SfArrowBack size={14} />} onSelect={onBack}>{translateUi("device_playlist_choices.back")}</MenuItem>
      <MenuSeparator />
      <MenuHeader>{translateUi("device_playlist_choices.playlists_on_this_device")}</MenuHeader>
      <MenuItem
        icon={<SfAdd size={16} />}
        onSelect={() => {
          onDone();
          void newPlaylist(tracks);
        }}
      >{translateUi("device_playlist_choices.new_playlist")}</MenuItem>
      {lists.data?.map(({ playlist }) => {
        const holds = has?.has(playlist.id) ?? false;
        return (
          <MenuItem
            key={playlist.id}
            checked={holds}
            onSelect={() => {
              // Already there: nothing to add (the store would skip it), so just close.
              if (!holds) {
                void addToPlaylist(playlist.id, tracks).then(
                  () => toast(tracks.length > 1 ? translateUi('selection.toast_added_many', { count: tracks.length, title: playlist.title }) : translateUi('track_menu.added_to_playlist', { title: playlist.title })),
                  () => toast(translateUi('track_menu.add_to_playlist_failed', { title: playlist.title })),
                );
              }
              onDone();
            }}
          >
            {playlist.title}
          </MenuItem>
        );
      })}
    </>
  );
}
