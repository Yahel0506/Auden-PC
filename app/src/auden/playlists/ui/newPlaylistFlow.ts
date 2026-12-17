import { create } from 'zustand';

/** Whether the "New playlist" flow is on screen. The sidebar's "+" and the Playlists tab's button both open it. */
interface NewPlaylistFlow {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

export const useNewPlaylistFlow = create<NewPlaylistFlow>()((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
}));

/** The playlist id a Spotify link or URI points at (`open.spotify.com/playlist/<id>`, `spotify:playlist:<id>`), or null. */
export function spotifyPlaylistIdOf(text: string): string | null {
  const t = text.trim();
  const url = /open\.spotify\.com\/(?:intl-[a-z]+\/)?playlist\/([A-Za-z0-9]{22})/.exec(t);
  if (url) return url[1]!;
  const uri = /^spotify:playlist:([A-Za-z0-9]{22})$/.exec(t);
  return uri ? uri[1]! : null;
}

/**
 * The page id a pasted YouTube Music (or YouTube) link points at: `list=` playlists, `/browse/` albums, or a bare
 * playlist id. Null when the text is none of them. A playlist's id gets the "VL" prefix the browse page uses.
 */
export function youTubeMusicLinkBrowseId(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const list = /[?&]list=([A-Za-z0-9_-]{10,})/.exec(t);
  if (list) return list[1]!.startsWith('VL') ? list[1]! : `VL${list[1]}`;
  const browse = /\/browse\/(MPRE[A-Za-z0-9_-]+|VL[A-Za-z0-9_-]+)/.exec(t);
  if (browse) return browse[1]!;
  if (/^(PL|OLAK5uy_|RDCLAK|UU|LL)[A-Za-z0-9_-]{8,}$/.test(t)) return `VL${t}`;
  if (/^(VL|MPREb_)[A-Za-z0-9_-]{8,}$/.test(t)) return t;
  return null;
}
