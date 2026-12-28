import { useEffect, useMemo, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { fitsOnCard, LyricsCard, SHARE_CARD_CHAR_BUDGET } from '@/auden/lyrics/share';
import { loadSongAudio } from '@/auden/lyrics/storyAudio';
import { recordStory, shareTimeline, songMsAt } from '@/auden/lyrics/storyVideo';
import { loadArt, shareFonts } from '@/auden/share/art';
import { pngOf, saveFile, ShareAlert, ShareCapsule, ShareOption, SharePreview } from '@/auden/share/ShareAlert';
import { LogoMark } from '@/components/icons/LogoMark';
import { MdContentCopy, MdCropSquare, MdDownload, MdImage, SfVideo } from '@/components/icons/mobile';
import { artworkAtPixels } from '@/lib/artwork';
import type { LyricLine } from '@/lyrics/model';
import { adjustedLyricsPositionMs } from '@/lyrics/settings';
import { getAudio, getPlayhead, usePlayer } from '@/state/player';
import { toast } from '@/state/toast';

/** The preview's scale: what is seen is a quarter of the picture's size, twice that on a sharp screen. */
const PREVIEW = 0.5;

/** Remembered across shares: someone who takes the mark off wants it off. */
const LOGO_KEY = 'auden:lyrics-card-logo';
const logoWanted = () => {
  try {
    return localStorage.getItem(LOGO_KEY) !== 'false';
  } catch {
    return true;
  }
};

/** A 9:16 frame, for the story's option. */
const StoryIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    <rect x="7" y="3" width="10" height="18" rx="2.6" />
  </svg>
);

/**
 * The phone's "share lyrics": pick lines on the left; on the right the card as it will be saved, its words on the song's own clock when it
 * is a video.
 */
