import { useParams } from 'react-router';
import LibraryPage from './LibraryPage';
import LocalLibraryPage, { isDeviceTab } from './LocalLibraryPage';
import AllPlaylistsPage from './AllPlaylistsPage';

/** /library/:section: the device's groups, every playlist, or one of the account's own lists. */
export default function LibrarySectionPage() {
  const section = useParams().section ?? '';
  if (isDeviceTab(section)) return <LocalLibraryPage tab={section} />;
  if (section === 'playlists') return <AllPlaylistsPage />;
  return <LibraryPage />;
}
