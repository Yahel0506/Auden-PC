import { CoverPlaceholder } from '@/components/music/CoverPlaceholder';
import { prefersReducedMotion } from '@/lib/reduceMotion';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { MdFullscreen, MdFullscreenExit, MdKeyboardArrowDown } from '@/components/icons/mobile';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import {
  BackwardIcon,
  ForwardIcon,
  LyricsActiveIcon,
  LyricsIcon,
  PlayPauseIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  UpNextIcon,
} from '@/components/icons/Transport';
import { ExplicitBadge } from '@/components/music/ExplicitBadge';
import { PillLoader } from '@/components/PillLoader';
import { FavoriteButton } from '@/components/music/FavoriteButton';
import { TrackMenu } from '@/components/music/TrackMenu';
import { albumHref } from '@/components/music/links';
import { MotionArtwork } from '@/components/music/MotionArtwork';
import { VideoSurface } from '@/components/music/VideoSurface';
import { useTrackMotion } from '@/data/apple/motionArt';
import { highestArtwork, sizedArtwork } from '@/lib/artwork';
import { useDownloads } from '@/playback/downloadedStore';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { desktop } from '@/desktop';
import { useHasVideo } from '@/state/video';
import { useLyrics } from '@/lyrics/useLyrics';
import { Credits, PageLink, pageLink } from './Lcd';
import { LyricsPanel, preloadLyricFont } from './LyricsPanel';
import { DjCaption } from '@/auden/dj/ui/DjCaption';
import { DjButton } from '@/auden/dj/ui/DjMenu';
import { DjMeshBackdrop } from '@/auden/dj/ui/DjMeshBackdrop';
import { DJ_SCRIM, DjScreen } from '@/auden/dj/ui/DjScreen';
import { DJ_MESH_PACE, MESH_CYCLE_MS } from '@/auden/dj/ui/djScreen';
import { useDj } from '@/auden/dj/session';
import { useDjMeshColors, useDjScreen } from '@/auden/dj/ui/useDjScreen';
import { useCoverSlide } from './coverSlide';
import { useCoverSwipe } from './coverSwipe';
import { MeshBackdrop } from './MeshBackdrop';
import { albumPageFor } from './nowPlayingLinks';
import { UpNext } from './UpNext';
import { MixWindowHighlight, NerdStats } from './NerdStats';
import { QualityBadge } from './QualityBadge';
import { useScrubber } from './useScrubber';
import { VersionLoadingSheen, useVersionSwitching } from './VersionSheen';
import { VideoQuality } from './VideoQuality';
import { fadeForVolume, VOLUME_LEAVE_GRACE_MS, VolumeControl } from './VolumeControl';
import { DevicePicker } from '@/auden/connect/ui/DevicePicker';

/**
 * Full screen, backed by the OS window when running in the desktop app (so it
 * remembers and restores the exact windowed bounds) and by the browser
 * otherwise. Returns the current state and a toggle.
 */
