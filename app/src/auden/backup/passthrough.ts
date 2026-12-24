import type { BackupFile, FollowedArtist, PrefValue } from './format';

/**
 * The phone's settings, kept to hand back. The web has none of Android's preferences and never applies them,
 * but a restore on the phone REPLACES its whole preference file with whatever the backup says: a backup the web
 * writes with none would reset them. So the settings of the last Android backup imported are held here
 * (localStorage, the one place the web keeps small things) and written back unchanged on export.
 * NOTE: the phone's search history shares that preference file, so it lives here too.
 */
const KEY = 'auden:backup:androidSettings';
/** Where the phone's settings keep its Auden profile (ProfileStore.KEY). */
export const PROFILE_KEY = 'auden_profile';

export interface HeldSettings {
  settings: Record<string, PrefValue>;
  /** The `exportedAt` of the backup they came from: shown, so the listener knows how old the phone's settings are. */
  capturedAt: string;
  versionName: string;
}

export function readHeldSettings(): HeldSettings | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? 'null') as HeldSettings | null;
    return parsed && typeof parsed.settings === 'object' && parsed.settings ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Holds [file]'s settings verbatim (a BitChord file's included). Only called once the import has committed.
 * A file the web wrote carries settings that are older than the file: the date they were captured is its
 * `settingsCapturedAt`, not the day the web exported it, and the build that wrote them was the phone's, not
 * the web's. Taking `exportedAt` would tell the listener, and the next export, that they are newer than they are.
 */
export function holdSettings(file: Pick<BackupFile, 'settings' | 'exportedAt' | 'versionName' | 'origin' | 'settingsCapturedAt'>): void {
  try {
    if (Object.keys(file.settings).length === 0) return;
    const fromWeb = file.origin === 'web';
    // A computer's file with none of a phone's settings in it: what is held of the phone stays.
    if (fromWeb && !file.settingsCapturedAt) return;
    const before = readHeldSettings();
    localStorage.setItem(
      KEY,
      JSON.stringify({
        settings: file.settings,
        capturedAt: fromWeb ? (file.settingsCapturedAt ?? file.exportedAt) : file.exportedAt,
        versionName: fromWeb ? (before?.versionName ?? '') : file.versionName,
      } satisfies HeldSettings),
    );
  } catch {
    // A full store only costs the round trip of the phone's settings.
  }
}

export function forgetHeldSettings(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}

/**
 * The phone's on-device likes and playlists (`offlinePlaylists` in its backup), kept to hand back. A restore on the
 * phone REPLACES that whole store, so a file with only the PC's likes would wipe the phone's other device playlists,
 * its hidden account likes and any liked file. Held raw, like the settings; the PC updates only its "liked" list.
 * Null until a backup that carried them was imported: until then the PC must not write the field at all.
 */
const OFFLINE_KEY = 'auden:backup:androidOfflinePlaylists';

export interface HeldOffline {
  prefs: Record<string, PrefValue>;
  capturedAt: string;
  /** The songs it has downloaded were shown in Liked too, so one that is gone from there was unliked here. */
  downloadsShown?: boolean;
}

export function readHeldOffline(): HeldOffline | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(OFFLINE_KEY) ?? 'null') as HeldOffline | null;
    return parsed && typeof parsed.prefs === 'object' && parsed.prefs ? parsed : null;
  } catch {
    return null;
  }
}

export function holdOffline(prefs: Record<string, PrefValue>, capturedAt: string): void {
  try {
    localStorage.setItem(OFFLINE_KEY, JSON.stringify({ prefs, capturedAt, downloadsShown: true } satisfies HeldOffline));
  } catch {
    // A full store only costs the round trip of the phone's device playlists.
  }
}

export function forgetHeldOffline(): void {
  try {
    localStorage.removeItem(OFFLINE_KEY);
  } catch {
    // Nothing to forget.
  }
}

/**
 * What else the phone's backup carries that has no store here: the artists followed in Auden, where its imported
 * playlists came from and the Listen Together nickname. A file without one of them leaves the held one alone, as the
 * phone does with its own.
 */
const EXTRAS_KEY = 'auden:backup:androidExtras';

export interface HeldExtras {
  followedArtists?: FollowedArtist[];
  playlistOrigins?: Record<string, unknown>[];
  listenTogether?: { nickname: string };
}

export function readHeldExtras(): HeldExtras {
  try {
    const parsed = JSON.parse(localStorage.getItem(EXTRAS_KEY) ?? 'null') as HeldExtras | null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** The artists followed here, kept where the phone's are: one list, whichever side it was made on. */
export function setHeldFollowed(followedArtists: FollowedArtist[]): void {
  localStorage.setItem(EXTRAS_KEY, JSON.stringify({ ...readHeldExtras(), followedArtists } satisfies HeldExtras));
}

export function holdExtras(file: Pick<BackupFile, 'library' | 'listenTogether'>): void {
  const { followedArtists, playlistOrigins } = file.library ?? {};
  const { listenTogether } = file;
  if (!followedArtists && !playlistOrigins && !listenTogether) return;
  try {
    localStorage.setItem(
      EXTRAS_KEY,
      JSON.stringify({
        ...readHeldExtras(),
        ...(followedArtists && { followedArtists }),
        ...(playlistOrigins && { playlistOrigins }),
        ...(listenTogether && { listenTogether }),
      } satisfies HeldExtras),
    );
  } catch {
    // A full store only costs these on the round trip.
  }
}
