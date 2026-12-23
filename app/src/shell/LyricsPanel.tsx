// Registers <am-lyrics>.
import '@uimaxbai/am-lyrics/am-lyrics.js';
import { MdIosShare, MdKeyboardArrowDown, MdLanguage, MdTranslate, SfClock, SfSliders } from '@/components/icons/mobile';
import { Spinner } from '@/components/icons/MenuIcons';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { useCanvas } from '@/data/spotify/canvas';
import { desktop } from '@/desktop';
import { getBridge } from '@/extension/bridge';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useLyricsOffset, type LyricsOffset } from '@/auden/lyrics/actions';
import { LyricClock } from '@/lyrics/clock';
import { onUngrantedChange, ungrantedOrigins } from '@/lyrics/http';
import type { LyricsResult, LyricsResultSource, LyricsTrack } from '@/lyrics/repository';
import { adjustedLyricsPositionMs, adjustedLyricsSeekTargetSec, useLyricsSettings } from '@/lyrics/settings';
import { sourceById, sourceLabel, type LyricsSourceId } from '@/lyrics/sources';
import { useLyrics, useLyricsUi } from '@/lyrics/useLyrics';
import { alreadyIn, translatedTtml, translationTarget } from '@/lyrics/translate';
import { queryClient } from '@/lib/queryClient';
import { useIsDarkTheme } from '@/lib/usePageTint';
import { isWordSynced } from '@/lyrics/model';
import { parseTtml } from '@/lyrics/parse';
import { setKaraokeSingable, useKaraoke } from '@/playback/karaoke/store';
import { toast } from '@/state/toast';
import { getAudio, getAudioOutputDelaySec, getPlayhead, isRemote, usePlayer } from '@/state/player';
import { KaraokeControl, KaraokeNote } from './KaraokeControl';
import { LyricsSettings } from './LyricsSettings';
import { LyricsOffsetDialog } from './LyricsOffsetDialog';
import { LyricsShareDialog } from './LyricsShareDialog';
import { LyricsProviderDialog } from './LyricsProviderDialog';
import { useReturnFocus } from './useReturnFocus';

type AmLyricsElement = HTMLElement & {
  currentTime: number;
  ttml?: string;
  interpolate: boolean;
  autoScroll: boolean;
  noBlur: boolean;
  highlightColor: string;
  fontFamily?: string;
  showRomanization: boolean;
  showTranslation: boolean;
  toggleRomanization: () => Promise<void>;
  toggleTranslation: () => Promise<void>;
  updateComplete?: Promise<unknown>;
};

/**
 * am-lyrics' own footer offers to fetch from its own providers; ours decide
 * (prompt §10.2). It stays in the layout, only unseen: am-lyrics measures its
 * scroll range to the footer, and `display: none` collapsed that range to zero,
 * so the lyrics never scrolled.
 */
const HIDE_FOOTER = '.lyrics-footer { visibility: hidden !important; pointer-events: none !important; }';

/**
 * The side panel and the full-screen player carry the pronounce and translate
 * controls in their own footer, so am-lyrics' header (and its download menu)
 * is hidden there.
 */
const HIDE_HEADER =
  '.lyrics-header { visibility: hidden !important; pointer-events: none !important; }';

/** The phone's lyric typeface (@font-face in styles/global.css), then the app's. */
const LYRIC_FONT = "'BitChord SF Pro Display', 'DM Sans', system-ui, sans-serif";

let lyricFont: Promise<void> | null = null;
let lyricFontLoaded = false;
let sharedLyricSheet: CSSStyleSheet | null = null;

/** Suppresses every residual line blur (including .scroll-exiting) while `no-blur` is active during transitions. */
const NO_BLUR = ':host([no-blur]) .lyrics-line { filter: none !important; }';

function getLyricSheet(): CSSStyleSheet {
  if (!sharedLyricSheet) {
    sharedLyricSheet = new CSSStyleSheet();
    sharedLyricSheet.replaceSync(
      HIDE_FOOTER + HIDE_HEADER + UNSUNG + IDLE_FAR_LINES + SPRING + INACTIVE_SCALE + TRANSLATION_ALPHA + LIGHT_THEME + FULL_SIZE + STRIP_CLEAR + NO_BLUR,
    );
  }
  return sharedLyricSheet;
}

/**
 * Both weights, fetched once. am-lyrics measures its lines for the scroll and
 * the wipe, so it's only built once the face is in: built earlier, it laid
 * out in the fallback and then jumped when the font arrived. A slow network
 * gives up after 1.5 s and lets the fallback show.
 */
export function preloadLyricFont(): Promise<void> {
  lyricFont ??= Promise.race([
    Promise.all([document.fonts.load(`700 28px ${LYRIC_FONT}`), document.fonts.load(`400 28px ${LYRIC_FONT}`)]),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ])
    .catch(() => undefined)
    .then(() => {
      lyricFontLoaded = true;
    });
  return lyricFont;
}

function useLyricFont(): boolean {
  const [ready, setReady] = useState(lyricFontLoaded);
  useEffect(() => {
    if (!ready) void preloadLyricFont().then(() => setReady(true));
  }, [ready]);
  return ready;
}

/**
 * The phone's fall-off by distance from the line being sung (LINE_FALLOFF_ALPHA: 1, 0.8, 0.7, 0.58, 0.46): the library
 * already puts prev-N / next-N (and post-/next-active-line) classes on the neighbours when the active line changes,
 * so this is plain CSS with no work per frame. Far lines rest at the last step. Scrolling by hand is the library's own
 * !important rule (0.8 on every line, the phone's BROWSING_ALPHA). Light panels keep their own palette (LIGHT_THEME).
 */
