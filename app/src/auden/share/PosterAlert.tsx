import { useEffect, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { MdContentCopy, MdDownload } from '@/components/icons/mobile';
import { SHARE_H, SHARE_W, shareFonts } from './art';
import { pngOf, saveFile, ShareAlert, ShareCapsule, SharePreview } from './ShareAlert';

/** A 9:16 picture of the listener's figures: as it will be saved, then save it or copy it. */
export function PosterAlert({ title, name, draw, dark, onClose }: {
  title: string;
  /** The file it is saved as, without its extension. */
  name: string;
  /** Draws it on the canvas, once: what it is of does not change while this is up. */
  draw: (canvas: HTMLCanvasElement) => Promise<void>;
  dark?: boolean;
  onClose: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'drawing' | 'ready' | 'failed'>('drawing');
  const [done, setDone] = useState<'saved' | 'copied' | null>(null);
  const [first] = useState(() => draw);

  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        // Drawn aside, so that what is seen is only ever the whole of it.
        const made = document.createElement('canvas');
        await shareFonts();
        await first(made);
        if (gone || !canvas.current) return;
        canvas.current.width = made.width;
        canvas.current.height = made.height;
        canvas.current.getContext('2d')?.drawImage(made, 0, 0);
        setState('ready');
      } catch (error) {
        console.warn('Could not draw the picture', error);
        if (!gone) setState('failed');
      }
    })();
    return () => void (gone = true);
  }, [first]);

  const save = async () => {
    const blob = await pngOf(canvas.current);
    if (!blob) return;
    saveFile(blob, `${name}.png`);
    setDone('saved');
  };
  const copy = async () => {
    const blob = await pngOf(canvas.current);
    try {
      if (!blob) throw new Error('no picture');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setDone('copied');
    } catch {
      setState('failed');
    }
  };

  const ready = state === 'ready';
  return (
    <ShareAlert
      title={title}
      dark={dark}
      onClose={onClose}
      actions={
        <>
          <ShareCapsule primary label={translateUi('replay.share_save')} icon={<MdDownload size={18} />} disabled={!ready} done={done === 'saved' ? translateUi('replay.share_saved') : null} onClick={() => void save()} />
          <ShareCapsule label={translateUi('replay.share_copy')} icon={<MdContentCopy size={16} />} disabled={!ready} done={done === 'copied' ? translateUi('replay.share_copied') : null} onClick={() => void copy()} />
        </>
      }
    >
      <SharePreview ratio={SHARE_W / SHARE_H} state={state} failed={translateUi('replay.share_failed')}>
        <canvas ref={canvas} aria-label={translateUi('replay.share_preview')} className={`size-full transition-opacity duration-300 ${ready ? '' : 'opacity-0'}`} />
      </SharePreview>
    </ShareAlert>
  );
}
