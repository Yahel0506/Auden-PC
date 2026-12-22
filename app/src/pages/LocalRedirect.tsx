import { Navigate, useSearchParams } from 'react-router';

/** Where the old all-in-one "On This Device" page's tabs live now. */
export function localTarget(tab: string | null, group: string | null): string {
  switch (tab) {
    case 'artists':
    case 'albums':
    case 'genres':
    case 'folders':
      return `/library/${tab}${group ? `?group=${encodeURIComponent(group)}` : ''}`;
    case 'playlists':
      return '/library/playlists';
    default:
      return '/downloads';
  }
}

/** /local, /local?tab=X and /local?tab=X&group=Y keep working for bookmarks and old links. */
export default function LocalRedirect() {
  const [params] = useSearchParams();
  return <Navigate to={localTarget(params.get('tab'), params.get('group'))} replace />;
}
