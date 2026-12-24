import { kindOf } from '../library/listKind';
import { openAudenDb, type DayStats, type NameEntry, type StoredBucket, type TrackEntry } from '../db/schema';
import { APP_TAG, PC_DJ_SETS_KEY, PC_FILES_KEY, SCHEMA_VERSION, type BackupEntry, type BackupFile, type BackupTrack, type LibraryData, type PcFiles, type PcPart, type PrefValue } from './format';
import { phonePlaylistId } from './ids';
import type { HeldExtras, HeldOffline, HeldSettings } from './passthrough';
import { mergeLiked, phoneSongOfRow, type PhoneSong } from './deviceLikesBackup';
import { LIKED_PLAYLIST_ID } from '../library/deviceLikes';

/**
 * Writes the library, the lyrics, the Spotify matches and the listening as the file the PHONE reads. What
 * the phone would choke on or destroy is mapped before it goes: every Long/Int is a whole number (kotlinx
 * refuses 5000.3 for a Long, and one such value rejects the whole file), nothing non-nullable is null,
 * ids are real, positions are dense, and no entry points at a song or playlist that is not in the file
 * (Room enforces foreign keys inside its restore). Files that exist only in a folder of this computer are no songs of
 * the phone's: it would delete one with no video id at its next index. They travel apart, with their places (pcFiles),
 * for a restore on the computer.
 */

export interface ExportReport {
  songs: number;
  playlists: number;
  entries: number;
  lyrics: number;
  matches: number;
  months: number;
  /** Songs that are only a file in a folder here: the phone cannot have them, a restore on this computer puts them back. */
  webFilesLeftOut: number;
  /** Playlist entries not exported (their song was left out, or was missing). */
  entriesLeftOut: number;
  /** The phone's settings the file carries back unchanged, or null: restoring a file without them resets the phone's. */
  phoneSettings: { capturedAt: string; versionName: string } | null;
}

export interface Snapshot {
  tracks: (BackupTrack | (Omit<BackupTrack, 'id'> & { id?: number }))[];
  playlists: LibraryData['playlists'];
  entries: (BackupEntry | (Omit<BackupEntry, 'entryId'> & { entryId?: number }))[];
  lyricsVariants: LibraryData['lyricsVariants'];
  lyricsPrefs: LibraryData['lyricsPrefs'];
  spotifyMatches: LibraryData['spotifyMatches'];
  listening: StoredBucket[];
}

const WEB_FILE = 'auden-file://';
const WEB_ART = 'auden-art://';
const LOCAL_SONG = 'auden:local:';
/** What fits in one of the phone's settings, which come back from it; anything larger goes where only this app reads it. */
const MAX_CARRIED = 128 * 1024;

/** A whole number for a Kotlin Long/Int; null stays null, anything not finite is dropped. */
const int = (n: number | null | undefined): number | null => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : null);
const int0 = (n: number | null | undefined): number => int(n) ?? 0;

/** What the phone reads off a source id (LibraryKind.of): an album page or the playlist behind one, or a service's album. */

const days = (d: Record<string, DayStats> | null): Record<string, DayStats> | null =>
  d && Object.fromEntries(Object.entries(d).map(([k, v]) => [k, { ms: int0(v.ms), plays: int0(v.plays) }]));

export const portableArt = (art: string | null | undefined): string | null => (art && !art.startsWith('blob:') && !art.startsWith(WEB_ART) ? art : null);

function name(e: NameEntry): NameEntry {
  // Kotlin refuses a null where a String is declared, whatever its default.
  return { ...e, name: e.name ?? '', art: portableArt(e.art), ms: int0(e.ms), plays: int0(e.plays), days: days(e.days) ?? {} };
}

export function bucket(b: StoredBucket): StoredBucket {
  const tracks: TrackEntry[] = b.tracks
    // A file in a browser folder has no meaning on the phone, and its id would be a dangling `auden:local:` one.
    .filter((t) => !t.id.startsWith('auden:'))
    .map((t) => ({ ...t, title: t.title ?? '', artist: t.artist ?? '', art: portableArt(t.art), ms: int0(t.ms), plays: int0(t.plays), last: int0(t.last), days: days(t.days) ?? {} }));
  const hours = Array.from({ length: 24 }, (_, i) => int0(b.hours[i]));
  const dayTotals: Record<number, number> = {};
  for (const [k, v] of Object.entries(b.days)) dayTotals[Number(k)] = int0(v);
  return {
    version: b.version,
    month: b.month,
    tracks,
    artists: b.artists.map(name),
    albums: b.albums.map(name),
    hours,
    days: dayTotals,
    trackDays: days(b.trackDays),
    artistDays: days(b.artistDays),
    albumDays: days(b.albumDays),
  };
}

