import { MdContentCopy, MdDownload, SfVideo } from '@/components/icons/mobile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { drawCard, fitsOnCard, loadArt, passage } from '@/auden/lyrics/share';
import { loadSongAudio } from '@/auden/lyrics/storyAudio';
import { recordStory, shareTimeline } from '@/auden/lyrics/storyVideo';
import { artworkAtPixels } from '@/lib/artwork';
import { toast } from '@/state/toast';
import { usePlayer } from '@/state/player';
import { LyricsModal } from './LyricsModal';

/** The phone's "share lyrics": pick lines on the left, the card as it will be saved on the right. */
export function LyricsShareDialog({ lines, starts = [], ends = [], offsetMs = 0, onClose }: { lines: string[]; starts?: number[]; ends?: (number | null)[]; offsetMs?: number; onClose: () => void }) {
  const title = usePlayer((s) => s.nowPlaying?.title ?? '');
  const artist = usePlayer((s) => s.nowPlaying?.artist ?? '');
  const artworkUrl = usePlayer((s) => s.nowPlaying?.artworkUrl ?? null);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [art, setArt] = useState<ImageBitmap | null>(null);
  const [full, setFull] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const taken = useMemo(() => [...picked].reduce((n, i) => n + lines[i]!.length, 0), [picked, lines]);

  useEffect(() => {
    let gone = false;
    setArt(null);
    if (artworkUrl) void loadArt(artworkAtPixels(artworkUrl, 1080)).then((a) => !gone && setArt(a));
    return () => void (gone = true);
  }, [artworkUrl]);

  useEffect(() => {
    if (canvas.current && picked.size) drawCard(canvas.current, { lines: passage(lines, picked), title, artist, art });
  }, [lines, picked, title, artist, art]);

  const toggle = (i: number) => {
    const next = new Set(picked);
    const adding = !next.delete(i);
    if (adding && !fitsOnCard(taken, lines[i]!)) return setFull(true);
    if (adding) next.add(i);
    setFull(false);
    setPicked(next);
  };

  const png = () => new Promise<Blob | null>((done) => (canvas.current ? canvas.current.toBlob(done, 'image/png') : done(null)));
  const [progress, setProgress] = useState<number | null>(null);
  const recording = useRef<AbortController | null>(null);
  useEffect(() => () => recording.current?.abort(), []);
  const download = (blob: Blob, extension: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${`${title} - ${artist}`.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Auden'}.${extension}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const save = async () => {
    const blob = await png();
    if (blob) download(blob, 'png');
  };
  const video = async () => {
    const entries = passage(lines, picked);
    const order = [...picked].sort((a, b) => a - b);
    // Where each picked line sits in the passage, past the gap markers.
    const places = entries.flatMap((e, i) => (e === null ? [] : [i]));
    recording.current = new AbortController();
    setProgress(0);
    const signal = recording.current.signal;
    const timeline = shareTimeline(starts, picked, ends, offsetMs);
    const playing = usePlayer.getState();
    const track = playing.queue[playing.index]?.track;
    const audio = timeline && track ? await loadSongAudio(track, signal) : null;
    const made = await recordStory({ lines: entries, title, artist, art }, timeline, (line) => places[order.indexOf(line)]!, setProgress, signal, audio).catch(() => null);
    setProgress(null);
    if (made) {
      download(made.blob, made.extension);
      if (!made.sound) toast(translateUi('lyrics_share.video_silent'));
    }
    else if (!recording.current.signal.aborted) toast(translateUi('lyrics_share.video_failed'));
  };
  const copy = async () => {
    try {
      const blob = await png();
      if (!blob) return;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast(translateUi('lyrics_share.copied'));
    } catch {
      toast(translateUi('lyrics_share.copy_failed'));
    }
  };

  const pill = 'inline-flex items-center gap-1.5 rounded-pill px-3.5 py-1.5 type-callout-emphasized transition-colors disabled:opacity-40';
  return (
    <LyricsModal title={translateUi('lyrics_share.title')} label={translateUi('lyrics_share.title')} onClose={onClose} wide>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,240px)] gap-4">
        <ul className="flex max-h-[46vh] flex-col gap-1 slim-scroll overflow-y-auto pr-1">
          {lines.map((text, i) =>
            text.trim() ? (
              <li key={i}>
                <button
                  type="button"
                  aria-pressed={picked.has(i)}
                  onClick={() => toggle(i)}
                  className={`w-full rounded-[10px] px-3 py-1.5 text-left type-body transition-colors ${
                    picked.has(i) ? 'bg-key text-white' : 'text-secondary hover:bg-quinary hover:text-primary'
                  }`}
                >
                  {text}
                </button>
              </li>
            ) : null,
          )}
        </ul>
        <div className="flex min-h-0 flex-col items-center gap-3">
          {picked.size ? (
            <canvas ref={canvas} className="max-h-[38vh] max-w-full rounded-[14px] shadow-glass" aria-label={translateUi('lyrics_share.preview')} />
          ) : (
            <p className="grid min-h-40 place-items-center text-center type-callout text-secondary">{translateUi('lyrics_share.pick')}</p>
          )}
          <p className="type-callout text-secondary tabular-nums" aria-live="polite">
            {full ? translateUi('lyrics_share.limit') : `${taken}/250`}
          </p>
          <button type="button" className={`${pill} bg-quinary text-primary`} disabled={!picked.size || progress !== null} onClick={() => void video()}>
            <SfVideo size={15} /> {progress === null ? translateUi('lyrics_share.video') : translateUi('lyrics_share.recording', { percent: Math.round(progress * 100) })}
          </button>
          <div className="flex gap-2">
            <button type="button" className={`${pill} bg-key text-white`} disabled={!picked.size} onClick={() => void save()}>
              <MdDownload size={15} /> {translateUi('lyrics_share.save')}
            </button>
            <button type="button" className={`${pill} bg-quinary text-primary`} disabled={!picked.size} onClick={() => void copy()}>
              <MdContentCopy size={15} /> {translateUi('lyrics_share.copy')}
            </button>
          </div>
        </div>
      </div>
    </LyricsModal>
  );
}
