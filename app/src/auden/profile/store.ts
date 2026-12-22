import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// The Auden profile (dev/auden/profile/AudenProfile.kt): who is listening as Auden knows them, not a YouTube account.
// The party id and Connect room stay as Auden Web computes them, so Connect behaves as on the web.

/** The longest name kept: what Listen Together caps a nickname to. */
export const MAX_NAME = 80;

export interface Profile {
  id: string;
  /** Empty while nothing was chosen: the interface shows its own placeholder. */
  name: string;
  nameIsDefault: boolean;
  /** A data URL picked on this computer, or an https address. Only the latter is sent to a party. */
  photo: string | null;
  createdAt: number;
}

interface ProfileState extends Profile {
  setName: (name: string) => void;
  setPhoto: (photo: string | null) => void;
}

export const useProfile = create<ProfileState>()(
  persist(
    (set) => ({
      id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`,
      name: '',
      nameIsDefault: true,
      photo: null,
      createdAt: Date.now(),
      setName: (value) => {
        const name = value.trim().slice(0, MAX_NAME);
        set({ name, nameIsDefault: !name });
      },
      setPhoto: (photo) => set({ photo }),
    }),
    { name: 'auden:profile' },
  ),
);

/** The name a party is told when one was chosen; null to keep the account's. */
export const partyName = (p: Pick<Profile, 'name' | 'nameIsDefault'>): string | null => (p.nameIsDefault || !p.name.trim() ? null : p.name);
/** The photo a party server may be sent: never a local picture. */
export const sharablePhoto = (p: Pick<Profile, 'photo'>): string | null => (p.photo?.startsWith('https://') ? p.photo : null);

/** A picked picture as a square JPEG data URL, small enough to keep in the browser's storage. */
export async function photoDataUrl(file: File, side = 256): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const cut = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - cut) / 2, (bitmap.height - cut) / 2, cut, cut, 0, 0, side, side);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.86);
}
