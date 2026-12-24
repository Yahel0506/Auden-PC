import type { BackupFile } from '@/auden/backup/format';
import { PROFILE_KEY } from '@/auden/backup/passthrough';

/**
 * Which room the listener's phone waits in, read once from a backup of it: how this computer meets a phone with no
 * account in common. Nothing else of the file is used or kept.
 */
export interface PhoneLink {
  /** The room frozen in the phone's profile (ProfileStore.accountRoom), which it goes to alone; null when it has none. */
  room: string | null;
  /** Else the name its local room is the hash of (ListenTogether.nickname; blank is "guest"). */
  name: string;
}

const KEY = 'auden:connect:phone';
/** Fired on `window` when the link changes. */
export const PHONE_LINK_EVENT = 'auden:phone-link';

const ROOM = /^[0-9a-f]{32}$/;

export function phoneLink(): PhoneLink | null {
  try {
    const link = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<PhoneLink> | null;
    if (!link || typeof link.name !== 'string') return null;
    return { name: link.name, room: typeof link.room === 'string' && ROOM.test(link.room) ? link.room : null };
  } catch {
    return null;
  }
}

function save(link: PhoneLink | null): void {
  if (link) localStorage.setItem(KEY, JSON.stringify(link));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(PHONE_LINK_EVENT));
}

/** What [file] says of its phone; null for one of a computer, or of a version that did not write it. */
export function linkOf(file: Pick<BackupFile, 'settings' | 'listenTogether' | 'origin'>): PhoneLink | null {
  if (file.origin === 'web') return null;
  let profile = null as { connectRoom?: unknown } | null;
  try {
    profile = JSON.parse(file.settings[PROFILE_KEY]?.value ?? 'null') as typeof profile;
  } catch {
    // Not a profile.
  }
  if (!profile && !file.listenTogether) return null;
  const room = profile?.connectRoom;
  return { room: typeof room === 'string' && ROOM.test(room) ? room : null, name: file.listenTogether?.nickname?.trim() ?? '' };
}

/** Links the phone [file] is of. False, changing nothing, when it does not say. */
export function linkPhone(file: Parameters<typeof linkOf>[0]): boolean {
  const link = linkOf(file);
  if (link) save(link);
  return link !== null;
}

export const unlinkPhone = (): void => save(null);
