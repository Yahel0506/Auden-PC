import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceId } from '@/party/listenTogether';
import type { DeviceKeys } from './crypto';
import { membersOf, type Member, type Net } from './network';

/** The one phone a computer could be linked to before the network (Desktop 0.1.0). */
export interface PhoneLink {
  secret: string;
  room: string;
  phone: { id: string; name: string };
}

interface LinkState {
  /** The devices that meet, with or without accounts, and the room they play in (network.ts). Null until there is one to meet. */
  net: Net | null;
  /** This device's own, made once and in no backup. */
  keys: DeviceKeys | null;
  /** The secret made when linking with a code, 64 hex digits, by device; with the others it is worked out from the keys. */
  secrets: Record<string, string>;
  /** The name each device from before the network last gave itself: only a new one counts as renaming it. */
  said: Record<string, string>;
  /** From Desktop 0.1.0, until it is made into a network. */
  link: PhoneLink | null;
  /** Whether the library is kept the same on this device and the others. */
  sync: boolean;
  setSync(on: boolean): void;
}

const NONE = { net: null, keys: null, secrets: {}, said: {}, link: null } satisfies Partial<LinkState>;

export const useLink = create<LinkState>()(
  persist((set) => ({ ...(NONE as Pick<LinkState, keyof typeof NONE>), sync: true, setSync: (sync: boolean) => set({ sync }) }), {
    name: 'auden:connect:link',
    partialize: ({ net, keys, secrets, said, link, sync }) => ({ net, keys, secrets, said, link, sync }),
  }),
);

/** Leaves nothing of the network here: its devices, its secrets, its room, and who this device was in it. */
export const forgetAll = (): void => void useLink.setState(NONE as Partial<LinkState>);

export const isLinked = (s: LinkState = useLink.getState()): boolean => s.link !== null || membersOf(s.net).some((m) => m.id !== deviceId());

/** How a computer being set up from the phone is getting on. */
export type Setup = { state: 'waiting' } | { state: 'receiving'; fraction: number } | { state: 'restoring' } | { state: 'done' } | { state: 'failed' };

/** Who can be reached right now, by their own channel, and the setup under way. */
export const useLinkStatus = create<{ online: readonly string[]; setup: Setup | null }>()(() => ({ online: [], setup: null }));

/** The devices of the network, this one first. */
export function useMembers(): Member[] {
  const net = useLink((s) => s.net);
  return useMemo(() => {
    const me = deviceId();
    return membersOf(net).sort((a, b) => Number(b.id === me) - Number(a.id === me) || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  }, [net]);
}

/** What the network calls a device; null for one that isn't of it. */
export const useNetworkName = (id: string | null): string | null => useLink((s) => (id && s.net?.dev.find((m) => m.id === id && m.in)?.name) || null);
