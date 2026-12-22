import { t as translateUi } from '@/auden/backup/ui/i18n';
import { newPlaylist } from '@/auden/playlists/actions';
import { toast } from '@/state/toast';
import type { SessionEntry } from '../../savedSets';
import { cardWords } from '../cardWords';

/** A session's songs, kept as a playlist named for it (DjScreen.kt sessionToPlaylist): only once it has played something. */
export async function sessionToPlaylist(entry: SessionEntry): Promise<boolean> {
  if (!entry.tracks?.length) return false;
  const name = entry.title ?? cardWords(entry)[0];
  const id = await newPlaylist(entry.tracks, name);
  if (id) toast(translateUi('dj_shelves.playlist_saved', { name }));
  return !!id;
}
