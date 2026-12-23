import { MdCheck, MdContentCopy, MdDownload } from '@/components/icons/mobile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { loadArt } from '@/auden/lyrics/share';
import { artworkAtPixels } from '@/lib/artwork';
import { LyricsModal } from '@/shell/LyricsModal';
import { toast } from '@/state/toast';
import { drawPoster, posterCovers, posterPlan } from '../poster';
import type { ReplayStoryPage } from '../rows';
import type { ReplaySummary } from '../summary';
import { labelText } from './text';

/** The phone's "Share my Replay" (ReplayShareSheet.kt): the picture as it will be saved, then save it or copy it. */
export function ReplayShareDialog({ summary, page, onClose }: { summary: ReplaySummary; /** The story card being shared; the whole summary when absent. */ page?: ReplayStoryPage; onClose: () => void }) {
  const plan = useMemo(() => posterPlan(summary, undefined, page), [summary, page]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'drawing' | 'ready' | 'failed'>('drawing');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        const urls = posterCovers(plan);
        const bitmaps = await Promise.all(urls.map((u) => loadArt(artworkAtPixels(u, 400))));
        if (gone || !canvas.current) return;
        drawPoster(canvas.current, plan, new Map(urls.map((u, i) => [u, bitmaps[i]!])));
        setState('ready');
      } catch {
        if (!gone) setState('failed');
      }
    })();
    return () => void (gone = true);
  }, [plan]);

  const png = () => new Promise<Blob | null>((done) => (canvas.current ? canvas.current.toBlob(done, 'image/png') : done(null)));
  const save = async () => {
    const blob = await png();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auden-replay-${page ? `${page.toLowerCase()}-` : ''}${labelText(summary).replace(/[\\/:*?"<>|\s]+/g, '-').toLowerCase()}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setSaved(true);
  };
  const copy = async () => {
    try {
      const blob = await png();
      if (!blob) return;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast(translateUi('replay.share_copied'));
    } catch {
      toast(translateUi('replay.share_copy_failed'));
    }
  };

  const pill = 'inline-flex items-center gap-1.5 rounded-pill px-3.5 py-1.5 type-callout-emphasized transition-colors disabled:opacity-40';
  const ready = state === 'ready';
  return (
    <LyricsModal title={translateUi('replay.share_button')} description={translateUi(page ? 'replay.share_card_description' : 'replay.share_description')} label={translateUi('replay.share_button')} onClose={onClose}>
      <div className="flex flex-col items-center gap-4">
        <div className="grid aspect-[9/16] h-[min(52vh,460px)] place-items-center overflow-hidden squircle-[18px] bg-quaternary shadow-glass">
          <canvas ref={canvas} aria-label={translateUi('replay.share_preview')} className={`size-full ${ready ? '' : 'hidden'}`} />
          {state === 'failed' && <p className="px-4 text-center type-callout text-secondary">{translateUi('replay.share_failed')}</p>}
        </div>
        <div className="flex gap-2">
          <button type="button" className={`${pill} bg-key text-white`} disabled={!ready || saved} onClick={() => void save()}>
            {saved ? <MdCheck size={15} /> : <MdDownload size={15} />} {translateUi(saved ? 'replay.share_saved' : 'replay.share_save')}
          </button>
          <button type="button" className={`${pill} bg-quinary text-primary`} disabled={!ready} onClick={() => void copy()}>
            <MdContentCopy size={15} /> {translateUi('replay.share_copy')}
          </button>
        </div>
      </div>
    </LyricsModal>
  );
}
