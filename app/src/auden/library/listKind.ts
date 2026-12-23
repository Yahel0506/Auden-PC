/**
 * What a saved list is, a playlist or an album (LibraryKind.kt). A list restored from a backup says so; one saved here,
 * or before the kind was kept, is read off its source id. The only place that decides it.
 */
export type ListKind = 'ALBUM' | 'PLAYLIST';

const ALBUM_SOURCE = /^(VL)?(MPREb|OLAK5uy)|^(spotify|apple|tidal|deezer):album:./;

export const kindOf = (sourceId: string | null | undefined): ListKind => (ALBUM_SOURCE.test(sourceId?.trim() ?? '') ? 'ALBUM' : 'PLAYLIST');

export const isAlbumList = (list: { kind?: string; sourceId?: string | null }): boolean => (list.kind ?? kindOf(list.sourceId)) === 'ALBUM';
