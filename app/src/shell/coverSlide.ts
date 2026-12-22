import { useState } from 'react';

/**
 * The covers as a row (the phone's SongRow): when the song changes, the outgoing sleeve leaves as the next
 * one comes in, from the side the queue moved to. [prev] is the sleeve on its way out, until [done].
 */
export function useCoverSlide(url: string | null, index: number): { prev: string | null; dir: 1 | -1; done: () => void } {
  const [state, setState] = useState<{ url: string | null; index: number; prev: string | null; dir: 1 | -1 }>({ url, index, prev: null, dir: 1 });
  // Adjusted while rendering, so the outgoing cover is never missing for a frame.
  if (url !== state.url || index !== state.index) {
    const changed = url !== state.url;
    setState({ url, index, prev: changed ? state.url : state.prev, dir: index < state.index ? -1 : 1 });
  }
  return { prev: state.prev, dir: state.dir, done: () => setState((s) => ({ ...s, prev: null })) };
}
