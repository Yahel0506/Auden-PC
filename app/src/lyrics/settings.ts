import { create } from 'zustand';
import { LYRICS_SOURCES, orderedSources, type LyricsSourceId } from './sources';

export const MIN_LYRICS_OFFSET_MS = -5_000;
export const MAX_LYRICS_OFFSET_MS = 5_000;
export const LYRICS_OFFSET_STEP_MS = 100;
/** The same range under the names the saved-lyrics panel uses. */
export const OFFSET_MIN_MS = MIN_LYRICS_OFFSET_MS;
export const OFFSET_MAX_MS = MAX_LYRICS_OFFSET_MS;
export const OFFSET_STEP_MS = LYRICS_OFFSET_STEP_MS;

export function normalizeLyricsOffsetMs(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(MIN_LYRICS_OFFSET_MS, Math.min(MAX_LYRICS_OFFSET_MS, Math.round(value)));
}

/** The offset kept to a whole millisecond, within the five seconds either way. */
export const clampOffset = (ms: number): number => normalizeLyricsOffsetMs(ms);

/** Shifts playback time by user offset: positive values delay lyrics, negative bring them forward. */
export function adjustedLyricsPositionMs(positionMs: number, offsetMs: number): number {
  return Math.max(0, positionMs - offsetMs);
}

/** Inverts [adjustedLyricsPositionMs] so tapping a lyric seeks the audio to match the displayed offset. */
export function adjustedLyricsSeekTargetSec(lineTimeMs: number, offsetMs: number): number {
  return Math.max(0, (lineTimeMs + offsetMs) / 1000);
}

export function formatLyricsOffset(offsetMs: number): string {
  const sec = offsetMs / 1000;
  return `${sec >= 0 ? '+' : ''}${sec.toFixed(1)} s`;
}

/**
 * Which lyric providers are asked, and in what order (the desktop's lyric
 * settings), the global offset, and the extra providers kept beside a song's
 * lyrics. Kept in localStorage; the order, the disabled list, preferSyllables
 * and the offset also sync to desktop config/settings.json.
 */
interface LyricsSettings {
  order: LyricsSourceId[];
  disabled: LyricsSourceId[];
  /** Keep looking past a line-timed answer for a word-timed one (LyricsRepository.prioritizeSyllableSync). */
  preferSyllables: boolean;
  /**
   * Shifts every song's lyrics, in ms, unless a song has its own. Positive values delay synced lyrics;
   * negative values bring them forward.
   */
  lyricsOffsetMs: number;
  /** Providers whose version is also kept when a song's lyrics are saved ("Extra lyrics to keep"). */
  extras: LyricsSourceId[];
  /** The translate and pronounce toggles of the lyrics panel, kept across songs and visits. */
  translateLyrics: boolean;
  romanizeLyrics: boolean;
  /** A song's favourite provider, by the key its lyrics live under: always asked first for that song. */
  favorites: Record<string, LyricsSourceId>;
  setFavorite: (songKey: string, id: LyricsSourceId | null) => void;
  setTranslateLyrics: (on: boolean) => void;
  setRomanizeLyrics: (on: boolean) => void;
  setEnabled: (id: LyricsSourceId, on: boolean) => void;
  move: (id: LyricsSourceId, by: -1 | 1) => void;
  setPreferSyllables: (on: boolean) => void;
  setLyricsOffsetMs: (ms: number) => void;
  setExtra: (id: LyricsSourceId, on: boolean) => void;
  hydrate: (saved: Partial<Pick<LyricsSettings, 'order' | 'disabled' | 'preferSyllables' | 'lyricsOffsetMs' | 'translateLyrics' | 'romanizeLyrics' | 'favorites'>>) => void;
  reset: () => void;
}

const KEY = 'bitchord:lyrics';
type Saved = Pick<
  LyricsSettings,
  'order' | 'disabled' | 'preferSyllables' | 'lyricsOffsetMs' | 'extras' | 'translateLyrics' | 'romanizeLyrics' | 'favorites'
>;
const OFFERED = new Set<string>(LYRICS_SOURCES.map((s) => s.id));