function useWindowFullScreen(open: boolean): { maximized: boolean; fullscreen: boolean; toggle: () => void } {
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(() =>
    desktop?.window ? false : document.fullscreenElement !== null,
  );
  const entered = useRef(false);
  useEffect(() => {
    if (!desktop?.window) return;
    let cancelled = false;
    void desktop.window.state().then((s) => {
      if (cancelled) return;
      setMaximized(s.maximized);
      setFullscreen(s.fullscreen);
    });
    const off = desktop.window.onStateChange?.((s) => {
      setMaximized(s.maximized);
      setFullscreen(s.fullscreen);
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (desktop?.window) return;
    const onChange = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggle = useCallback(() => {
    if (desktop?.window) {
      if (!fullscreen) entered.current = true;
      void desktop.window.setFullScreen(!fullscreen);
    } else if (fullscreen) {
      void document.exitFullscreen();
    } else {
      void document.documentElement.requestFullscreen().then(() => (entered.current = true), () => undefined);
    }
  }, [fullscreen]);
  // Exit OS full screen when the now-playing view closes or unmounts.
  useEffect(() => {
    if (open) return;
    if (desktop?.window && entered.current) void desktop.window.setFullScreen(false);
    else if (!desktop?.window && document.fullscreenElement) void document.exitFullscreen();
  }, [open]);
  useEffect(() => {
    return () => {
      if (desktop?.window && entered.current) void desktop.window.setFullScreen(false);
      else if (!desktop?.window && document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);
  // Escape reverts to the windowed position in the desktop app.
  useEffect(() => {
    if (!desktop?.window) return;
    const win = desktop.window;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !entered.current) return;
      void win.setFullScreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return { maximized, fullscreen, toggle };
}

/** The seek line under the track's names: thicker on hover, with the times beneath its ends. */
function Scrubber({ paused = false }: { paused?: boolean }) {
  const { bar, elapsed, remaining, mixLabel, dragging, handlers } = useScrubber(paused);
  const { sheenVisible } = useVersionSwitching();
  return (
    <div className="group/scrub" data-dragging={dragging || undefined}>
      {/* A taller hit area than the line it carries. */}
      <div className="group/hit flex h-4 cursor-pointer touch-none items-center" {...handlers}>
        <div
          className="relative h-1 flex-1 overflow-hidden rounded-pill bg-quaternary transition-[height] duration-120 ease-in group-hover/hit:h-2 group-data-dragging/scrub:h-2"
          aria-hidden="true"
        >
          <MixWindowHighlight />
          <div
            className={`size-full transition-opacity duration-[450ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
              sheenVisible ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <div
              ref={bar}
              className="relative size-full origin-left [transform:scaleX(0)] bg-secondary transition-[background-color] duration-120 ease-in group-hover/hit:bg-primary group-data-dragging/scrub:bg-primary"
            />
          </div>
          <VersionLoadingSheen visible={sheenVisible} />
        </div>
      </div>
      <div className="relative mt-0.5 flex justify-between type-[500_11px/14px] tabular-nums text-tertiary">
        <span ref={elapsed} />
        {/* The phone's badge between the timestamps: Lossless, Hi-Res Lossless, High quality, Upgrading quality. */}
        <span className="pointer-events-none absolute inset-x-0 flex justify-center">
          <QualityBadge />
        </span>
        <span
          ref={mixLabel}
          role="button"
          tabIndex={-1}
          onClick={(e) => {
            if (!usePlayer.getState().mixing) return;
            e.stopPropagation();
            useUi.getState().setAutomixOverviewOpen(true);
          }}
          className="pointer-events-none absolute inset-x-0 text-center text-secondary opacity-0 data-active:pointer-events-auto data-active:cursor-pointer"
          data-active={usePlayer((s) => s.mixing) || undefined}
          aria-hidden="true"
        >
          {translateUi('ui.mixing')}
        </span>
        <span ref={remaining} />
      </div>
    </div>
  );
}

const transportButton =
  'grid place-items-center rounded-full transition-[background-color,scale] duration-100 ease-in enabled:hover:bg-quinary enabled:active:scale-90 disabled:opacity-40';
// Shuffle and repeat, when on: full white on the mesh, where red would clash.
const toggle = `${transportButton} size-9 text-tertiary aria-pressed:text-primary`;
const skip = `${transportButton} size-12 text-primary`;

/** Shuffle, previous, play/pause, next, repeat. No volume: the pill keeps that. */
function Transport() {
  const hasTrack = usePlayer((s) => s.nowPlaying !== null);
  const playing = usePlayer((s) => s.status === 'playing');
  const statusLoading = usePlayer((s) => s.status === 'loading' || s.status === 'buffering');
  const { switching } = useVersionSwitching();
  const loading = statusLoading || switching;
  const hasNext = usePlayer((s) => s.index + 1 < s.queue.length || s.repeat !== 'off' || (s.autoplay && s.index >= 0));
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  // With Up Next open its pills are the shuffle and repeat, as on the phone: these two step aside, keeping their room.
  const inQueue = useUi((s) => s.fullScreenPanel === 'queue');
  const prevPulse = usePlayer((s) => s.prevPulse);
  const nextPulse = usePlayer((s) => s.nextPulse);
  const [shufflePulse, setShufflePulse] = useState(0);
  const [repeatPulse, setRepeatPulse] = useState(0);
  const { togglePlay, next, previous, toggleShuffle, cycleRepeat } = usePlayer.getState();

  return (
    <div className="flex h-13 w-full items-center justify-between">
      <button
        className={`${toggle}${inQueue ? ' invisible' : ''}`}
        aria-label={translateUi('ui.shuffle')}
        aria-pressed={shuffle}
        onClick={() => (setShufflePulse((n) => n + 1), toggleShuffle())}
      >
        <ShuffleIcon size={24} pulse={shufflePulse} />
      </button>
      <button
        className={skip}
        disabled={!hasTrack}
        aria-label={translateUi('ui.previous')}
        onClick={previous}
      >
        <BackwardIcon size={40} pulse={prevPulse} />
      </button>
      <button
        className={`${transportButton} size-14 text-primary`}
        disabled={!hasTrack}
        aria-label={loading ? translateUi('ui.loading') : playing ? translateUi('ui.pause') : translateUi('ui.play')}
        onClick={togglePlay}
      >
        {loading ? <PillLoader size={30} /> : <PlayPauseIcon playing={playing} size={48} />}
      </button>
      <button
        className={skip}
        disabled={!hasTrack || !hasNext}
        aria-label={translateUi('ui.next')}
        onClick={next}
      >
        <ForwardIcon size={40} pulse={nextPulse} />
      </button>
      <button
        className={`${toggle}${inQueue ? ' invisible' : ''}`}
        aria-label={repeat === 'one' ? translateUi('ui.repeat_one') : repeat === 'all' ? translateUi('ui.repeat_all') : translateUi('ui.repeat')}
        aria-pressed={repeat !== 'off'}
        onClick={() => (setRepeatPulse((n) => n + 1), cycleRepeat())}
      >
        {repeat === 'one' ? <RepeatOneIcon size={24} pulse={repeatPulse} /> : <RepeatIcon size={24} pulse={repeatPulse} />}
      </button>
    </div>
  );
}

// Close, browser full screen, the column toggles and the speaker, in the corners.
const chromeButton =
  'grid size-8 place-items-center rounded-full text-secondary transition-[background-color,color] duration-100 ease-in hover:bg-quinary hover:text-primary';
const chrome = `absolute z-1 ${chromeButton}`;
const artworkLayer = 'absolute inset-0 size-full rounded-inherit object-cover opacity-0 transition-opacity duration-300 ease-in';

/** How long the pointer can rest before a playing music video hides its controls. */
const IDLE_MS = 3000;

/** Measures the floating player pill so the lightweight backdrop bubble matches its exact stadium-pill corners. */
function getPillClipPath(): string {
  const pill = document.querySelector<HTMLElement>('[data-player-pill]');
  if (!pill) return 'inset(calc(100% - 76px) 20px 20px 20px round 28px)';
  const r = pill.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return 'inset(calc(100% - 76px) 20px 20px 20px round 28px)';
  const top = Math.max(0, r.top);
  const right = Math.max(0, window.innerWidth - r.right);
  const bottom = Math.max(0, window.innerHeight - r.bottom);
  const left = Math.max(0, r.left);
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${Math.round(r.height / 2)}px)`;
}

const OPEN_CLIP = 'inset(0px 0px 0px 0px round 0px)';

/** Computes the FLIP transform placing the cover directly over the pill thumbnail. */
function artFlipTransform(slot: HTMLElement | null, isPlaying: boolean): string | null {
  if (!slot) return null;
  const pillArt = document.querySelector<HTMLElement>('[data-pill-artwork]');
  if (!pillArt) return null;
  const from = pillArt.getBoundingClientRect();
  const to = slot.getBoundingClientRect();
  if (from.width === 0 || from.height === 0 || to.width === 0 || to.height === 0) return null;
  const scale = isPlaying ? 1 : 0.92;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const sx = from.width / (to.width * scale);
  const sy = from.height / (to.height * scale);
  return `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
}

const IDENTITY_TRANSFORM = 'translate3d(0px, 0px, 0px) scale(1, 1)';

const cachedEasings = new Map<string, string>();
function readEasing(varName: string, fallback: string): string {
  let value = cachedEasings.get(varName);
  if (value !== undefined) return value;
  value = getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || fallback;
  cachedEasings.set(varName, value);
  return value;
}

function runAnim(
  el: HTMLElement,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
  fallbackEasing = 'cubic-bezier(0.22, 1, 0.36, 1)',
): Animation | null {
  if (typeof el.animate !== 'function') return null;
  try {
    return el.animate(keyframes, options);
  } catch {
    return el.animate(keyframes, { ...options, easing: fallbackEasing });
  }
}

function readMorphState(root: HTMLElement, artFly: HTMLElement | null, fallbackClip: string) {
  const csRoot = getComputedStyle(root);
  const clip =
    csRoot.clipPath && csRoot.clipPath !== 'none' && csRoot.clipPath !== 'inset(0px)' ? csRoot.clipPath : fallbackClip;
  const parsedOpacity = Number.parseFloat(csRoot.opacity);
  const opacity = Number.isFinite(parsedOpacity) ? parsedOpacity : 1;
  const transform = csRoot.transform && csRoot.transform !== 'none' ? csRoot.transform : IDENTITY_TRANSFORM;
  const borderRadius = csRoot.borderRadius && csRoot.borderRadius !== '0px' ? csRoot.borderRadius : '0px';
  const csArt = artFly ? getComputedStyle(artFly).transform : null;
  const art = csArt && csArt !== 'none' ? csArt : IDENTITY_TRANSFORM;
  return { clip, opacity, transform, borderRadius, art };
}

function LyricsPrewarmer() {
  useLyrics();
  useEffect(() => {
    void preloadLyricFont();
  }, []);
  return null;
}

function DeferredMotionArtwork({
  videoId,
  title,
  artist,
  album,
  playing,
}: {
  videoId: string | undefined;
  title: string | undefined;
  artist: string | undefined;
  album: string | undefined;
  playing: boolean;
}) {
  const motion = useTrackMotion(title, artist, album, videoId);
  if (!motion) return null;
  return (
    <MotionArtwork
      key={motion.url}
      motion={motion}
      className="absolute inset-0 size-full rounded-inherit object-cover opacity-0 transition-opacity duration-600 ease-in data-ready:opacity-100"
      playing={playing}
    />
  );
}

/**
 * The full-screen player (report ┬º7): the artwork on the left with the
 * track's names, the seek line and the transport under it; the lyrics, the
 * same am-lyrics panel as the side panel's, on the right; all over a mesh
 * gradient of the artwork's colours. With the lyrics closed, the artwork
 * column sits in the middle on its own, as Apple's does.
 *
 * A music video plays as Apple's do: on its own, it fills the window with
 * the names and transport over its foot, fading out while the pointer rests;
 * beside the lyrics or Up Next, it takes the artwork's place at 16:9.
 */
export function FullScreenPlayer() {
  const nowPlaying = usePlayer((s) => s.nowPlaying);
  // The queue's row for what's playing: it carries the album and each artist's channel.
  const track = usePlayer((s) => {
    const entry = s.queue[s.index]?.track;
    return entry && entry.videoId === s.nowPlaying?.videoId ? entry : null;
  });
  const downloadedAlbum = useDownloads((s) =>
    s.meta[nowPlaying?.videoId ?? '']?.track.album?.name ?? undefined,
  );
  const { pathname } = useLocation();
  const openedAt = useRef(pathname);
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  const fullScreenPhase = useUi((s) => s.fullScreenPhase);
  const fullScreenTheme = useUi((s) => s.fullScreenTheme);
  const modalOpen = useUi((s) => s.modalDepth > 0);
  const panel = useUi((s) => s.fullScreenPanel);
  const setPanel = useUi((s) => s.setFullScreenPanel);
  const volumeRevealToken = useUi((s) => s.volumeRevealToken);
  const setFullScreen = useUi((s) => s.setFullScreen);
  const setFullScreenPhase = useUi((s) => s.setFullScreenPhase);
  const finishCloseFullScreen = useUi((s) => s.finishCloseFullScreen);
  const video = useHasVideo(nowPlaying?.videoId);
  // The DJ's screen (its ring, its words) is up only while the DJ speaks or chooses; when a song plays it is gone and this is
  // the usual player, exactly as for any track.
  const dj = useDjScreen();
  const djOn = useDj((s) => s.phase === 'on') || dj;
  const coverSwipe = useCoverSwipe((direction) => (direction === 'next' ? usePlayer.getState().next() : usePlayer.getState().previous()));
  const coverSlide = useCoverSlide(usePlayer((x) => x.nowPlaying?.artworkUrl ?? null), usePlayer((x) => x.index));
  const djColors = useDjMeshColors(dj);
  const [idle, setIdle] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [settled, setSettled] = useState(false);
  const [blurReady, setBlurReady] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const volumeHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { maximized: windowMaximized, fullscreen: windowFullScreen, toggle: toggleWindowFullScreen } = useWindowFullScreen(
    fullScreenPhase === 'open',
  );
  const close = useRef<HTMLButtonElement>(null);
  // Escape closes the open panel (queue or lyrics) first and the player on the next press. Capture phase and
  // preventDefault, so the global shortcut, which closes the whole player, leaves it be. A menu or dialog over the
  // player, or a field being typed in, takes its own Escape.
  useEffect(() => {
    if (!panel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? '')) return;
      // Anything open over the player (focus may still sit on the button behind it) takes the key.
      if (document.querySelector('[role="menu"], [role="dialog"]:not([data-full-screen]), [role="alertdialog"]')) return;
      event.preventDefault();
      setPanel(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [panel, setPanel]);

  const rootRef = useRef<HTMLDivElement>(null);
  const playerColRef = useRef<HTMLElement>(null);
  const prevPlayerLeftRef = useRef<number | null>(null);
  const settledPlayerLeftRef = useRef<number | null>(null);
  const artSlotRef = useRef<HTMLDivElement>(null);
  const artFlyRef = useRef<HTMLDivElement>(null);
  const animsRef = useRef<Animation[]>([]);
  const hasOpenedRef = useRef(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useLayoutEffect(() => {
    const root = rootRef.current;
    const artFly = artFlyRef.current;
    if (!root) return;

    const cancelAnims = () => {
      for (const a of animsRef.current) a.cancel();
      animsRef.current = [];
    };

    const reducedMotion = prefersReducedMotion();

    const launchOpen = (fromClip: string, fromArt: string | null, fromOpacity = 1) => {
      hasOpenedRef.current = true;
      cancelAnims();
      root.style.clipPath = '';
      root.style.opacity = '';
      root.style.transform = '';
      root.style.borderRadius = '';
      root.style.transition = '';
      if (artFly) artFly.style.transform = '';
      if (!reducedMotion) {
        root.style.willChange = 'clip-path, opacity';
        const nextAnims: Animation[] = [];
        const clipAnim = runAnim(root, [{ clipPath: fromClip }, { clipPath: OPEN_CLIP }], {
          duration: 420,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
        if (clipAnim) nextAnims.push(clipAnim);
        if (fromOpacity < 0.99) {
          const opacityAnim = runAnim(root, [{ opacity: fromOpacity }, { opacity: 1 }], {
            duration: 120,
            easing: 'ease-out',
          });
          if (opacityAnim) nextAnims.push(opacityAnim);
        }
        if (artFly && fromArt && fromArt !== IDENTITY_TRANSFORM) {
          artFly.style.willChange = 'transform';
          const artAnim = runAnim(artFly, [{ transform: fromArt }, { transform: IDENTITY_TRANSFORM }], {
            duration: 520,
            easing: readEasing('--spring-hero', 'cubic-bezier(0.22, 1, 0.36, 1)'),
          });
          if (artAnim) nextAnims.push(artAnim);
        }
        animsRef.current = nextAnims;
      }
      root.dataset.fsPhase = 'open';
      setFullScreenPhase('open');
    };

    if (fullScreenPhase === 'opening') {
      if (hasOpenedRef.current) {
        const cur = readMorphState(root, artFly, getPillClipPath());
        launchOpen(cur.clip, cur.art, cur.opacity);
        return;
      }

      const pillClip = getPillClipPath();
      const artFlip = reducedMotion ? null : artFlipTransform(artSlotRef.current, playingRef.current);

      root.dataset.fsPhase = 'entering';
      root.style.willChange = 'clip-path, opacity';
      root.style.clipPath = reducedMotion ? '' : pillClip;
      if (artFly && artFlip) {
        artFly.style.willChange = 'transform';
        artFly.style.transform = artFlip;
      }

      const raf = requestAnimationFrame(() => launchOpen(pillClip, artFlip));
      return () => cancelAnimationFrame(raf);
    }

    if (fullScreenPhase === 'open') {
      root.dataset.fsPhase = 'open';
      const settleTimer = setTimeout(() => {
        root.style.willChange = 'auto';
        if (artFly) artFly.style.willChange = 'auto';
        setSettled(true);
      }, reducedMotion ? 16 : 430);
      const blurTimer = setTimeout(() => {
        setBlurReady(true);
      }, reducedMotion ? 16 : 630);
      return () => {
        clearTimeout(settleTimer);
        clearTimeout(blurTimer);
      };
    }

    if (fullScreenPhase === 'closing') {
      const cur = readMorphState(root, artFly, OPEN_CLIP);
      cancelAnims();
      root.style.clipPath = '';
      root.style.transform = '';
      root.style.borderRadius = '';
      root.style.transition = '';
      if (artFly) artFly.style.transform = '';

      const pillClip = getPillClipPath();
      const artFlip = reducedMotion ? null : artFlipTransform(artSlotRef.current, playingRef.current);

      root.dataset.fsPhase = 'closing';
      if (!reducedMotion) {
        root.style.willChange = 'clip-path, transform, border-radius, opacity';
        const nextAnims: Animation[] = [];
        const clipAnim = runAnim(
          root,
          [
            { clipPath: cur.clip, transform: cur.transform, borderRadius: cur.borderRadius },
            { clipPath: pillClip, transform: IDENTITY_TRANSFORM, borderRadius: '0px' },
          ],
          {
            duration: 360,
            easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
            fill: 'forwards',
          },
        );
        const opacityAnim = runAnim(root, [{ opacity: cur.opacity }, { opacity: 0 }], {
          duration: 140,
          delay: 280,
          easing: 'ease-out',
          fill: 'forwards',
        });
        if (clipAnim) nextAnims.push(clipAnim);
        if (opacityAnim) nextAnims.push(opacityAnim);
        if (artFly && artFlip) {
          artFly.style.willChange = 'transform';
          const artAnim = runAnim(artFly, [{ transform: cur.art }, { transform: artFlip }], {
            duration: 360,
            easing: readEasing('--spring-close', 'cubic-bezier(0.32, 0.72, 0, 1)'),
            fill: 'forwards',
          });
          if (artAnim) nextAnims.push(artAnim);
        }
        animsRef.current = nextAnims;
      }

      const timer = setTimeout(() => finishCloseFullScreen(), reducedMotion ? 16 : 430);
      return () => clearTimeout(timer);
    }
  }, [fullScreenPhase, setFullScreenPhase, finishCloseFullScreen]);

  // Scale the player back when a modal opens above it.
  const wasModalOpenRef = useRef(false);
  useEffect(() => {
    if (modalOpen === wasModalOpenRef.current) return;
    wasModalOpenRef.current = modalOpen;
    const root = rootRef.current;
    if (!root || fullScreenPhase !== 'open') return;
    const transition = modalOpen
      ? 'transform 0.48s var(--spring-envelope), opacity 0.32s ease-out'
      : 'transform 0.42s var(--spring-soft), opacity 0.32s ease-out';
    const transform = modalOpen ? 'translate3d(0, 0, 0) scale(0.92)' : 'translate3d(0, 0, 0) scale(1)';
    const opacity = modalOpen ? '0.72' : '1';
    const radius = modalOpen ? '22px' : '0px';
    root.style.transition = transition;
    root.style.transform = transform;
    root.style.opacity = opacity;
    root.style.borderRadius = radius;
  }, [modalOpen, fullScreenPhase]);
  const showLyrics = panel === 'lyrics';
  const showQueue = panel === 'queue';
  const togglePanel = (p: 'lyrics' | 'queue') => {
    prevPlayerLeftRef.current = !video ? (playerColRef.current?.getBoundingClientRect().left ?? null) : null;
    setPanel(panel === p ? null : p);
  };

  // Glide the artwork column horizontally when toggling Lyrics or Up Next (via click OR L shortcut).
  useEffect(() => {
    const el = playerColRef.current;
    if (!el) return;
    const syncSettled = () => {
      settledPlayerLeftRef.current = !video ? el.getBoundingClientRect().left : null;
    };
    const ro = new ResizeObserver(syncSettled);
    ro.observe(el);
    return () => ro.disconnect();
  }, [video]);

  useLayoutEffect(() => {
    const el = playerColRef.current;
    const prevLeft = prevPlayerLeftRef.current ?? settledPlayerLeftRef.current;
    prevPlayerLeftRef.current = null;
    if (!el || prevLeft === null || video) {
      settledPlayerLeftRef.current = !video && el ? el.getBoundingClientRect().left : null;
      return;
    }
    if (prefersReducedMotion()) {
      settledPlayerLeftRef.current = el.getBoundingClientRect().left;
      return;
    }

    const nextLeft = el.getBoundingClientRect().left;
    settledPlayerLeftRef.current = nextLeft;
    const dx = prevLeft - nextLeft;
    if (Math.abs(dx) < 1) return;

    el.style.willChange = 'transform';
    el.style.transition = 'none';
    el.style.transform = `translate3d(${dx.toFixed(2)}px, 0, 0)`;
    void el.offsetWidth;

    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    const raf = requestAnimationFrame(() => {
      el.style.transition = 'transform 0.62s var(--spring-hero)';
      el.style.transform = 'translate3d(0px, 0px, 0px)';
      settleTimer = setTimeout(() => {
        el.style.willChange = 'auto';
        el.style.transition = '';
        el.style.transform = '';
        settledPlayerLeftRef.current = el.getBoundingClientRect().left;
      }, 660);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [showLyrics, showQueue, video]);

  useEffect(() => {
    if (!volumeRevealToken) return;
    wake();
    setVolumeOpen(true);
    if (volumeHideTimer.current) clearTimeout(volumeHideTimer.current);
    volumeHideTimer.current = setTimeout(() => {
      volumeHideTimer.current = null;
      setVolumeOpen(false);
    }, 1400);
  }, [volumeRevealToken]);

  useEffect(() => () => {
    if (volumeHideTimer.current) clearTimeout(volumeHideTimer.current);
  }, []);

  const wake = () => {
    setIdle(false);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), IDLE_MS);
  };
  useEffect(() => {
    wake();
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, []);

  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    openerRef.current = document.activeElement as HTMLElement | null;
    return () => {
      openerRef.current?.focus({ preventScroll: true });
    };
  }, []);
  // Focus after the open spring settles so Frame 0 skips focus/accessibility style recalc.
  useEffect(() => {
    if (settled) close.current?.focus({ preventScroll: true });
  }, [settled]);

  // A title, artist or album link went somewhere: get out of the way so the page shows.
  useEffect(() => {
    if (pathname !== openedAt.current) setFullScreen(false);
  }, [pathname, setFullScreen]);

  const pullCleanupRef = useRef<(() => void) | null>(null);
  const pullSettleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      pullCleanupRef.current?.();
      if (pullSettleRef.current) clearTimeout(pullSettleRef.current);
    },
    [],
  );

  const handleTopPullDown = (e: React.PointerEvent<HTMLDivElement>) => {
    wake();
    const root = rootRef.current;
    if (!root || fullScreenPhase !== 'open' || modalOpen || e.button !== 0) return;

    const target = e.target as HTMLElement;
    const fromGrabber = Boolean(target.closest('[data-fs-grabber]'));
    if (!fromGrabber && (e.clientY > 128 || target.closest('button, a, input, [role="slider"]'))) return;

    pullCleanupRef.current?.();
    if (pullSettleRef.current) {
      clearTimeout(pullSettleRef.current);
      pullSettleRef.current = null;
    }
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    let lastY = startY;
    let lastTime = performance.now();
    let velocityY = 0;
    let dragging = false;

    const resetPullStyles = () => {
      root.style.transition = 'transform 0.32s var(--spring-soft), border-radius 0.32s ease-out';
      root.style.transform = 'translate3d(0px, 0px, 0px)';
      root.style.borderRadius = '0px';
      pullSettleRef.current = setTimeout(() => {
        pullSettleRef.current = null;
        if (rootRef.current) {
          rootRef.current.style.willChange = 'auto';
          rootRef.current.style.transition = '';
        }
      }, 340);
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dy = ev.clientY - startY;
      const dx = Math.abs(ev.clientX - startX);
      if (!dragging) {
        if (dy <= 6 || (!fromGrabber && dx > dy)) return;
        dragging = true;
        root.style.transition = 'none';
        root.style.willChange = 'transform, border-radius';
      }
      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      velocityY = (ev.clientY - lastY) / dt;
      lastY = ev.clientY;
      lastTime = now;

      const clamped = Math.max(0, dy);
      const progress = Math.min(1, clamped / 240);
      const offset = clamped * 0.55;
      const scale = 1 - progress * 0.035;
      const radius = progress * 24;
      root.style.transform = `translate3d(0px, ${offset.toFixed(1)}px, 0px) scale(${scale.toFixed(4)})`;
      root.style.borderRadius = `${radius.toFixed(1)}px`;
    };

    const cleanupListeners = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onCancel);
      pullCleanupRef.current = null;
    };

    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanupListeners();
      if (dragging) resetPullStyles();
    };

    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanupListeners();
      const dy = ev.clientY - startY;
      const dx = Math.abs(ev.clientX - startX);
      if (dragging) {
        if (dy >= 64 || (dy >= 28 && velocityY >= 0.35)) {
          setFullScreen(false);
        } else {
          resetPullStyles();
        }
        return;
      }
      if (fromGrabber && Math.abs(dy) < 6 && dx < 6) {
        setFullScreen(false);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onCancel);
    pullCleanupRef.current = cleanupListeners;
  };

  // Nothing left to show once the queue ends.
  useEffect(() => {
    if (!nowPlaying && !dj) finishCloseFullScreen();
  }, [nowPlaying, dj, finishCloseFullScreen]);

  if (!nowPlaying && !dj) return null;
  // The DJ pressed with nothing queued: its screen holds the place while it chooses. The dialog keeps its place among
  // the siblings so that the same element (and its opening flight) carries on when the first track arrives.
  if (!nowPlaying) {
    return (
      <>
        {null}
        {null}
        <div
          ref={rootRef}
          className={`fixed inset-0 z-[calc(var(--z-contextual-menus)-2)] isolate overflow-hidden text-primary select-none [contain:strict] [transform:translate3d(0,0,0)]${fullScreenPhase === 'closing' ? ' pointer-events-none' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={translateUi('ui.now_playing_2')}
          data-full-screen
        >
          <DjMeshBackdrop artworkUrl={null} playing={fullScreenPhase !== 'closing'} colors={djColors} fadeMs={MESH_CYCLE_MS} pace={DJ_MESH_PACE} />
          <div className="pointer-events-none absolute inset-0 -z-1" style={{ background: DJ_SCRIM }} aria-hidden="true" />
          <DjScreen />
          <button ref={close} data-fs-corner className={`absolute top-4 left-5 z-3 ${chromeButton}`} aria-label={translateUi('ui.close')} onClick={() => setFullScreen(false)}>
            <MdKeyboardArrowDown size={22} />
          </button>
        </div>
      </>
    );
  }
  const { videoId, title, artist } = nowPlaying;
  const album = track?.album ?? null;
  // When a video plays, clicking Lyrics keeps the video full-screen (theater mode)
  // and slides a floating frosted-glass Lyrics panel over the right side. Songs keep the two-column layout.
  const videoLyricsOpen = video && showLyrics;
  const column = (!video && showLyrics) || showQueue;
  // A music video on its own (or with the overlay Lyrics drawer) fills the window.
  const theater = video && !showQueue;
  // ...and hides the controls and the pointer while it plays undisturbed.
  const hidden = theater && playing && idle ? ' pointer-events-none opacity-0' : '';
  const glassy = fullScreenTheme === 'glassy' && !theater;
  const chromeStyle = glassy
    ? 'grid size-8 place-items-center rounded-full bg-white/10 text-secondary ring-1 ring-white/18 [backdrop-filter:blur(18px)_saturate(1.5)] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition-[background-color,color] duration-100 ease-in hover:bg-white/18 hover:text-primary'
    : chromeButton;
  const actionPillStyle = glassy
    ? 'grid size-8 flex-none place-items-center rounded-full bg-white/12 text-primary ring-1 ring-white/20 [backdrop-filter:blur(18px)_saturate(1.5)] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:bg-white/20'
    : 'grid size-8 flex-none place-items-center rounded-full bg-quinary text-primary hover:bg-quaternary';
  const corner = `absolute z-3 ${chromeStyle} transition-[background-color,color,opacity,right] duration-300 ease-panel${hidden}`;
  const showWindowFullScreen =
    !(windowMaximized && !windowFullScreen) && (Boolean(desktop?.window) || document.fullscreenEnabled);

  const isClosing = fullScreenPhase === 'closing';

  return (
    <>
      {settled && <LyricsPrewarmer />}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-[calc(var(--z-contextual-menus)-3)] bg-black transition-opacity ${
          modalOpen ? 'opacity-100 duration-150' : 'opacity-0 delay-350 duration-150'
        }`}
      />
      <div
        ref={rootRef}
        // Over everything but menus and dialogs, which portal above it. The on-dark colours come from tokens.css (data-full-screen).
        // --art, the artwork's side: Apple's 461px at 1440px wide, and never taller than the screen leaves room for.
        className={`fixed inset-0 z-[calc(var(--z-contextual-menus)-2)] isolate overflow-hidden text-primary select-none [contain:strict] [transform:translate3d(0,0,0)] [--art:min(32vw,calc(100dvh-330px),720px)] max-md:[--art:min(84vw,calc(100dvh-330px),420px)]${isClosing ? ' pointer-events-none' : ''}${theater && playing && idle ? ' cursor-none' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={translateUi('ui.now_playing_2')}
        data-full-screen
        data-paused={!playing || undefined}
        onPointerMove={wake}
        onPointerDown={handleTopPullDown}
        onKeyDown={wake}
      >
      {dj ? (
        <>
          {/* The DJ's screen is the ring on its own moving mesh whatever the theme: its palettes cycle through it. */}
          <DjMeshBackdrop artworkUrl={null} playing={!isClosing} colors={djColors} fadeMs={MESH_CYCLE_MS} pace={DJ_MESH_PACE} />
          <div className="pointer-events-none absolute inset-0 -z-1" style={{ background: DJ_SCRIM }} aria-hidden="true" />
        </>
      ) : (
        <MeshBackdrop
          artworkUrl={nowPlaying.artworkUrl}
          playing={playing && !theater}
          active={settled && !theater}
          paused={isClosing}
          variant={fullScreenTheme}
        />
      )}
      {dj ? <DjScreen /> : <DjCaption />}
      {theater && (
        <div className="pointer-events-none absolute inset-0 animate-fade-in bg-black">
          <VideoSurface fit="contain" className="size-full" />
        </div>
      )}

      <button
        type="button"
        data-fs-grabber
        className={`group/grabber absolute top-0 left-1/2 z-2 flex h-9 w-28 -translate-x-1/2 touch-none cursor-grab items-start justify-center pt-2.5 transition-opacity duration-300 active:cursor-grabbing${hidden}`}
        aria-label={translateUi('ui.minimize_player')}
        title={translateUi('ui.slide_down_or_click_to_minimize')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setFullScreen(false);
          }
        }}
      >
        <span className="h-1 w-9 rounded-pill bg-white/30 transition-[width,background-color] duration-150 group-hover/grabber:w-11 group-hover/grabber:bg-white/55 group-focus-visible/grabber:bg-white/65" />
      </button>

      <button ref={close} data-fs-corner className={`${corner} top-4 left-5`} aria-label={translateUi('ui.close')} onClick={() => setFullScreen(false)}>
        <MdKeyboardArrowDown size={22} />
      </button>
      {/* The music video's quality, just inside the full-screen button. */}
      {video && (
        <div
          data-fs-corner
          className={`absolute top-[18px] z-3 transition-[opacity,right] duration-300 ease-panel${hidden}${
            showWindowFullScreen
              ? videoLyricsOpen
                ? ' right-15 sm:right-[400px]'
                : ' right-15'
              : videoLyricsOpen
                ? ' right-5 sm:right-[360px]'
                : ' right-5'
          }`}
        >
          <VideoQuality />
        </div>
      )}
      {/* Shown except when the window is already maximized (the player already fills the
          screen there). In OS full screen it becomes an exit toggle, so the user can
          leave full screen from the app. */}
      {showWindowFullScreen && (
        <button
          data-fs-corner
          className={`${corner} top-4 ${videoLyricsOpen ? 'right-5 sm:right-[360px]' : 'right-5'}`}
          aria-label={windowFullScreen ? translateUi('ui.exit_full_screen') : translateUi('ui.enter_full_screen')}
          onClick={toggleWindowFullScreen}
        >
          {windowFullScreen ? <MdFullscreenExit size={18} /> : <MdFullscreen size={18} />}
        </button>
      )}

      {/* Apple's grid areas "controls lyrics": the artwork column, then the lyrics. */}
      <div
        className={
          theater
            ? `absolute inset-x-0 bottom-0 flex justify-center bg-[linear-gradient(to_top,rgb(0_0_0/0.72),rgb(0_0_0/0.35)_55%,transparent)] px-6 pt-32 pb-16 transition-[opacity,padding] duration-300 ease-panel${hidden}${videoLyricsOpen ? ' sm:pe-[364px]' : ''}`
            : `grid h-full items-center justify-center gap-x-[clamp(48px,7vw,144px)] px-[clamp(24px,9vw,144px)] py-16 max-md:px-6 max-md:pb-18${dj ? ' invisible pointer-events-none' : ''} ${
                column
                  ? 'grid-cols-[var(--art)_minmax(0,38vw)] max-md:grid-cols-[minmax(0,1fr)] max-md:grid-rows-[minmax(0,1fr)_auto] max-md:items-stretch max-md:gap-y-4'
                  : 'grid-cols-[var(--art)]'
              }`
        }
        data-lyrics={column || undefined}
      >
        <section
          ref={playerColRef}
          className={
            theater ? 'flex w-[min(720px,100%)] min-w-0 flex-col' : `flex w-(--art) min-w-0 flex-col${column ? ' max-md:order-2 max-md:w-full' : ''}`
          }
          aria-label={translateUi('ui.player')}
        >
          <div ref={artSlotRef} className={`w-(--art)${column ? ' max-md:hidden' : ''}${theater ? ' hidden' : ''}`}>
            <div ref={artFlyRef} className="origin-center">
              {/* Sideways swipe on the cover changes the song; the wrapper is separate from the open/close flight. */}
              <div className="touch-pan-y overscroll-x-none select-none [&_img]:pointer-events-none" {...(theater || video ? {} : coverSwipe)}>
              {/* Shrinks a touch while paused, as Apple's does. Beside a column, a music video plays here at 16:9. */}
              <div
                className={`relative w-(--art) squircle-[10px] shadow-[0_8px_32px_#00000040] transition-[scale,filter] duration-450 ease-(--spring-soft) motion-reduce:transition-none${
                  video ? ' aspect-video overflow-hidden bg-black' : ' aspect-square'
                }${playing ? '' : ' scale-94 saturate-80'}`}
              >
                {!nowPlaying.artworkUrl && !video && <CoverPlaceholder className="rounded-inherit" />}
                {nowPlaying.artworkUrl && (
                  <>
                    {blurReady && !isClosing && !video && (
                      <img
                        key={`glow-${nowPlaying.artworkUrl}`}
                        className={`${artworkLayer} -z-1 translate-y-2 scale-96 blur-[20px] saturate-200 data-loaded:opacity-40`}
                        src={sizedArtwork(nowPlaying.artworkUrl, 60)}
                        alt=""
                        referrerPolicy="no-referrer"
                        decoding="async"
                        onLoad={(e) => e.currentTarget.setAttribute('data-loaded', '')}
                      />
                    )}
                    <div className="absolute inset-0 overflow-hidden rounded-inherit" style={{ '--cover-dir': coverSlide.dir } as React.CSSProperties}>
                      {coverSlide.prev && (
                        <img
                          key={`out-${coverSlide.prev}`}
                          className="absolute inset-0 size-full animate-cover-out object-cover motion-reduce:hidden"
                          src={highestArtwork(coverSlide.prev)}
                          alt=""
                          referrerPolicy="no-referrer"
                          onAnimationEnd={coverSlide.done}
                        />
                      )}
                      <div key={nowPlaying.artworkUrl} className={`absolute inset-0 rounded-inherit${coverSlide.prev ? ' animate-cover-in motion-reduce:animate-none' : ''}`}>
                        {/* Cached 34px thumbnail as base layer until the 600px cover decodes. */}
                        <img
                          src={sizedArtwork(nowPlaying.artworkUrl, 34)}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 size-full rounded-inherit object-cover"
                        />
                        <img
                          key={nowPlaying.artworkUrl}
                          ref={(img) => {
                            if (img && img.complete && img.naturalWidth > 0) img.setAttribute('data-loaded', '');
                          }}
                          className={`${artworkLayer} data-loaded:opacity-100`}
                          src={highestArtwork(nowPlaying.artworkUrl)}
                          alt=""
                          referrerPolicy="no-referrer"
                          decoding="async"
                          onLoad={(e) => e.currentTarget.setAttribute('data-loaded', '')}
                        />
                      </div>
                    </div>
                  </>
                )}
                {blurReady && !isClosing && !video && (
                  <DeferredMotionArtwork
                    videoId={nowPlaying.videoId}
                    title={nowPlaying.title}
                    artist={nowPlaying.artist}
                    album={track?.album?.name ?? downloadedAlbum}
                    playing={playing}
                  />
                )}
                {video && !theater && <VideoSurface className="absolute inset-0" />}
              </div>
            </div>
            </div>
            </div>

          <div data-fs-controls className="will-change-[transform,opacity]">
            <div className={`flex items-center gap-2${theater ? '' : ' mt-[clamp(20px,3.2vh,32px)]'}${column ? ' max-md:mt-0' : ''}`}>
            {/* As the mini player's: the title opens the album, each credited name its artist. */}
            <div className="mr-0.5 flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex min-w-0 items-center">
                <PageLink
                  className={`min-w-0 max-w-full self-start truncate type-[700_20px/24px] ${pageLink}`}
                  href={albumHref(album?.id ?? null)}
                  resolve={() => albumPageFor(videoId, album, [title, artist].filter(Boolean).join(' '))}
                >
                  {title}
                </PageLink>
                {track?.explicit && <ExplicitBadge size={14} />}
              </div>
              <span className="truncate type-[500_16px/20px] text-secondary">
                {artist && <Credits videoId={videoId} line={artist} artists={track?.artists ?? []} className={pageLink} />}
                {artist && album?.name && (
                  <span aria-hidden="true" className="mx-1 inline-block align-[-0.06em] text-[1.45em] font-semibold leading-none">
                    ·
                  </span>
                )}
                {album?.name && (
                  <PageLink
                    className={pageLink}
                    href={albumHref(album.id ?? null)}
                    resolve={() => albumPageFor(videoId, album, [title, artist].filter(Boolean).join(' '))}
                  >
                    {album.name}
                  </PageLink>
                )}
              </span>
              <NerdStats />
            </div>
            <FavoriteButton
              videoId={nowPlaying.videoId}
              className={actionPillStyle}
              size={18}
              alwaysShow
              track={track}
            />
            {track && (
              <TrackMenu
                track={track}
                className={actionPillStyle}
                placement="above-end"
                variant="now-playing"
              />
            )}
          </div>

            <div className="mt-3.5">
              <Scrubber paused={isClosing} />
            </div>
            <div className="mx-auto mt-[clamp(8px,1.6vh,16px)] w-[min(100%,315px)]">
              <Transport />
            </div>
          </div>
        </section>

        {!video && showLyrics && (
          <section
            data-fs-column
            className={`flex min-h-0 self-stretch [contain:layout_style] md:pl-6${fullScreenPhase === 'open' ? ' animate-column-in motion-reduce:animate-none' : ''}`}
            aria-label={translateUi('ui.lyrics')}
          >
            {/* Mount unblurred lyrics right after the expand finishes, then enable line blur. */}
            {settled && <LyricsPanel variant="full" deferMs={0} paused={isClosing} noBlur={!blurReady || isClosing} />}
          </section>
        )}
        {showQueue && (
          // Up Next in the right-hand column: the side panel's list, laid out as a column.
          <section
            data-fs-column
            className={`flex min-h-0 flex-col self-stretch [contain:layout_style] [mask-image:linear-gradient(180deg,#000_calc(100%-80px),transparent)]${fullScreenPhase === 'open' ? ' animate-column-in' : ''}`}
            aria-label={translateUi('ui.up_next')}
          >
            <UpNext />
          </section>
        )}
      </div>

      {/* Floating frosted-glass Lyrics panel over the right side of full-screen video playback. */}
      {videoLyricsOpen && settled && (
        <aside
          data-fs-column
          className="absolute inset-y-0 right-0 z-2 flex w-[340px] animate-slide-in flex-col border-l border-white/14 bg-[#121216]/60 shadow-[-12px_0_40px_rgba(0,0,0,0.45)] [backdrop-filter:saturate(2)_blur(28px)] will-change-transform [contain:layout_style] max-sm:w-full"
          aria-label={translateUi('ui.lyrics')}
        >
          <LyricsPanel variant="panel" darkSurface deferMs={0} paused={isClosing} noBlur={!blurReady || isClosing} />
        </aside>
      )}

      <button
        data-fs-corner
        className={`${corner} bottom-5 left-5 aria-pressed:text-primary`}
        aria-label={translateUi('ui.lyrics')}
        aria-pressed={showLyrics}
        onClick={() => togglePanel('lyrics')}
      >
        {showLyrics ? <LyricsActiveIcon size={18} /> : <LyricsIcon size={18} />}
      </button>
      {/* Volume on the left (slider opens to its left), Up Next on the right. */}
      <div
        data-fs-corner
        className={`group/actions absolute bottom-5 z-3 flex items-center gap-1 [--volume-gap:36px] transition-[opacity,right] duration-300 ease-panel${hidden}${
          videoLyricsOpen ? ' right-5 sm:right-[360px]' : ' right-5'
        }`}
        data-volume-open={volumeOpen || undefined}
        // A moment's grace: the level sits a few pixels from the speaker, and the
        // pointer crossing that gap (or overshooting the bar) shouldn't close it.
        onPointerEnter={() => {
          if (volumeHideTimer.current) {
            clearTimeout(volumeHideTimer.current);
            volumeHideTimer.current = null;
          }
        }}
        onPointerLeave={() => {
          if (volumeHideTimer.current) clearTimeout(volumeHideTimer.current);
          volumeHideTimer.current = setTimeout(() => {
            volumeHideTimer.current = null;
            setVolumeOpen(false);
          }, VOLUME_LEAVE_GRACE_MS);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setVolumeOpen(false);
        }}
      >
        <DevicePicker className={`${chromeStyle} ${fadeForVolume}`} />
        <div className="relative">
          <VolumeControl
            open={volumeOpen}
            onOpen={() => {
              if (volumeHideTimer.current) {
                clearTimeout(volumeHideTimer.current);
                volumeHideTimer.current = null;
              }
              setVolumeOpen(true);
            }}
            className={chromeStyle}
            iconSize={18}
          />
        </div>
        {/* The DJ's button is there the whole time the DJ is on, as on the phone: with no voice its own screen never comes
            up, and this is the way to ask it for something or stop it. While it speaks there is no queue to show. */}
        {djOn && <DjButton key="dj" holdScreen={dj} className={`${chromeStyle} aria-expanded:text-primary`} />}
        {!dj && (
          <button
            className={`${chromeStyle} aria-pressed:text-primary`}
            aria-label={translateUi('ui.up_next')}
            aria-pressed={showQueue}
            onClick={() => togglePanel('queue')}
          >
            <UpNextIcon size={18} />
          </button>
        )}
      </div>
      </div>
    </>
  );
}
