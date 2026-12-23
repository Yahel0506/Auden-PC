// "Transfer music" on the computer. Port of dev/auden/transfer (TransferSession, MusicSource), limited to what the
// readers and writers this app already has can do: nothing here has an endpoint of its own.

/** Where music is read from. `files` are playlist files picked from this computer. */
export type SourceId = 'ytmusic' | 'spotify' | 'files';
/** Where it goes: a copy in Auden on this computer, or the listener's own YouTube Music account (a write). */
export type TargetId = 'device' | 'ytmusic';
export type Kind = 'likes' | 'playlist' | 'album' | 'artist' | 'file';

/** One thing to bring over. `ref` is what its reader needs: a browse id, a Spotify playlist id (`liked` for the likes). */
export interface Unit {
  id: string;
  kind: Kind;
  title: string;
  thumbnail?: string | null;
  ref: string;
}

export const unitId = (kind: Kind, ref: string): string => `${kind}:${ref}`;

/** What a source has to offer. A category that could not be read is in `unreadable`, not just empty. */
export interface Offer {
  likes: boolean;
  playlists: Unit[];
  albums: Unit[];
  artists: Unit[];
  unreadable: ReadonlySet<'playlist' | 'album' | 'artist'>;
}

export type Support = { ok: true } | { ok: false; reason: string };

const NO = (reason: string): Support => ({ ok: false, reason });

/** Whether [kind] can go from [source] to [target] with the readers and writers there are; else the message that says why not. */
export function support(source: SourceId, target: TargetId, kind: Kind): Support {
  if (source === 'files') return target === 'device' && kind === 'file' ? { ok: true } : NO('transfer.no_pair');
  if (source === target) return NO('transfer.no_pair');
  if (kind === 'artist') return NO(target === 'device' ? 'transfer.no_artists_here' : 'transfer.no_artists_write');
  if (kind === 'album') {
    if (source === 'spotify') return NO(target === 'device' ? 'transfer.no_spotify_albums' : 'transfer.no_albums_write');
    return target === 'device' ? { ok: true } : NO('transfer.no_pair');
  }
  return { ok: true };
}

/** The targets a source can go to. */
export function targetsFor(source: SourceId): TargetId[] {
  if (source === 'files') return ['device'];
  return source === 'spotify' ? ['device', 'ytmusic'] : ['device'];
}

/** The units ticked, in the offer's order, likes first. */
export function selectedUnits(offer: Offer, ticked: ReadonlySet<string>): Unit[] {
  const likes: Unit[] = offer.likes && ticked.has(unitId('likes', 'liked')) ? [{ id: unitId('likes', 'liked'), kind: 'likes', title: '', ref: 'liked' }] : [];
  return [...likes, ...[...offer.playlists, ...offer.albums, ...offer.artists].filter((u) => ticked.has(u.id))];
}

export interface Summary {
  target: TargetId;
  /** Whether this writes to the listener's account, which asks them first. */
  writesAccount: boolean;
  likes: boolean;
  playlists: number;
  albums: number;
  artists: number;
  files: number;
  total: number;
}

export function summarize(target: TargetId, units: readonly Unit[]): Summary {
  const n = (k: Kind) => units.filter((u) => u.kind === k).length;
  return { target, writesAccount: target === 'ytmusic', likes: n('likes') > 0, playlists: n('playlist'), albums: n('album'), artists: n('artist'), files: n('file'), total: units.length };
}

/** How far a transfer is, 0 to 1: the units done, plus the share of the one in hand. Never full until it is. */
export function fractionOf(done: number, units: number, within: number): number {
  if (units <= 0) return 0;
  return Math.min(0.99, Math.max(0, (done + Math.min(1, Math.max(0, within))) / units));
}
