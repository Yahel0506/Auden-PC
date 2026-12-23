import { useEffect, useState } from 'react';
import { loadArt } from '@/auden/lyrics/share';
import { artworkAtPixels } from '@/lib/artwork';
import { coverPixels, paletteOf } from '../../poster';
import { storyArtwork, type ReplayStoryPage } from '../../rows';
import type { ReplaySummary } from '../../summary';

/**
 * The colours each card is washed in, taken from its own cover as the phone does. Read once per card when the story
 * opens (a small cover, 32x32 pixels); a card whose cover cannot be read has none and keeps its fixed hue.
 */
export function useStoryPalettes(summary: ReplaySummary, pages: readonly ReplayStoryPage[]): Partial<Record<ReplayStoryPage, string[]>> {
  const [palettes, setPalettes] = useState<Partial<Record<ReplayStoryPage, string[]>>>({});
  useEffect(() => {
    if (typeof createImageBitmap !== 'function') return;
    let gone = false;
    void (async () => {
      const found: Partial<Record<ReplayStoryPage, string[]>> = {};
      const cache = new Map<string, string[] | null>();
      for (const page of pages) {
        const url = storyArtwork(summary, page);
        if (!url) continue;
        if (!cache.has(url)) {
          const art = await loadArt(artworkAtPixels(url, 64));
          const pixels = art ? coverPixels(art) : null;
          art?.close();
          cache.set(url, pixels ? paletteOf(pixels) : null);
        }
        const colors = cache.get(url);
        if (colors) found[page] = colors;
      }
      if (!gone) setPalettes(found);
    })();
    return () => void (gone = true);
  }, [summary, pages]);
  return palettes;
}
