import { create } from 'zustand';

/**
 * How Automix goes from one song to the next (the phone's MixChoice.kt, same names in a backup): what the listener asks
 * for, and what a planned transition turned out to be. As a request, one a pair of songs can't take is answered as AUTO.
 */
export const MIX_CHOICES = ['AUTO', 'LOOP', 'BLEND', 'FILTER', 'BASS', 'ECHO', 'CROSSFADE', 'NONE'] as const;
export type MixChoice = (typeof MIX_CHOICES)[number];

/** A choice made for one pair of songs only. */
export interface PairMix {
  outgoing: string;
  incoming: string;
  choice: MixChoice;
}

const KEY = 'auden:automix-transition';

function load(): MixChoice {
  try {
    const stored = localStorage.getItem(KEY);
    return MIX_CHOICES.find((c) => c === stored) ?? 'AUTO';
  } catch {
    return 'AUTO';
  }
}

interface MixChoiceState {
  /** The transition for every pair (Settings, Playback). */
  transition: MixChoice;
  /** The one asked for just the next pair, from the Automix overview; gone with the session. */
  pair: PairMix | null;
  /** The Automix overview is up: the loop mix is planned even if another one was asked for, to know whether it can be. */
  viewOpen: boolean;
  setTransition: (transition: MixChoice) => void;
  setPair: (pair: PairMix | null) => void;
}

export const useMixChoice = create<MixChoiceState>((set) => ({
  transition: load(),
  pair: null,
  viewOpen: false,
  setTransition: (transition) => {
    // A new rule for every pair takes the place of the one made for this pair.
    set({ transition, pair: null });
    try {
      localStorage.setItem(KEY, transition);
    } catch {
      // storage full or unavailable: the setting holds for this session
    }
  },
  setPair: (pair) => set({ pair }),
}));

/** What was asked for between these two songs. */
export function mixChoiceFor(outgoing: string, incoming: string, s: Pick<MixChoiceState, 'transition' | 'pair'> = useMixChoice.getState()): MixChoice {
  return s.pair && s.pair.outgoing === outgoing && s.pair.incoming === incoming ? s.pair.choice : s.transition;
}
