/**
 * The phone's SearchFilter (Models.kt) minus All and Library: the `params` YouTube Music is asked with when one is
 * chosen, so Songs is a full list of songs and not the few of the mixed page. Library needs an account's own library
 * search, which is its own source on desktop, so it has no chip here.
 */
export const SEARCH_FILTERS = ['all', 'songs', 'videos', 'albums', 'artists', 'playlists'] as const;
export type SearchFilter = (typeof SEARCH_FILTERS)[number];
export type ServerSearchFilter = Exclude<SearchFilter, 'all'>;

export const SEARCH_FILTER_PARAMS: Record<ServerSearchFilter, string> = {
  songs: 'EgWKAQIIAWoKEAkQChAFEAMQBA==',
  videos: 'EgWKAQIQAWoKEAkQChAFEAMQBA==',
  albums: 'EgWKAQIYAWoKEAkQChAFEAMQBA==',
  artists: 'EgWKAQIgAWoKEAkQChAFEAMQBA==',
  playlists: 'EgWKAQIoAWoKEAkQChAFEAMQBA==',
};

export function parseSearchFilter(value: string | null): SearchFilter {
  return (SEARCH_FILTERS as readonly string[]).includes(value ?? '') ? (value as SearchFilter) : 'all';
}
