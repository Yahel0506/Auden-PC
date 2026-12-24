import { openAudenDb } from '../db/schema';
import { LIKED_PLAYLIST_ID } from '../library/deviceLikes';
import { refreshCoverFor } from '../playlists/covers';

/** Set by a restore until the next start has tried its mosaics again. */
export const MOSAICS_PENDING = 'auden:backup:mosaics';

/** How long a restore waits for its mosaics: their pictures come from the network, and a list does without one. */
const MOSAICS_MS = 8000;

/** Draws the mosaic of every list without a cover: a backup carries none, being pictures of one device. Never fails. */
export async function drawMosaics(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((done) => (timer = setTimeout(done, MOSAICS_MS)));
  const draw = async () => {
    const bare = (await (await openAudenDb()).getAll('playlist')).filter((p) => !p.coverUrl && p.id !== LIKED_PLAYLIST_ID);
    await Promise.allSettled(bare.map((p) => refreshCoverFor(p.id)));
  };
  await Promise.race([draw().catch(() => undefined), late]);
  clearTimeout(timer);
}

/** The second try, at the start after a restore. */
export function finishMosaics(): void {
  if (!localStorage.getItem(MOSAICS_PENDING)) return;
  localStorage.removeItem(MOSAICS_PENDING);
  void drawMosaics();
}
