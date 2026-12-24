import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** The phone this computer is linked to: the only way the two meet, with or without accounts (docs/CONNECT_LINK.md). */
export interface PhoneLink {
  /** Made by the phone for this link: 64 hex digits. Whoever has it is this computer to the phone. */
  secret: string;
  /** The room where the phone plays with every computer linked to it. */
  room: string;
  phone: { id: string; name: string };
}

interface LinkState {
  link: PhoneLink | null;
  /** Whether the library is kept the same on both. */
  sync: boolean;
  setSync(on: boolean): void;
}

export const useLink = create<LinkState>()(
  persist((set) => ({ link: null as PhoneLink | null, sync: true, setSync: (sync) => set({ sync }) }), {
    name: 'auden:connect:link',
    partialize: ({ link, sync }) => ({ link, sync }),
  }),
);

/** How a computer being set up from the phone is getting on. */
export type Setup = { state: 'waiting' } | { state: 'receiving'; fraction: number } | { state: 'restoring' } | { state: 'done' } | { state: 'failed' };

export const useLinkStatus = create<{ phoneOnline: boolean; setup: Setup | null }>()(() => ({ phoneOnline: false, setup: null }));