const DEFAULTS: Saved = {
  order: LYRICS_SOURCES.map((s) => s.id),
  disabled: [],
  preferSyllables: false,
  lyricsOffsetMs: 0,
  extras: [],
  translateLyrics: false,
  romanizeLyrics: false,
  favorites: {},
};

function sanitize(saved: Partial<Saved> & { offsetMs?: unknown }): Saved {
  // A build before the rename kept the offset as `offsetMs`: read it once, as the same value.
  const offset = typeof saved.lyricsOffsetMs === 'number' ? saved.lyricsOffsetMs : saved.offsetMs;
  return {
    order: orderedSources(saved.order ?? DEFAULTS.order),
    disabled: (saved.disabled ?? DEFAULTS.disabled).filter((id): id is LyricsSourceId => OFFERED.has(id)),
    preferSyllables: typeof saved.preferSyllables === 'boolean' ? saved.preferSyllables : DEFAULTS.preferSyllables,
    lyricsOffsetMs: typeof offset === 'number' ? normalizeLyricsOffsetMs(offset) : DEFAULTS.lyricsOffsetMs,
    extras: (saved.extras ?? DEFAULTS.extras).filter((id): id is LyricsSourceId => OFFERED.has(id)),
    translateLyrics: typeof saved.translateLyrics === 'boolean' ? saved.translateLyrics : DEFAULTS.translateLyrics,
    romanizeLyrics: typeof saved.romanizeLyrics === 'boolean' ? saved.romanizeLyrics : DEFAULTS.romanizeLyrics,
    favorites: Object.fromEntries(Object.entries(saved.favorites ?? {}).filter(([, id]) => OFFERED.has(id))),
  };
}

function load(): Saved {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved> & { offsetMs?: unknown });
  } catch {
    return DEFAULTS;
  }
}

export const useLyricsSettings = create<LyricsSettings>()((set, get) => {
  const save = (change: Partial<Saved>) => {
    set(change);
    const { order, disabled, preferSyllables, lyricsOffsetMs, extras, translateLyrics, romanizeLyrics, favorites } = get();
    localStorage.setItem(
      KEY,
      JSON.stringify({ order, disabled, preferSyllables, lyricsOffsetMs, extras, translateLyrics, romanizeLyrics, favorites }),
    );
  };
  return {
    ...load(),
    setEnabled: (id, on) => save({ disabled: on ? get().disabled.filter((d) => d !== id) : [...new Set([...get().disabled, id])] }),
    move: (id, by) => {
      const order = [...get().order];
      const at = order.indexOf(id);
      const to = at + by;
      if (at < 0 || to < 0 || to >= order.length) return;
      [order[at], order[to]] = [order[to]!, order[at]!];
      save({ order });
    },
    setPreferSyllables: (preferSyllables) => save({ preferSyllables }),
    setLyricsOffsetMs: (value) => {
      const normalized = clampOffset(value);
      if (normalized !== get().lyricsOffsetMs) save({ lyricsOffsetMs: normalized });
    },
    setTranslateLyrics: (translateLyrics) => save({ translateLyrics }),
    setRomanizeLyrics: (romanizeLyrics) => save({ romanizeLyrics }),
    setFavorite: (songKey, id) => {
      const { [songKey]: _, ...others } = get().favorites;
      save({ favorites: id ? { ...others, [songKey]: id } : others });
    },
    setExtra: (id, on) => save({ extras: on ? [...new Set([...get().extras, id])] : get().extras.filter((e) => e !== id) }),
    hydrate: (saved) => {
      const current = get();
      save(
        sanitize({
          order: current.order,
          disabled: current.disabled,
          preferSyllables: current.preferSyllables,
          lyricsOffsetMs: current.lyricsOffsetMs,
          extras: current.extras,
          translateLyrics: current.translateLyrics,
          romanizeLyrics: current.romanizeLyrics,
          favorites: current.favorites,
          ...saved,
        }),
      );
    },
    reset: () => save({ order: DEFAULTS.order, disabled: DEFAULTS.disabled, preferSyllables: DEFAULTS.preferSyllables, extras: DEFAULTS.extras }),
  };
});

/** The sources that will be asked, in the order they're asked. */
export function enabledSources(): LyricsSourceId[] {
  const { order, disabled } = useLyricsSettings.getState();
  return order.filter((id) => !disabled.includes(id));
}