const UNSUNG =
  ':host(:not([data-light])) .lyrics-line:not(.active):not(.pre-active):not(.lyrics-gap) { opacity: 0.46; }' +
  ':host(:not([data-light])) .lyrics-line.prev-1:not(.active):not(.pre-active), :host(:not([data-light])) .lyrics-line.next-1:not(.active):not(.pre-active), ' +
  ':host(:not([data-light])) .lyrics-line.post-active-line:not(.active):not(.pre-active), :host(:not([data-light])) .lyrics-line.next-active-line:not(.active):not(.pre-active) { opacity: 0.8; }' +
  ':host(:not([data-light])) .lyrics-line.prev-2:not(.active):not(.pre-active), :host(:not([data-light])) .lyrics-line.next-2:not(.active):not(.pre-active) { opacity: 0.7; }' +
  ':host(:not([data-light])) .lyrics-line.prev-3:not(.active):not(.pre-active), :host(:not([data-light])) .lyrics-line.next-3:not(.active):not(.pre-active) { opacity: 0.58; }';

/**
 * Lines well away from the one being sung hold no transition, blur or compositing layer of their own: on a
 * 120 Hz integrated GPU, each one is a cost for a line nobody can see. They take them back as they come near.
 */
const IDLE_FAR_LINES =
  ':host .lyrics-line:not(.active):not(.pre-active):not(.post-active-line):not(.next-active-line)' +
  ':not(.prev-2):not(.prev-3):not(.next-2):not(.next-3):not(.lyrics-gap) { transition: none !important; filter: none !important; will-change: auto !important; }';

/**
 * Line and scroll movement settles on the spring (--spring-soft: critically damped, with no bounce to speak of),
 * where the library eases it with a plain curve. Only the lines move; the scroll is the library's own.
 */
const SPRING =
  ':host .lyrics-line, :host .lyrics-line-container { transition-timing-function: var(--spring-soft) !important; }';

/**
 * The side panel's header strip is solid and sits over the top of the scroller (lines scroll under it and its
 * fade). The first line rests below the strip: its top padding is the strip's height plus a gap.
 */
const STRIP_CLEAR =
  ':host(:not([data-full])) .lyrics-container { padding-top: calc(var(--lyrics-strip-height, 52px) + 20px) !important; }';

/** The phone's INACTIVE_SCALE (0.98): the lines not being sung sit a touch smaller, anchored to their start. */
const INACTIVE_SCALE =
  ':host .lyrics-line:not(.active):not(.pre-active) .lyrics-line-container { transform: scale(0.98); transform-origin: left center; }';

/** The translation under a line: the phone's SUB_LYRIC_ALPHA (0.85). Its size stays the library's (relative to the lines). */
const TRANSLATION_ALPHA = ':host .lyrics-translation-container { opacity: 0.85 !important; }';

/** Crisp light-mode palette (#222225 active, #B8B8BC / --lyrics-inactive inactive) for light panels. */
const LIGHT_THEME = `
  :host([data-light]) {
    --am-lyrics-highlight-color: #222225;
    --lyplus-lyrics-palette: #222225;
    --lyplus-text-primary: #222225;
    --lyplus-text-secondary: #8E8E93;
    --word-inactive-color: var(--lyrics-inactive, #B8B8BC);
    --am-lyrics-highlight-surface: rgba(34, 34, 37, 0.06);
  }
  :host([data-light]) .lyrics-line {
    opacity: 1 !important;
    color: var(--lyrics-inactive, #B8B8BC);
  }
  :host([data-light]) .lyrics-container:not(.is-unsynced) .lyrics-line:not(.active):not(.pre-active):not(.lyrics-gap) .lyrics-syllable.no-chars:not(.line-synced),
  :host([data-light]) .lyrics-container:not(.is-unsynced) .lyrics-line:not(.active):not(.pre-active):not(.lyrics-gap) .lyrics-syllable span.char {
    background-color: var(--lyrics-inactive, #B8B8BC) !important;
  }
  :host([data-light]) .lyrics-syllable.line-synced {
    opacity: 1 !important;
    color: var(--lyrics-inactive, #B8B8BC) !important;
  }
  :host([data-light]) .lyrics-line:is(.active, .pre-active) {
    opacity: 1 !important;
    color: #222225;
  }
  :host([data-light]) .lyrics-line:is(.active, .pre-active):not(.lyrics-gap) .lyrics-syllable.no-chars:not(.line-synced),
  :host([data-light]) .lyrics-line:is(.active, .pre-active):not(.lyrics-gap) .lyrics-syllable span.char {
    background-color: #8E8E93;
  }
  :host([data-light]) .lyrics-line:is(.active, .pre-active):not(.lyrics-gap) .lyrics-syllable.finished:not(.has-chars),
  :host([data-light]) .lyrics-line:is(.active, .pre-active):not(.lyrics-gap) .lyrics-syllable.finished span.char {
    background-color: #222225;
  }
  :host([data-light]) .lyrics-line:is(.active, .pre-active) .lyrics-syllable.line-synced {
    opacity: 1 !important;
    color: #222225 !important;
  }
  :host([data-light]) .lyrics-line:is(.active, .pre-active) .lyrics-syllable.line-synced span.char {
    background-image: none !important;
    background-color: #222225 !important;
  }
  :host([data-light]) .lyrics-line.active .char.native-motion[data-glow]:after {
    display: none !important;
  }
`;

/**
 * The full-screen player's sizing (report §7): its line size, set on the host
 * by breakpoint, replaces all three of am-lyrics' container tiers, and the
 * current line sits a third of the way down. Scoped to `data-full`, so the
 * side panel keeps the library's own sizes.
 */
