import { homePageId } from '../backup/ids';
import type { PlaylistRow } from '../db/schema';

/**
 * Which list of the library a page is, whoever named it: this app's own page, the service's page of a list that is saved
 * here, or the phone's (Connect, whose ids are written its own way).
 */

export type KnownList = Pick<PlaylistRow, 'id' | 'title' | 'sourceId'>;

/** A service's list by one name: YouTube's page id is the list's with `VL` before it, Spotify's comes with its kind or not. */
export const serviceId = (id: string): string => (id.startsWith('spotify:') ? `spotify:${id.slice(id.lastIndexOf(':') + 1)}` : id.replace(/^VL(?=.)/, ''));

/** The list of [lists] that [id] names, or the one saved from [src]; null when it is none of them. */
export function findList(lists: readonly KnownList[], { id, src }: { id?: string | null; src?: string | null }): KnownList | null {
  const own = id ? homePageId(id) : null;
  const named = own && lists.find((l) => l.id === own);
  if (named) return named;
  // A page of the phone or of this app is no service's name for anything.
  for (const from of [src, id?.startsWith('local:') ? null : id]) {
    const service = from && serviceId(from);
    const saved = service && lists.find((l) => l.sourceId && serviceId(l.sourceId) === service);
    if (saved) return saved;
  }
  return null;
}