const isPcFile = (t: Snapshot['tracks'][number]): boolean => !!t.localUri?.startsWith(WEB_FILE) && !t.videoId && !t.androidFile;

/** The songs that are only files here, with what hangs from them: their places in the playlists and their listening. */
function pcFilesOf(snapshot: Snapshot): PcFiles | null {
  const files: PcFiles['files'] = [];
  const at = new Map<number, number>();
  for (const t of snapshot.tracks) {
    if (typeof t.id !== 'number' || !isPcFile(t)) continue;
    at.set(t.id, files.length);
    files.push({ uri: t.localUri!, path: t.path ?? null, size: int(t.sizeBytes), title: t.title ?? '', artist: t.artist ?? '', durationMs: int(t.durationMs) });
  }
  if (!files.length) return null;
  const lists = new Map<string, Snapshot['entries']>();
  for (const e of snapshot.entries) {
    const list = lists.get(e.playlistId);
    if (list) list.push(e);
    else lists.set(e.playlistId, [e]);
  }
  const entries: PcFiles['entries'] = [];
  for (const [id, list] of lists) {
    [...list]
      .sort((a, b) => a.position - b.position || (a.entryId ?? 0) - (b.entryId ?? 0))
      .forEach((e, position) => {
        const file = at.get(e.trackId);
        if (file === undefined) return;
        entries.push({ playlistId: phonePlaylistId(id), file, position, ...(e.addedAt !== undefined && { addedAt: int0(e.addedAt) }), ...(e.fromSpotifyId && { fromSpotifyId: e.fromSpotifyId }) });
      });
  }
  const listening = snapshot.listening.flatMap((b) =>
    b.tracks.flatMap((t) => {
      const file = t.id.startsWith(LOCAL_SONG) ? at.get(Number(t.id.slice(LOCAL_SONG.length))) : undefined;
      return file === undefined ? [] : [{ month: b.month, file, entry: { ...t, art: portableArt(t.art) } }];
    }),
  );
  return { files, entries, listening };
}