export function LyricsShareDialog({ lines, offsetMs = 0, onClose }: { lines: LyricLine[]; offsetMs?: number; onClose: () => void }) {
  const title = usePlayer((s) => s.nowPlaying?.title ?? '');
  const artist = usePlayer((s) => s.nowPlaying?.artist ?? '');
  const artworkUrl = usePlayer((s) => s.nowPlaying?.artworkUrl ?? null);
  // It opens on the line being sung.
  const [picked, setPicked] = useState<ReadonlySet<number>>(() => {
    const at = adjustedLyricsPositionMs((getPlayhead()?.sec ?? getAudio()?.currentTime ?? 0) * 1000, offsetMs);
    const now = lines.findLastIndex((l) => l.timeMs > 0 && l.timeMs <= at && !!l.text.trim());
    return new Set(now < 0 ? [] : [now]);
  });
  const [full, setFull] = useState(false);
  const [art, setArt] = useState<ImageBitmap | null | undefined>(undefined);
  const [story, setStory] = useState(true);
  const [logo, setLogo] = useState(logoWanted);
  const [asVideo, setAsVideo] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState<'saved' | 'copied' | null>(null);
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const recording = useRef<AbortController | null>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' });
    return () => recording.current?.abort();
  }, []);

  const taken = useMemo(() => [...picked].reduce((n, i) => n + lines[i]!.text.length, 0), [picked, lines]);
  const timeline = useMemo(() => shareTimeline(lines.map((l) => l.timeMs), picked, lines.map((l) => l.sungUntilMs), offsetMs), [lines, picked, offsetMs]);
  // Lyrics with no timing have nothing to move by.
  const timed = lines.some((l) => l.timeMs > 0);
  const isVideo = asVideo && timed;

  useEffect(() => {
    let gone = false;
    setArt(undefined);
    void Promise.all([artworkUrl ? loadArt(artworkAtPixels(artworkUrl, 1080)) : null, shareFonts()]).then(([loaded]) => !gone && setArt(loaded));
    return () => void (gone = true);
  }, [artworkUrl]);

  const card = useMemo(
    () => (art === undefined || !picked.size ? null : new LyricsCard({ lines, picked, title, artist, art, story, logo })),
    [lines, picked, title, artist, art, story, logo],
  );

  useEffect(() => {
    const c = canvas.current?.getContext('2d');
    if (!card || !c) return;
    c.setTransform(PREVIEW, 0, 0, PREVIEW, 0, 0);
    if (!isVideo || !timeline || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      card.draw(c, null);
      return;
    }
    let frame = 0;
    const from = performance.now();
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // At the video's own rate.
      if (now - last < 1000 / 31) return;
      last = now;
      card.draw(c, songMsAt(timeline, (now - from) % (timeline.durationMs + 900), offsetMs));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [card, isVideo, timeline, offsetMs]);

  /** Anything else about the picture: what was saved is no longer what is shown. */
  const change = (apply: () => void) => () => {
    setDone(null);
    setFailed(false);
    apply();
  };
  const toggle = (i: number) => {
    const next = new Set(picked);
    const adding = !next.delete(i);
    if (adding && !fitsOnCard(taken, lines[i]!.text)) return setFull(true);
    if (adding) next.add(i);
    setFull(false);
    setPicked(next);
  };

  /** The still picture, every line lit. */
  const png = async () => {
    if (!card) return null;
    const still = document.createElement('canvas');
    still.width = card.width;
    still.height = card.height;
    card.draw(still.getContext('2d')!, null);
    return pngOf(still);
  };
  const video = async () => {
    if (!card) return null;
    recording.current = new AbortController();
    const { signal } = recording.current;
    setProgress(0);
    const playing = usePlayer.getState();
    const track = playing.queue[playing.index]?.track;
    const audio = timeline && track ? await loadSongAudio(track, signal) : null;
    const made = await recordStory(card, timeline, offsetMs, setProgress, signal, audio).catch(() => null);
    if (signal.aborted) return undefined;
    setProgress(null);
    if (made && !made.sound) toast(translateUi('lyrics_share.video_silent'));
    return made;
  };
  const save = async () => {
    setDone(null);
    setFailed(false);
    const made = isVideo ? await video() : await png().then((blob) => blob && { blob, extension: 'png' });
    if (made === undefined) return;
    if (!made) return setFailed(true);
    saveFile(made.blob, `${`${title} - ${artist}`.trim() || 'Auden'}.${made.extension}`);
    setDone('saved');
  };
  const copy = async () => {
    try {
      const blob = await png();
      if (!blob) throw new Error('no picture');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setDone('copied');
    } catch {
      toast(translateUi('lyrics_share.copy_failed'));
    }
  };

  const working = progress !== null;
  return (
    <ShareAlert
      title={translateUi('lyrics_share.title')}
      onClose={onClose}
      aside={
        <div className="flex min-h-0 flex-col pb-4 ps-4">
          <p className="flex shrink-0 justify-between gap-3 px-3 pb-2 type-callout text-secondary" aria-live="polite">
            <span>{translateUi(full ? 'lyrics_share.limit' : 'lyrics_share.pick')}</span>
            <span className="tabular-nums">{taken}/{SHARE_CARD_CHAR_BUDGET}</span>
          </p>
          <ul ref={list} className="flex min-h-0 flex-1 flex-col gap-0.5 slim-scroll overflow-y-auto pe-1">
            {lines.map(({ text }, i) =>
              text.trim() ? (
                <li key={i}>
                  <button
                    type="button"
                    aria-pressed={picked.has(i)}
                    disabled={working}
                    onClick={change(() => toggle(i))}
                    className={`w-full rounded-[12px] px-3 py-1.5 text-start type-[600_15px/20px] transition-colors duration-150 ${
                      picked.has(i) ? 'bg-current/14 text-primary' : 'text-secondary enabled:hover:bg-current/7 enabled:hover:text-primary'
                    }`}
                  >
                    {text}
                  </button>
                </li>
              ) : null,
            )}
          </ul>
        </div>
      }
      options={
        <div className="flex shrink-0 flex-col gap-2">
          <div className="flex">
            <ShareOption
              icon={isVideo ? <SfVideo size={20} /> : <MdImage size={21} />}
              label={translateUi(isVideo ? 'lyrics_share.kind_video' : 'lyrics_share.kind_image')}
              disabled={!timed || working}
              onClick={change(() => setAsVideo(!asVideo))}
            />
            <ShareOption
              icon={story ? <StoryIcon /> : <MdCropSquare size={21} />}
              label={translateUi(story ? 'lyrics_share.shape_story' : 'lyrics_share.shape_card')}
              disabled={working}
              onClick={change(() => setStory(!story))}
            />
            <ShareOption
              icon={<LogoMark size={20} />}
              label={translateUi('lyrics_share.logo')}
              lit={logo}
              checked={logo}
              disabled={working}
              onClick={change(() => {
                setLogo(!logo);
                try {
                  localStorage.setItem(LOGO_KEY, String(!logo));
                } catch {
                  // Storage unavailable: this share alone.
                }
              })}
            />
          </div>
          {failed && <p className="text-center type-callout text-destructive">{translateUi(isVideo ? 'lyrics_share.video_failed' : 'replay.share_failed')}</p>}
        </div>
      }
      actions={
        <>
          <ShareCapsule
            primary
            label={translateUi('pc.save')}
            icon={<MdDownload size={18} />}
            disabled={!card}
            progress={progress}
            done={done === 'saved' ? translateUi('replay.share_saved') : null}
            onClick={() => void save()}
          />
          <ShareCapsule
            label={translateUi('lyrics_share.copy')}
            icon={<MdContentCopy size={16} />}
            // A clipboard takes no video.
            disabled={!card || isVideo || working}
            done={done === 'copied' ? translateUi('lyrics_share.copied') : null}
            onClick={() => void copy()}
          />
        </>
      }
    >
      {picked.size ? (
        <SharePreview ratio={card ? card.width / card.height : 9 / 16} state={card ? 'ready' : 'drawing'} failed="">
          {card && <canvas ref={canvas} width={card.width * PREVIEW} height={Math.round(card.height * PREVIEW)} aria-label={translateUi('lyrics_share.preview')} className="size-full" />}
        </SharePreview>
      ) : (
        // The picture's place, until there is one.
        <SharePreview ratio={story ? 9 / 16 : 1.2} state="ready" failed="">
          <LogoMark size={44} className="opacity-14" />
        </SharePreview>
      )}
    </ShareAlert>
  );
}
