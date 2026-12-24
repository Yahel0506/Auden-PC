import { Navigate, useParams } from 'react-router';
import { LIKED_PLAYLIST_ID } from '@/auden/library/deviceLikes';
import LocalLibraryPage, { isDeviceTab } from './LocalLibraryPage';
import AllPlaylistsPage from './AllPlaylistsPage';
import RecentPage from './RecentPage';

/** /library/:section: the library's groups, every playlist, or what was played lately. All of it Auden's own. */
export default function LibrarySectionPage() {
  const section = useParams().section ?? '';
  if (isDeviceTab(section)) return <LocalLibraryPage tab={section} />;
  if (section === 'playlists') return <AllPlaylistsPage />;
  if (section === 'recent') return <RecentPage />;
  return <Navigate to={section === 'songs' ? `/local/playlist/${encodeURIComponent(LIKED_PLAYLIST_ID)}` : '/home'} replace />;
}
