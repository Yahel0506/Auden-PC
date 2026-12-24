/** The ids of lists kept on the device, as each app writes them. */

export const LOCAL_PREFIX = 'local:playlist:';
/** The phone's own form (its lookups strip `local:playlist:`, so this app's would miss). */
export const PHONE_PREFIX = 'sp_local_';
const PHONE_DEVICE_PAGE = 'local:offline:';
const LIKED = `${LOCAL_PREFIX}liked`;

export const phonePlaylistId = (id: string): string => (id.startsWith(LOCAL_PREFIX) ? PHONE_PREFIX + id.slice(LOCAL_PREFIX.length) : id);
export const homePlaylistId = (id: string): string => (id.startsWith(PHONE_PREFIX) ? LOCAL_PREFIX + id.slice(PHONE_PREFIX.length) : id);

/** The page the phone opens for a list here: what its pins and its recents name. */
export function phonePageId(id: string): string {
  if (id === LIKED) return `${PHONE_DEVICE_PAGE}liked`;
  const own = phonePlaylistId(id);
  return own.startsWith(PHONE_PREFIX) ? LOCAL_PREFIX + own : id;
}
/** The list here that a page of the phone is; null for any other (its lists of files on the phone are not shown here). */
export function homePageId(page: string): string | null {
  if (page === `${PHONE_DEVICE_PAGE}liked`) return LIKED;
  if (page.startsWith(LOCAL_PREFIX)) return homePlaylistId(page.slice(LOCAL_PREFIX.length).startsWith(PHONE_PREFIX) ? page.slice(LOCAL_PREFIX.length) : page);
  return null;
}
