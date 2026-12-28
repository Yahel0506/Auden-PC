import { useMemo } from 'react';
import { SfPlaylistPlay } from '@/components/icons/mobile';
import { Artwork } from '@/components/music/Artwork';
import { useTopPicks } from '../useTopPicks';
import { useMixCoverStill } from './MixCover';

/**
 * A Top Pick's own cover at a row's size: the first frame of the scene its card moves, made of today's list. While it is
 * being drawn, or on a day the list is not made, [fallback] (the sleeve of the song that was playing) or the list's glyph.
 */
export function TopPickThumb({ kind, fallback, size = 24 }: { kind: string; fallback: string | null; size?: number }) {
  const { picks } = useTopPicks();
  const pick = useMemo(() => picks.find((p) => p.kind === kind) ?? null, [picks, kind]);
  const cover = useMixCoverStill(pick) ?? (pick ? null : fallback);
  return (
    <span className="grid place-items-center overflow-hidden rounded-[6px] bg-quinary text-secondary" style={{ width: size, height: size }} data-pick-thumb={kind}>
      {cover ? <Artwork src={cover} displayWidth={size} radius="6px" /> : <SfPlaylistPlay size={size * 0.7} />}
    </span>
  );
}