/** Builds the file from a snapshot of the stores. Pure: the same snapshot gives the same file. */
export function buildBackup(
  snapshot: Snapshot,
  held: HeldSettings | null,
  {
    now = new Date(),
    versionName = 'web',
    heldOffline = null,
    heldExtras = {},
    settings = held?.settings ?? {},
    nickname = heldExtras.listenTogether?.nickname,
    djSets,
    covers,
  }: {
    now?: Date;
    versionName?: string;
    heldOffline?: HeldOffline | null;
    heldExtras?: HeldExtras;
    /** The settings as they are now (currentSettings); the held ones as they came when not given. */
    settings?: Record<string, PrefValue>;
    nickname?: string;
  } & Pick<PcPart, 'djSets' | 'covers'> = {},
): { file: BackupFile; report: ExportReport } {
  const pcFiles = pcFilesOf(snapshot);
  // Liked travels as the phone's own likes, in its device store (the held one brought up to date) and nowhere else. A
  // restore replaces that store as it does the library, so a file from here does what one from another phone would.
  let offlinePlaylists: BackupFile['offlinePlaylists'];
  if (heldOffline || snapshot.playlists.some((p) => p.id === LIKED_PLAYLIST_ID)) {
    const byEntry = new Map(snapshot.tracks.map((t) => [t.id, t]));
    const liked: PhoneSong[] = [];
    snapshot.entries
      .filter((e) => e.playlistId === LIKED_PLAYLIST_ID)
      .sort((a, b) => a.position - b.position || (a.entryId ?? 0) - (b.entryId ?? 0))
      .forEach((e) => {
        const row = byEntry.get(e.trackId);
        const song = row && phoneSongOfRow(row);
        if (song) liked.push(song);
      });
    offlinePlaylists = mergeLiked(heldOffline?.prefs ?? {}, liked, heldOffline?.downloadsShown);
    snapshot = {
      ...snapshot,
      playlists: snapshot.playlists.filter((p) => p.id !== LIKED_PLAYLIST_ID),
      entries: snapshot.entries.filter((e) => e.playlistId !== LIKED_PLAYLIST_ID),
    };
  }
  // Songs: which travel, and under which fields.
  const tracks: BackupTrack[] = [];
  const kept = new Set<number>();
  for (const t of snapshot.tracks) {
    if (typeof t.id !== 'number') continue;
    const onWeb = !!t.localUri?.startsWith(WEB_FILE);
    if (isPcFile(t)) continue;
    // A song the phone had a file for gets it back exactly; a web file with a video id travels as a plain stream
    // (the phone would detach it at its next index anyway).
    const phone = t.androidFile;
    const { androidFile: _stash, ...row } = t;
    void _stash;
    tracks.push({
      ...row,
      id: t.id,
      title: t.title ?? '',
      artist: t.artist ?? '',
      localUri: phone ? phone.localUri : onWeb ? null : t.localUri,
      path: phone ? phone.path : onWeb ? null : t.path,
      folder: phone ? phone.folder : onWeb ? null : t.folder,
      sizeBytes: int(phone ? phone.sizeBytes : onWeb ? null : t.sizeBytes),
      modifiedAt: int(phone ? phone.modifiedAt : onWeb ? null : t.modifiedAt),
      durationMs: int(t.durationMs),
      trackNumber: int(t.trackNumber),
      discNumber: int(t.discNumber),
      year: int(t.year),
      isVideo: t.isVideo === true,
      origin: t.origin || 'YTM',
      addedAt: int0(t.addedAt),
      identifiedAt: int(t.identifiedAt),
    });
    kept.add(t.id);
  }

  // Playlists, under the phone's ids; their covers that live only here travel apart (covers), for this app.
  const idMap = new Map<string, string>();
  const playlists = snapshot.playlists.map((p) => {
    const id = phonePlaylistId(p.id);
    idMap.set(p.id, id);
    const { coverDesign: _design, ...kept } = p;
    return {
      ...kept,
      id,
      createdAt: int0(p.createdAt),
      updatedAt: int0(p.updatedAt),
      pinned: p.pinned === true,
      coverUrl: p.coverUrl?.startsWith(WEB_ART) ? null : p.coverUrl,
      // Without it the phone takes the default and an album copy comes back as a playlist.
      kind: p.kind ?? kindOf(p.sourceId),
    };
  });

  // Entries: only those whose song and playlist are in the file, positions dense from 0 in their old order.
  const byPlaylist = new Map<string, typeof snapshot.entries>();
  let entriesLeftOut = 0;
  for (const e of snapshot.entries) {
    const playlistId = idMap.get(e.playlistId);
    if (!playlistId || !kept.has(e.trackId)) {
      entriesLeftOut++;
      continue;
    }
    byPlaylist.set(playlistId, [...(byPlaylist.get(playlistId) ?? []), { ...e, playlistId }]);
  }
  const entries: BackupEntry[] = [];
  let nextEntryId = 1;
  for (const [, list] of [...byPlaylist].sort(([a], [b]) => (a < b ? -1 : 1))) {
    list
      .sort((a, b) => a.position - b.position || (a.entryId ?? 0) - (b.entryId ?? 0))
      .forEach((e, position) => entries.push({ ...e, entryId: nextEntryId++, position }));
  }

  // Lyrics: keys that are files in a browser folder mean nothing to the phone; a choice must name a variant that is there.
  const lyricsVariants = snapshot.lyricsVariants.filter((v) => !v.songKey.startsWith(WEB_FILE)).map((v) => ({ ...v, fetchedAt: int0(v.fetchedAt) }));
  const have = new Set(lyricsVariants.map((v) => `${v.songKey}\u0000${v.provider}`));
  const lyricsPrefs = snapshot.lyricsPrefs
    .filter((p) => !p.songKey.startsWith(WEB_FILE))
    .map((p) => ({
      songKey: p.songKey,
      // The phone only makes a download active when nothing is chosen: a choice with nothing behind it would stop that.
      activeProvider: p.activeProvider && have.has(`${p.songKey}\u0000${p.activeProvider}`) ? p.activeProvider : null,
      offsetMs: int(p.offsetMs),
    }))
    .filter((p) => p.activeProvider !== null || p.offsetMs !== null);

  const library: LibraryData = {
    tracks,
    playlists,
    entries,
    lyricsVariants,
    lyricsPrefs,
    spotifyMatches: snapshot.spotifyMatches.map((m) => ({ ...m, matchedAt: int0(m.matchedAt) })),
    // Only for the playlists that travel: an origin of one deleted here points at nothing.
    ...(heldExtras.playlistOrigins && { playlistOrigins: heldExtras.playlistOrigins.filter((o) => playlists.some((p) => p.id === o.playlistId)) }),
    ...(heldExtras.followedArtists && { followedArtists: heldExtras.followedArtists }),
  };
  const listening = [...snapshot.listening].sort((a, b) => (a.month < b.month ? -1 : 1)).map(bucket);

  // What only this app has: in the settings while it fits, since those come back from the phone; else in its own field.
  const carried: Record<string, PrefValue> = { ...settings };
  const pc: PcPart = { ...(covers?.length && { covers }) };
  for (const [key, field, value] of [
    [PC_FILES_KEY, 'files', pcFiles],
    [PC_DJ_SETS_KEY, 'djSets', djSets],
  ] as const) {
    delete carried[key];
    if (!value) continue;
    const text = JSON.stringify(value);
    if (text.length <= MAX_CARRIED) carried[key] = { type: 'string', value: text, values: [] };
    else Object.assign(pc, { [field]: value });
  }

  const file: BackupFile = {
    app: APP_TAG,
    version: SCHEMA_VERSION,
    versionName,
    exportedAt: now.toISOString(),
    settings: carried,
    listening,
    library,
    origin: 'web',
    ...(held && { settingsCapturedAt: held.capturedAt }),
    ...(offlinePlaylists && { offlinePlaylists }),
    ...(nickname !== undefined && { listenTogether: { nickname } }),
    ...(Object.keys(pc).length > 0 && { pc }),
  };
  return {
    file,
    report: {
      songs: tracks.length,
      playlists: playlists.length,
      entries: entries.length,
      lyrics: lyricsVariants.length,
      matches: library.spotifyMatches.length,
      months: listening.length,
      webFilesLeftOut: pcFiles?.files.length ?? 0,
      entriesLeftOut,
      phoneSettings: held ? { capturedAt: held.capturedAt, versionName: held.versionName } : null,
    },
  };
}