const FULL_SIZE =
  ':host([data-full]) .lyrics-container { --lyplus-font-size-base: var(--bitchord-lyric-size, 34px);' +
  ' --am-lyrics-line-height: 1.2; --am-lyrics-line-spacing: calc(var(--bitchord-lyric-size, 34px) * 0.7);' +
  ' --lyrics-scroll-padding-top: 30%; --am-lyrics-inline-padding: 0px; }';

/**
 * am-lyrics, exactly as it is, fed our TTML and a steered clock (prompt §10.2).
 * The clock reads the media time each frame, stamps the reading with when it
 * was taken, and is told about every seek and track change: the "lyric clock
 * dates readings by sample time" lesson. No React state per frame: the time is
 * written straight onto the element.
 */
function LyricsView({
  ttml,
  full,
  trackId,
  paused = false,
  noBlur = false,
  hasCanvas = false,
  darkSurface = false,
  offsetMs,
  translated = false,
  romanized = false,
}: {
  /** The lines as the library should show them: translated, when the translation is on and written. */
  ttml: string;
  full: boolean;
  trackId?: string;
  paused?: boolean;
  noBlur?: boolean;
  hasCanvas?: boolean;
  darkSurface?: boolean;
  /** The offset in force for this song (its own, else the global one). */
  offsetMs: number;
  /** Whether [ttml] carries its translation, and the translation is to be shown. */
  translated?: boolean;
  romanized?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const element = useRef<AmLyricsElement | null>(null);
  const appliedTtml = useRef<string | null>(null);
  const deck = usePlayer((s) => s.deck);
  const status = usePlayer((s) => s.status);
  const mixing = usePlayer((s) => s.mixing);
  const liveVideoId = usePlayer((s) => s.nowPlaying?.videoId);
  const videoId = trackId ?? liveVideoId;
  const offsetRef = useRef(offsetMs);
  const offsetEpochRef = useRef(0);
  const [elReady, setElReady] = useState(false);
  const isDarkTheme = useIsDarkTheme();
  // Keep light dark-text styling on the light frosted glass panel (`!isDarkTheme`) unless Canvas/fullscreen provides dark backing.
  const isLightPanel = !full && !hasCanvas && !darkSurface && !isDarkTheme;

  // Created by hand, with its TTML set before it's attached: am-lyrics starts
  // loading the moment it connects, and through React the properties arrive
  // a beat later, so its first load went to its own providers with no title
  // and finished after ours, wiping it.
  //
  // Importantly, do not mutate `currentTime` in the same Lit update batch as `ttml`:
  // am-lyrics skips `fetchLyrics()` inside `updated()` whenever `currentTime` also changed.
  useEffect(() => {
    const el = document.createElement('am-lyrics') as AmLyricsElement;
    const initialTtml = ttml;
    appliedTtml.current = initialTtml;
    el.ttml = initialTtml;
    el.interpolate = true;
    el.autoScroll = true;
    el.noBlur = noBlur;
    el.highlightColor = isLightPanel ? '#222225' : '#ffffff';
    el.fontFamily = LYRIC_FONT;
    el.className = 'block min-h-0 flex-1 overflow-hidden';
    el.toggleAttribute('data-full', full);
    el.toggleAttribute('data-light', isLightPanel);
    // Reveal after Lit's first render and sheet injection so the font size doesn't jump.
    if (full) {
      el.style.opacity = '0';
      el.style.transform = 'translate3d(18px, 0, 0)';
    }
    const onLineClick = (event: Event) => {
      const timestamp = (event as CustomEvent<{ timestamp: number }>).detail?.timestamp;
      if (typeof timestamp === 'number') {
        usePlayer.getState().seek(adjustedLyricsSeekTargetSec(timestamp, offsetRef.current));
      }
    };
    el.addEventListener('line-click', onLineClick);
    host.current?.append(el);
    element.current = el;
    const unmounted = new AbortController();
    let revealRaf = 0;
    const syncAndReveal = async () => {
      await Promise.resolve(el.updateComplete);
      await Promise.resolve(el.updateComplete);
      if (unmounted.signal.aborted) return;
      const root = el.shadowRoot;
      if (root) {
        const sheet = getLyricSheet();
        if (!root.adoptedStyleSheets.includes(sheet)) {
          root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
        }
        // The full-screen column fades its top edge, but am-lyrics' toolbar
        // (romanize, translate, download) sits at the top of the same scroller
        // until the lines push it away. The fade grows with the scroll instead,
        // so the toolbar is never under it.
        const scroller = root.querySelector('.lyrics-container');
        const target = host.current;
        if (full && scroller && target) {
          let lastFade = -1;
          const fade = () => {
            const px = Math.min(Math.round(scroller.scrollTop), 80);
            if (px === lastFade) return;
            lastFade = px;
            target.style.setProperty('--lyrics-top-fade', `${px}px`);
          };
          fade();
          scroller.addEventListener('scroll', fade, { passive: true, signal: unmounted.signal });
        }
      }
      if (unmounted.signal.aborted || appliedTtml.current !== initialTtml) return;
      const initialSec = Math.max(0, (getPlayhead()?.sec ?? getAudio()?.currentTime ?? 0) - getAudioOutputDelaySec());
      el.currentTime = adjustedLyricsPositionMs(Math.trunc(initialSec * 1000), offsetRef.current);
      setElReady(true);
      if (full) {
        revealRaf = requestAnimationFrame(() => {
          if (unmounted.signal.aborted) return;
          el.style.transition = 'opacity 0.24s ease-out, transform 0.36s var(--spring-soft)';
          el.style.opacity = '1';
          el.style.transform = 'translate3d(0px, 0px, 0px)';
        });
      }
    };
    void syncAndReveal();
    return () => {
      unmounted.abort();
      cancelAnimationFrame(revealRaf);
      el.removeEventListener('line-click', onLineClick);
      el.remove();
      element.current = null;
      appliedTtml.current = null;
      setElReady(false);
    };
    // Mounted once; a new provider's or track's TTML is handed over below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = element.current;
    if (!el || appliedTtml.current === ttml) return;
    // Before the new lines arrive: with the translation on, a line without one would be fetched by the library
    // itself (into English). It goes off here, and comes back on once these lines carry their own translation.
    if (el.showTranslation && !translated) el.toggleTranslation();
    appliedTtml.current = ttml;
    let cancelled = false;
    // Pause time pushes while TTML updates so Lit never sees `ttml` and `currentTime` dirty together.
    setElReady(false);
    el.ttml = ttml;
    void (async () => {
      await Promise.resolve(el.updateComplete);
      await Promise.resolve(el.updateComplete);
      if (cancelled || element.current !== el) return;
      const rawMs = Math.trunc(Math.max(0, (getPlayhead()?.sec ?? getAudio()?.currentTime ?? 0) - getAudioOutputDelaySec()) * 1000);
      const ms = adjustedLyricsPositionMs(rawMs, offsetRef.current);
      // Force _onTimeChanged even when restarting at 0ms from a previous track at 0ms.
      if (el.currentTime === ms) el.currentTime = -1;
      el.currentTime = ms;
      setElReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [ttml]);

  // The translation is on once the lines carry it (ttml is the translated one by now, set above): turned off
  // again if it should not be shown. Never before the lines are in, for the library would ask for them itself.
  useEffect(() => {
    const el = element.current;
    if (!el) return;
    let cancelled = false;
    void (async () => {
      await Promise.resolve(el.updateComplete);
      await Promise.resolve(el.updateComplete);
      if (cancelled || element.current !== el) return;
      if (translated ? !el.showTranslation && el.ttml === ttml : el.showTranslation) el.toggleTranslation();
    })();
    return () => {
      cancelled = true;
    };
  }, [translated, ttml]);

  // The pronounce line is the library's own (Latin script, no locale involved): it follows the setting.
  useEffect(() => {
    const el = element.current;
    if (el && !!el.showRomanization !== romanized) void el.toggleRomanization();
  }, [romanized, elReady]);

  useEffect(() => {
    if (element.current) element.current.noBlur = noBlur;
  }, [noBlur]);

  useEffect(() => {
    const el = element.current;
    if (!el) return;
    el.toggleAttribute('data-light', isLightPanel);
    el.highlightColor = isLightPanel ? '#222225' : '#ffffff';
  }, [isLightPanel]);

  useEffect(() => {
    if (offsetRef.current !== offsetMs) {
      offsetRef.current = offsetMs;
      offsetEpochRef.current += 1;
    }
    const el = element.current;
    if (!elReady || paused || !el) return;
    const audio = getAudio();
    if (!audio || (audio.paused && !mixing)) {
      const sec = Math.max(0, (getPlayhead()?.sec ?? audio?.currentTime ?? 0) - getAudioOutputDelaySec());
      el.currentTime = adjustedLyricsPositionMs(Math.trunc(sec * 1000), offsetMs);
    }
  }, [offsetMs, elReady, paused, mixing]);

  useEffect(() => {
    const el = element.current;
    if (!elReady || paused || !el) return;
    const audio = getAudio();
    if (isRemote()) {
      // A phone is playing (Auden Connect): follow its playhead, run on between its reports.
      const clock = new LyricClock(adjustedLyricsPositionMs((getPlayhead()?.sec ?? 0) * 1000, offsetRef.current));
      let frame = 0;
      const tick = () => {
        const now = performance.now();
        const ms = adjustedLyricsPositionMs(Math.trunc((getPlayhead()?.sec ?? 0) * 1000), offsetRef.current);
        el.currentTime = clock.frame(now, ms, now, offsetEpochRef.current);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }
    if (!audio) {
      const held = getPlayhead();
      if (held) el.currentTime = adjustedLyricsPositionMs(Math.trunc(held.sec * 1000), offsetRef.current);
      return;
    }
    if (mixing) {
      // A loop mix plays the song from a deck while its element sits paused:
      // follow the mix's playhead, which loops and moves at the ramped tempo.
      // A loop's wrap (or the handover) is a jump on purpose, not drift to steer out.
      const start = getPlayhead()?.sec ?? audio.currentTime;
      const clock = new LyricClock(adjustedLyricsPositionMs(start * 1000, offsetRef.current));
      let discontinuity = 0;
      let last = start;
      let frame = 0;
      const tick = () => {
        const now = performance.now();
        const sec = getPlayhead()?.sec ?? last;
        if (sec < last - 0.15 || sec > last + 1) discontinuity++;
        last = sec;
        el.currentTime = clock.frame(
          now,
          adjustedLyricsPositionMs(Math.trunc(sec * 1000), offsetRef.current),
          now,
          discontinuity + offsetEpochRef.current,
        );
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }
    // What is heard: getPlayhead already holds back Karaoke's cut; the output (Bluetooth, mixer) adds its own delay.
    const initialAudibleSec = () => Math.max(0, (getPlayhead()?.sec ?? audio.currentTime) - getAudioOutputDelaySec());
    const clock = new LyricClock(adjustedLyricsPositionMs(initialAudibleSec() * 1000, offsetRef.current));
    let discontinuity = 0;
    let frame = 0;
    let last = initialAudibleSec();
    const tick = () => {
      const now = performance.now();
      const sec = initialAudibleSec();
      if (sec < last - 0.15 || sec > last + 1.2) discontinuity++;
      last = sec;
      // The reading and its stamp are taken together.
      el.currentTime = clock.frame(now, adjustedLyricsPositionMs(Math.trunc(sec * 1000), offsetRef.current), now, discontinuity + offsetEpochRef.current);
      frame = requestAnimationFrame(tick);
    };
    const hold = () => {
      cancelAnimationFrame(frame);
      const ms = adjustedLyricsPositionMs(initialAudibleSec() * 1000, offsetRef.current);
      clock.hold(ms, performance.now());
      el.currentTime = ms;
    };
    const resume = () => {
      cancelAnimationFrame(frame);
      clock.restart();
      frame = requestAnimationFrame(tick);
    };
    const onSeeking = () => {
      discontinuity++;
      if (getPlayhead()?.paused ?? audio.paused) hold();
    };
    audio.addEventListener('seeking', onSeeking);
    audio.addEventListener('seeked', onSeeking);
    audio.addEventListener('pause', hold);
    audio.addEventListener('play', resume);
    if (paused || (getPlayhead()?.paused ?? audio.paused)) hold();
    else resume();
    return () => {
      cancelAnimationFrame(frame);
      audio.removeEventListener('seeking', onSeeking);
      audio.removeEventListener('seeked', onSeeking);
      audio.removeEventListener('pause', hold);
      audio.removeEventListener('play', resume);
    };
  }, [elReady, deck, videoId, ttml, mixing, paused, status]);

  // am-lyrics renders and scrolls itself; it only needs the space. Full screen fades it out at the top and bottom.
  return (
    <div className={`relative flex min-h-0 flex-1${full ? '' : ' pb-(--bar-clearance)'}`}>
      <div
        ref={host}
        className={
          full
            ? 'flex min-h-0 flex-1 [mask-image:linear-gradient(180deg,transparent,#000_var(--lyrics-top-fade,0px),#000_50%,transparent)]'
            : 'flex min-h-0 flex-1'
        }
      />
    </div>
  );
}

function useUngranted(): string[] {
  return useSyncExternalStore(onUngrantedChange, () => [...ungrantedOrigins].join(','), () => '')
    .split(',')
    .filter(Boolean);
}

/** The desktop window controls take the top 44px on Windows and Linux; the strip starts below them. */
const TOP_INSET = desktop?.windowControls && desktop.platform !== 'darwin' ? 44 : 0;
/** The side panel's header strip: its height, below the window controls' inset. */
const STRIP_HEIGHT = 52;

/** A round control in the panel's header (translate, pronounce, timing), lit while it is on. */
function HeaderDisc({
  label,
  on,
  busy = false,
  onClick,
  children,
}: {
  label: string;
  on: boolean;
  busy?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`grid size-7 place-items-center rounded-pill transition-[background-color,color,scale] active:scale-95 ${
        on ? 'bg-quinary text-primary' : 'text-secondary hover:bg-quinary hover:text-primary'
      }`}
      title={label}
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
    >
      {busy ? <Spinner size={14} /> : children}
    </button>
  );
}

/**
 * The lyrics' header, as the phone's player has its controls: which provider these lyrics are from (opens the
 * provider list), translate and pronounce, the song's timing, karaoke, and the lyric settings. It shows on
 * hover, over the top of the lines in the side panel.
 */
function LyricsHeader({
  current,
  full,
  videoId,
  flushTop = false,
  singable,
  chosen,
  result,
  saved,
  songKey,
  offset,
  translateOn,
  romanizeOn,
  translating,
  sameLanguage,
  providers,
  setProviders,
}: {
  providers: boolean;
  setProviders: (open: boolean) => void;
  current: LyricsResultSource | null;
  full: boolean;
  videoId: string;
  flushTop?: boolean;
  singable: boolean;
  /** The provider the song is set to: picked now or remembered; null = Best available. */
  chosen: LyricsSourceId | null;
  /** The lyrics on screen for the playing song (what "Save these lyrics" keeps). */
  result: LyricsResult | null | undefined;
  saved: boolean;
  songKey: string | null;
  offset: LyricsOffset;
  translateOn: boolean;
  romanizeOn: boolean;
  translating: boolean;
  /** The lyrics are already in the app's language: translating them shows nothing new, so the button says it. */
  sameLanguage: boolean;
}) {
  const [timing, setTiming] = useState(false);
  const [settings, setSettings] = useState(false);
  const [sharing, setSharing] = useState(false);
  const title = usePlayer((s) => s.nowPlaying?.title ?? '');
  const artist = usePlayer((s) => s.nowPlaying?.artist ?? '');
  const label = current === 'local' ? translateUi('lyrics_panel.local_storage') : (current && sourceLabel(sourceById(current))) || translateUi('lyrics_panel.header_fallback');
  const track = (): LyricsTrack => {
    const player = usePlayer.getState();
    const entry = player.queue[player.index];
    const durationSec = entry?.track.durationSec || player.nowPlaying?.durationSec || 0;
    return { videoId, title, artist, durationMs: Math.round(durationSec * 1000), album: entry?.track.album?.name ?? null };
  };

  const inset = flushTop ? 0 : TOP_INSET;
  const controls = (
    <div className={full ? 'flex items-center gap-1' : 'liquid-glass pointer-events-auto relative flex items-center gap-1 rounded-pill p-1'}>
      <button
        type="button"
        className="inline-flex h-7 items-center gap-1 rounded-pill px-2.5 type-callout-emphasized text-secondary transition-colors hover:bg-quinary hover:text-primary"
        aria-haspopup="dialog"
        onClick={() => setProviders(true)}
      >
        <span>{label}</span>
        <MdKeyboardArrowDown size={14} />
      </button>
      <HeaderDisc
        label={translateUi(translateOn ? 'lyrics_panel.show_original' : 'lyrics_panel.translate')}
        on={translateOn}
        busy={translating}
        onClick={() => {
          if (!translateOn && sameLanguage) toast(translateUi('lyrics_panel.same_language'));
          useLyricsSettings.getState().setTranslateLyrics(!translateOn);
        }}
      >
        <MdTranslate size={16} />
      </HeaderDisc>
      <HeaderDisc
        label={translateUi(romanizeOn ? 'lyrics_panel.show_original' : 'lyrics_panel.romanize')}
        on={romanizeOn}
        onClick={() => useLyricsSettings.getState().setRomanizeLyrics(!romanizeOn)}
      >
        <MdLanguage size={16} />
      </HeaderDisc>
      <HeaderDisc label={translateUi('lyrics_panel.timing')} on={offset.effective !== 0} onClick={() => setTiming(true)}>
        <SfClock size={16} />
      </HeaderDisc>
      <KaraokeControl singable={singable} />
      {result && result.lines.length > 0 && (
        <HeaderDisc label={translateUi('lyrics_share.title')} on={false} onClick={() => setSharing(true)}>
          <MdIosShare size={16} />
        </HeaderDisc>
      )}
      <button
        type="button"
        className="grid size-7 place-items-center rounded-pill text-secondary transition-colors hover:bg-quinary hover:text-primary"
        aria-label={translateUi('lyrics_panel.lyric_settings')}
        title={translateUi('lyrics_panel.lyric_settings')}
        onClick={() => setSettings(true)}
      >
        <SfSliders size={16} />
      </button>
    </div>
  );
  const dialogs = (
    <>
      {providers && (
        <LyricsProviderDialog
          videoId={videoId}
          songKey={songKey}
          track={track()}
          chosen={chosen}
          result={result}
          saved={saved}
          onClose={() => setProviders(false)}
        />
      )}
      {timing && <LyricsOffsetDialog songKey={songKey} onClose={() => setTiming(false)} />}
      {settings && <LyricsSettings onClose={() => setSettings(false)} />}
      {sharing && result && <LyricsShareDialog lines={result.lines.map((l) => l.text)} starts={result.lines.map((l) => l.timeMs)} ends={result.lines.map((l) => l.sungUntilMs)} offsetMs={offset.effective} onClose={() => setSharing(false)} />}
    </>
  );

  if (full) {
    return (
      <div className={`flex items-center justify-between pb-1 transition-opacity duration-200 focus-within:opacity-100 ${result ? 'opacity-0 group-hover/panel:opacity-100' : 'opacity-100'}`}>
        {controls}
        {dialogs}
      </div>
    );
  }
  // The side panel's strip is always there: solid, over the top of the lines, with a short fade under it.
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col">
        <div
          className="flex items-center justify-center bg-(--lyrics-strip-bg) px-4"
          style={{ paddingTop: inset, height: inset + STRIP_HEIGHT }}
        >
          {controls}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-(--lyrics-strip-height) h-5 bg-[linear-gradient(var(--lyrics-strip-bg),transparent)]" />
      </div>
      {dialogs}
    </>
  );
}

function PermissionNotice({ origins }: { origins: string[] }) {
  const names = origins.map((o) => new URL(o).host.replace(/^www\./, ''));
  return (
    <div className="mx-4 my-1.5 flex items-center gap-2.5 squircle-[10px] bg-quinary px-2.5 py-2 type-callout text-secondary">
      <span>
        {translateUi('lyrics_panel.providers_need_extension_permission', {
          providers: names.slice(0, 2).join(', '),
          additional: names.length > 2 ? translateUi('lyrics_panel.and_more', { count: names.length - 2 }) : '',
        })}
      </span>
      <button
        className="flex-none type-callout-emphasized text-key"
        // The notice stays until the extension confirms the grant (checked when this tab comes back).
        onClick={() => void getBridge()?.call('lyrics.requestPermissions', { origins })}
      >
        {translateUi('lyrics_panel.allow')}
      </button>
    </div>
  );
}

/**
 * The track's Spotify Canvas behind the lyrics, dimmed so they stay legible.
 * Muted and looping, it fades in once it can play and pauses with the music.
 *
 * The blur runs on a quarter-size video that is then scaled up 4×: a 3px blur
 * there reads as about 12px on screen for a sixteenth of the pixels, which is
 * what keeps a blurred, playing video cheap. The 5% overscan on each side
 * keeps the soft edges out of view.
 */
function CanvasBackdrop({ url }: { url: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  useEffect(() => setReady(false), [url]);
  useEffect(() => {
    const el = video.current;
    if (!el || !ready) return;
    if (playing) void el.play().catch(() => undefined);
    else el.pause();
  }, [playing, ready]);
  return (
    <video
      ref={video}
      key={url}
      className="absolute top-[-5%] left-[-5%] -z-1 size-[27.5%] origin-[0_0] scale-400 object-cover opacity-0 blur-[3px] transition-opacity duration-600 [mask-image:linear-gradient(to_bottom,rgb(0_0_0/1),rgb(0_0_0/0.85))] data-ready:opacity-85"
      data-ready={ready || undefined}
      src={url}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
      onCanPlay={() => setReady(true)}
      onError={() => setReady(false)}
    />
  );
}

const panel = 'group/panel relative isolate flex min-h-0 flex-1 flex-col overflow-hidden';
// The full-screen player's column (report §7): lines 26px, then 30px from 980px, 36px from 1320px and 42px from 1680px.
const fullSizes =
  '[--bitchord-lyric-size:26px] min-[980px]:[--bitchord-lyric-size:30px] min-[1320px]:[--bitchord-lyric-size:36px] min-[1680px]:[--bitchord-lyric-size:42px]';

type CommittedLyrics = {
  videoId: string;
  result: LyricsResult | null | undefined;
  picked: LyricsSourceId | undefined;
};

/** Stands in for the lines while the lookup is out (mobile's LyricsSkeleton): blocks of bars, pulsing in opacity only. */
const SKELETON_BLOCKS: number[][] = [[0.86, 0.62], [0.74, 0.9, 0.5], [0.8, 0.58], [0.68, 0.84, 0.44]];
function LyricsSkeleton({ full }: { full: boolean }) {
  return (
    <div role="status" aria-label={translateUi('lyrics_panel.provider_fetching')} className={`flex min-h-0 flex-1 flex-col gap-7 overflow-hidden px-6 ${full ? 'pt-24' : 'pt-16'}`}>
      {SKELETON_BLOCKS.map((rows, b) => (
        <div key={b} className="flex flex-col gap-2.5">
          {rows.map((w, r) => (
            <div
              key={r}
              className="h-5 animate-pulse squircle-[4px] bg-[currentColor] text-primary opacity-15 motion-reduce:animate-none"
              style={{ width: `${w * 100}%`, animationDelay: `${(b * 3 + r) * 90}ms` }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * The lyrics, with their provider picker and empty states: the side panel
 * (report §7), and the right-hand column of the full-screen player, where the
 * lines are larger and the player's mesh stands in for the Canvas.
 */
export function LyricsPanel({
  variant = 'panel',
  deferMs = 0,
  paused = false,
  noBlur = false,
  darkSurface = false,
}: {
  variant?: 'panel' | 'full';
  deferMs?: number;
  paused?: boolean;
  noBlur?: boolean;
  /** Forces dark-glass styling inside the full-screen video overlay regardless of app light mode. */
  darkSurface?: boolean;
}) {
  const lyrics = useLyrics();
  const offset = useLyricsOffset(lyrics.songKey);
  const hasTrack = usePlayer((s) => s.nowPlaying !== null);
  const videoId = usePlayer((s) => s.nowPlaying?.videoId ?? '');
  const status = usePlayer((s) => s.status);
  // A provider picked by hand that came back with nothing is named in the
  // empty state: the lyrics didn't go missing, this one provider hasn't got them.
  const picked = useLyricsUi((s) => s.picked[videoId]);
  const ungranted = useUngranted();
  const canvas = useCanvas();
  const fontReady = useLyricFont();
  // The provider list is a dialog: closing it hands focus back to what opened it.
  const [providersOpen, setProvidersOpen] = useReturnFocus();
  const [mountReady, setMountReady] = useState(deferMs === 0);
  useEffect(() => {
    if (mountReady) return;
    const t = setTimeout(() => setMountReady(true), deferMs);
    return () => clearTimeout(t);
  }, [mountReady, deferMs]);
  const [committed, setCommitted] = useState<CommittedLyrics | null>(() =>
    hasTrack && videoId && status !== 'loading' ? { videoId, result: lyrics.data, picked } : null,
  );
  useEffect(() => {
    if (!hasTrack || !videoId) {
      setCommitted(null);
      return;
    }
    // Hold the previous song's lyrics while the next song is loading so the
    // switch happens together when playback starts.
    if (status === 'loading') return;
    setCommitted((prev) =>
      prev && prev.videoId === videoId && prev.result === lyrics.data && prev.picked === picked
        ? prev
        : { videoId, result: lyrics.data, picked },
    );
  }, [hasTrack, videoId, status, lyrics.data, picked]);

  const holdingPrevious =
    status === 'loading' &&
    committed !== null &&
    committed.videoId !== videoId &&
    Boolean(committed.result);
  const displayVideoId = holdingPrevious ? committed.videoId : videoId;
  const displayResult = holdingPrevious ? committed.result : lyrics.data;
  const displayPicked = holdingPrevious ? committed.picked : picked;

  // Translation into the app's language (lyrics/translate): the song's lines are translated once and kept, and
  // the library is handed them with their translation; until then the original lines show.
  const translateOn = useLyricsSettings((s) => s.translateLyrics);
  const romanizeOn = useLyricsSettings((s) => s.romanizeLyrics);
  const target = useMemo(() => translationTarget(), []);
  const [translation, setTranslation] = useState<{ from: string; ttml: string | null } | null>(null);
  const sourceTtml = displayResult?.ttml ?? null;
  useEffect(() => {
    if (!translateOn || !sourceTtml) return;
    let cancelled = false;
    void translatedTtml(sourceTtml, target).then((ttml) => {
      if (!cancelled) setTranslation({ from: sourceTtml, ttml });
    });
    return () => {
      cancelled = true;
    };
  }, [translateOn, sourceTtml, target]);
  const translatedNow = translateOn && sourceTtml && translation?.from === sourceTtml ? translation.ttml : null;
  const translating = translateOn && !!sourceTtml && translation?.from !== sourceTtml;
  const shownTtml = translatedNow ?? sourceTtml ?? '';
  const offline = lyrics.fetchStatus === 'paused' && !displayResult;
  const waitingForTrackOrLyrics =
    !holdingPrevious &&
    !offline &&
    (status === 'loading' ||
      (lyrics.isPending && (lyrics.fetchStatus !== 'idle' || status !== 'error')) ||
      (lyrics.isFetching && !displayResult) ||
      (Boolean(displayResult) && !fontReady));
  const full = variant === 'full';
  // Karaoke is offered, and cuts, only where the playing song's lyrics are timed word by
  // word: not the previous song's, held on screen while this one loads.
  const singable = useMemo(
    () => !holdingPrevious && !!lyrics.data && parseTtml(lyrics.data.ttml).some(isWordSynced),
    [holdingPrevious, lyrics.data],
  );
  useEffect(() => setKaraokeSingable(singable ? videoId : null), [singable, videoId]);
  const isDarkTheme = useIsDarkTheme();
  const isLightPanel = !full && !canvas && !darkSurface && !isDarkTheme;
  const panelThemeClass = full
    ? ''
    : canvas || darkSurface
      ? '[--systemPrimary:#ffffffeb] [--systemSecondary:#ffffffa3] [--labelDivider:#ffffff1f]'
      : isDarkTheme
        ? ''
        : '[--systemPrimary:#222225] [--systemSecondary:#6e6e73] [--labelDivider:#0000001a] [--lyrics-inactive:color-mix(in_srgb,#222225_36%,transparent)]';
  // The header strip's solid colour: the glass panel's own, as it reads on the page (light, or dark for a dark
  // theme, a canvas or the full-screen player's dark surface).
  const stripClass = full ? '' : isLightPanel ? '[--lyrics-strip-bg:#f8f8fa]' : '[--lyrics-strip-bg:#242426]';
  const stripStyle = full
    ? { contain: 'layout style' }
    : ({ '--lyrics-strip-height': `${(darkSurface ? 0 : TOP_INSET) + STRIP_HEIGHT}px` } as CSSProperties);
  const empty = full
    ? 'flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center type-title-3 text-secondary'
    : 'flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-20 text-center type-[400_12px/16px] text-secondary';
  const emptyTitle = full ? 'type-title-3 text-secondary' : 'type-[600_12px/16px]';

  return (
    <div
      className={full ? `${panel} ${fullSizes}` : `${panel} ${panelThemeClass} ${stripClass}`}
      style={stripStyle}
      data-light-lyrics={isLightPanel ? '' : undefined}
    >
      {canvas && variant === 'panel' && !darkSurface && <CanvasBackdrop url={canvas} />}
      <LyricsHeader
        current={displayResult?.source ?? null}
        full={full}
        videoId={displayVideoId}
        flushTop={darkSurface}
        singable={singable}
        chosen={lyrics.chosen}
        result={lyrics.data}
        saved={lyrics.saved}
        songKey={lyrics.songKey}
        offset={offset}
        translateOn={translateOn}
        romanizeOn={romanizeOn}
        translating={translating}
        sameLanguage={!!sourceTtml && alreadyIn(sourceTtml, target)}
        providers={providersOpen}
        setProviders={setProvidersOpen}
      />
      <KaraokeNote singable={singable} />
      {/* Only worth raising when nothing was found: then the hosts behind the extension might have it. */}
      {!holdingPrevious && ungranted.length > 0 && !displayResult && !lyrics.isFetching && (
        <PermissionNotice origins={ungranted} />
      )}
      {!hasTrack ? (
        <div className={empty}>
          <p className={emptyTitle}>{translateUi('lyrics_panel.no_lyrics_available')}</p>
          <p>{translateUi('lyrics_panel.play_a_song_to_see')}</p>
        </div>
      ) : waitingForTrackOrLyrics ? (
        <LyricsSkeleton full={full} />
      ) : displayResult ? (
        mountReady ? (
          <LyricsView
            ttml={shownTtml}
            full={full}
            trackId={displayVideoId}
            paused={paused || holdingPrevious}
            noBlur={noBlur}
            hasCanvas={Boolean(canvas)}
            darkSurface={darkSurface}
            offsetMs={offset.effective}
            translated={translatedNow !== null}
            romanized={romanizeOn}
          />
        ) : (
          <div className="min-h-0 flex-1" />
        )
      ) : offline ? (
        <div className={empty}>
          <p className={emptyTitle}>{translateUi('offline.title')}</p>
          <p>{translateUi('lyrics_panel.offline_hint')}</p>
        </div>
      ) : lyrics.isError && !displayResult ? (
        <div className={empty}>
          <p className={emptyTitle}>{translateUi('lyrics_panel.load_failed')}</p>
          <p>{translateUi('lyrics_panel.load_failed_hint')}</p>
          <button
            type="button"
            className="mt-2 rounded-pill bg-key px-4 py-1.5 type-[600_12px/16px] text-white "
            onClick={() => void queryClient.invalidateQueries({ queryKey: ['lyrics', videoId] })}
          >
            {translateUi('lyrics_panel.retry')}
          </button>
          <button
            type="button"
            className="mt-1 rounded-pill bg-quinary px-4 py-1.5 type-[600_12px/16px] text-primary hover:bg-quaternary "
            onClick={() => setProvidersOpen(true)}
          >
            {translateUi('lyrics_panel.choose_provider')}
          </button>
        </div>
      ) : displayPicked ? (
        <div className={empty}>
          <p className={emptyTitle}>
            {translateUi('lyrics_panel.not_on_provider', {
              provider: sourceById(displayPicked) ? sourceLabel(sourceById(displayPicked)) : translateUi('shell_lyricspanel_this_provider'),
            })}
          </p>
          <p>{translateUi('lyrics_panel.this_provider_hasn_t_got')}</p>
          <button
            type="button"
            className="mt-2 rounded-pill bg-quinary px-4 py-1.5 type-[600_12px/16px] text-primary hover:bg-quaternary "
            onClick={() => setProvidersOpen(true)}
          >
            {translateUi('lyrics_panel.choose_provider')}
          </button>
        </div>
      ) : (
        <div className={empty}>
          <p className={emptyTitle}>{translateUi('lyrics_panel.no_lyrics_available')}</p>
          <p>{translateUi('lyrics_panel.none_of_the_lyric_providers')}</p>
          <button
            type="button"
            className="mt-2 rounded-pill bg-quinary px-4 py-1.5 type-[600_12px/16px] text-primary hover:bg-quaternary "
            onClick={() => setProvidersOpen(true)}
          >
            {translateUi('lyrics_panel.choose_provider')}
          </button>
        </div>
      )}
    </div>
  );
}