/** Reads every store at one instant. */
export async function readSnapshot(): Promise<Snapshot> {
  const db = await openAudenDb();
  const tx = db.transaction(['track', 'playlist', 'playlist_entry', 'lyrics_variant', 'song_lyrics_pref', 'spotify_match', 'listening']);
  const [tracks, playlists, entries, lyricsVariants, lyricsPrefs, spotifyMatches, listening] = await Promise.all([
    tx.objectStore('track').getAll(),
    tx.objectStore('playlist').getAll(),
    tx.objectStore('playlist_entry').getAll(),
    tx.objectStore('lyrics_variant').getAll(),
    tx.objectStore('song_lyrics_pref').getAll(),
    tx.objectStore('spotify_match').getAll(),
    tx.objectStore('listening').getAll(),
  ]);
  await tx.done;
  return { tracks, playlists, entries, lyricsVariants, lyricsPrefs, spotifyMatches, listening };
}

/**
 * What would make the phone refuse or mangle the file, found before it is written: Room's restore enforces the
 * foreign keys and a unique file uri (a duplicate would silently replace the earlier row and strand its
 * entries). Empty when the file is sound.
 */
export function selfCheck(file: BackupFile): string[] {
  const problems: string[] = [];
  const lib = file.library;
  if (!lib) return problems;
  const songs = new Set(lib.tracks.map((t) => t.id));
  const lists = new Set(lib.playlists.map((p) => p.id));
  if (songs.size !== lib.tracks.length) problems.push('two songs share an id');
  if (lists.size !== lib.playlists.length) problems.push('two playlists share an id');
  const uris = lib.tracks.map((t) => t.localUri).filter((u): u is string => !!u);
  if (new Set(uris).size !== uris.length) problems.push('two songs name the same file');
  if (lib.entries.some((e) => !songs.has(e.trackId) || !lists.has(e.playlistId))) problems.push('a playlist entry points at nothing');
  if (lib.tracks.some((t) => !Number.isSafeInteger(t.id) || t.id < 1)) problems.push('a song has no usable id');
  return problems;
}
