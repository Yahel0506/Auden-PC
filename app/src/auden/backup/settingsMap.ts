import { MIX_CHOICES, useMixChoice, type MixChoice } from '@/state/mixChoice';
import { ACCENTS, accentFrom, useAccent } from '@/auden/accent/accent';
import { DEFAULT_LENGTH_SLACK_SEC, useAddons } from '@/addons/store';
import { DEFAULT_FONT, fontId, isCustomFont } from '@/auden/appearance/fonts';
import { useDisplay } from '@/auden/appearance/display';
import { clampOpacity, GLASS_STYLES, OPACITY_DEFAULT, useGlass, type GlassStyle } from '@/auden/appearance/glass';
import { useConnectSettings } from '@/auden/connect/store';
import { useDjSets, type SessionEntry } from '@/auden/dj/savedSets';
import { BLOCK_SIZE, clampBlockSize, defaultLanguage, useDjSettings } from '@/auden/dj/settings';
import { DEFAULT_WEIGHT } from '@/auden/home/composer';
import { clampWeight, useHomeSettings } from '@/auden/home/settings';
import { LOCAL_SHELF_KINDS } from '@/auden/home/shelves';
import { cleanRecents, MAX_RECENTS, recentKey, useRecents, type RecentList } from '@/auden/library/recents';
import { useDownloadedSort, useLocalSort, type LocalSort } from '@/auden/library/sort';
import { fromStoredProvider, toStoredProvider } from '@/auden/lyrics/names';
import { useOfflineSettings } from '@/auden/offline/settings';
import { useNet } from '@/auden/offline/state';
import { useAutoSyncSettings } from '@/auden/playlists/autoSync';
import { MAX_PINNED, usePins } from '@/auden/playlists/pins';
import { MAX_NAME, useProfile } from '@/auden/profile/store';
import { useRecentSearches } from '@/components/music/recentSearches';
import { isMotionQuality, useAppleSettings } from '@/data/apple/motionArt';
import { useArtistSignatureSettings } from '@/data/artistSignature';
import { useSpotifySettings } from '@/data/spotify/canvas';
import { useDiscordOptions } from '@/extension/useDiscord';
import { reduceAnimation, setReduceAnimation } from '@/lib/reduceMotion';
import { normalizeLyricsOffsetMs, useLyricsSettings } from '@/lyrics/settings';
import { LYRICS_SOURCES, orderedSources, type LyricsSourceId } from '@/lyrics/sources';
import { deviceNickname, partySettings, savePartySettings } from '@/party/listenTogether';
import { clampConcurrency, DEFAULT_FOLDER_TEMPLATE, setDownloadSettings, useDownloadSettings, validFolderTemplate } from '@/playback/download';
import { useHistorySettings } from '@/playback/historyReporting';
import { MANUAL_RANGE_DB, PRESETS, TONE_STEPS } from '@/playback/equalizer/curve';
import { useYoutubePremium } from '@/playback/youtube/premium';
import { useAudioDsp } from '@/state/audioDsp';
import { usePlayer, type RepeatMode } from '@/state/player';
import { useUi, type BackdropMotion, type PlayerTheme } from '@/state/ui';
import { PC_DJ_SETS_KEY, type PrefValue } from './format';
import { homePageId, phonePageId } from './ids';
import { PROFILE_KEY } from './passthrough';
import { chosenLanguage, keepLanguage, LANGUAGES } from './ui/i18n';

/**
 * The settings both apps have, and how each writes them (AppSettings.kt). Every value goes through its own store, so a
 * restore applies at once and the desktop's settings file follows. As on the phone, a setting the file does not name
 * goes back to the phone's default; what only the phone has is held and handed back (passthrough.ts), and what only
 * this app has travels under keys of its own, which the phone keeps and re-exports without reading.
 */

export type Settings = Record<string, PrefValue>;
type Obj = Record<string, unknown>;

/** This app's own settings, as one JSON value the phone carries without reading. */
export const PC_SETTINGS_KEY = 'pc_settings';

const pref = (type: string, value: string): PrefValue => ({ type, value, values: [] });
const bool = (v: boolean) => pref('bool', String(v));
const int = (v: number) => pref('int', String(Math.round(v)));
const str = (v: string) => pref('string', v);

const text = (s: Settings, key: string): string | null => (s[key]?.type === 'string' && typeof s[key]!.value === 'string' ? s[key]!.value! : null);
const flag = (s: Settings, key: string, fallback: boolean): boolean => (s[key]?.type === 'bool' ? s[key]!.value === 'true' : fallback);
const num = (s: Settings, key: string, fallback: number): number => {
  const p = s[key];
  const n = p && ['int', 'long', 'float'].includes(p.type) && p.value ? Number(p.value) : NaN;
  return Number.isFinite(n) ? n : fallback;
};
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const json = (raw: string | null): unknown => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);

interface Shared<T> {
  keys: string[];
  /** What this app is set to. */
  get: () => T;
  set: (value: T) => void;
  /** What the file says, in this app's terms; undefined when it says nothing and nothing should change. */
  read: (s: Settings) => T | undefined;
  /** [value] as the phone writes it; [held] is what the phone last had. */
  write: (value: T, held: Settings) => Settings;
}

const shared = <T>(entry: Shared<T>): Shared<unknown> => entry as unknown as Shared<unknown>;
const boolean = (key: string, fallback: boolean, get: () => boolean, set: (on: boolean) => void) =>
  shared<boolean>({ keys: [key], get, set, read: (s) => flag(s, key, fallback), write: (v) => ({ [key]: bool(v) }) });
const whole = (key: string, fallback: number, clean: (n: number) => number, get: () => number, set: (n: number) => void) =>
  shared<number>({ keys: [key], get, set, read: (s) => clean(num(s, key, fallback)), write: (v) => ({ [key]: int(v) }) });
const clamp = (lo: number, hi: number) => (n: number) => Math.min(hi, Math.max(lo, n));

const SORTS: Record<LocalSort, string> = {
  'title-asc': 'TITLE_ASC',
  'title-desc': 'TITLE_DESC',
  added: 'DATE_ADDED',
  modified: 'DATE_MODIFIED',
  'added-oldest': 'DATE_ADDED_OLDEST',
  'modified-oldest': 'DATE_MODIFIED_OLDEST',
};
const sort = (key: string, store: typeof useLocalSort) =>
  shared<LocalSort>({
    keys: [key],
    get: () => store.getState().sort,
    set: (v) => store.getState().setSort(v),
    read: (s) => (Object.entries(SORTS).find(([, name]) => name === text(s, key))?.[0] as LocalSort | undefined) ?? 'title-asc',
    write: (v) => ({ [key]: str(SORTS[v]) }),
  });

const PLAYER_THEME: Record<PlayerTheme, string> = { continuation: 'DEFAULT', colors: 'LEGACY', blur: 'SIMPLE' };

/** Media3's repeat modes. */
const REPEAT: RepeatMode[] = ['off', 'one', 'all'];
const names = (s: Settings, key: string): string[] => (text(s, key) ?? '').split(',').filter(Boolean);
const known = (list: string[]): LyricsSourceId[] => list.map(fromStoredProvider).filter((id): id is LyricsSourceId => id !== null);
const ALL_LYRICS = LYRICS_SOURCES.map((s) => s.id);
/** What a phone build that did not record the sources it knew could have had an opinion about (LEGACY_SOURCES). */
const LEGACY_LYRICS = ['LYRICS_PLUS', 'BETTER_LYRICS', 'SIMP_MUSIC', 'KUGOU', 'LRCLIB', 'GENIUS'];
/** The phone's own sources that this app does not have: their place in the phone's lists is kept. */
const foreign = (list: string[]) => list.filter((name) => fromStoredProvider(name) === null);

/** The phone's favourite provider of each song, as it names them. */
const favoriteNames = (s: Settings): Record<string, string> => {
  try {
    const map = JSON.parse(text(s, 'lyrics_favorites') ?? '{}') as unknown;
    return map && typeof map === 'object' ? Object.fromEntries(Object.entries(map).filter(([, name]) => typeof name === 'string')) : {};
  } catch {
    return {};
  }
};

const display = () => useDisplay.getState();
const home = () => useHomeSettings.getState();
const dsp = () => useAudioDsp.getState();
const player = () => usePlayer.getState();
const dj = () => useDjSettings.getState();

interface ProfileValue {
  name: string;
  photo: string | null;
}

/** A list of files on the phone: it has no place here, and keeps its own there. */
const phoneOnlyPage = (id: string) => id.startsWith('local:offline:') && homePageId(id) === null;

/** The phone's page of a list this app opens; null for one the phone has no page for. */
function phoneRecent(r: RecentList): string | null {
  if (r.kind === 'album' || r.kind === 'artist') return r.id;
  if (r.kind === 'local') return phonePageId(r.id);
  if (r.kind === 'playlist') return /^(PL|RD|OLAK)/.test(r.id) ? `VL${r.id}` : r.id;
  return null;
}
function homeRecent(id: string, title: string, thumb: string | null): RecentList | null {
  const thumbnail = thumb && /^https?:/.test(thumb) ? thumb : null;
  if (id.startsWith('MPREb')) return { kind: 'album', id, title, thumbnail };
  if (id.startsWith('UC')) return { kind: 'artist', id, title, thumbnail };
  if (id.startsWith('VL')) return { kind: 'playlist', id, title, thumbnail };
  const local = homePageId(id);
  return local ? { kind: 'local', id: local, title, thumbnail } : null;
}
const phoneRecents = (s: Settings): Obj[] => {
  const list = json(text(s, 'recent_sources'));
  return Array.isArray(list) ? list.filter(isObj).filter((o) => typeof o.id === 'string' && typeof o.title === 'string') : [];
};

const SHARED: Shared<unknown>[] = [
  // Playback.
  shared<{ sec: number; automix: boolean }>({
    keys: ['crossfade_seconds', 'smart_fade_enabled'],
    get: () => ({ sec: player().crossfadeSec, automix: player().automix }),
    // Choosing a crossfade turns AutoMix off here: the order matters.
    set: ({ sec, automix }) => {
      player().setCrossfade(sec);
      player().setAutomix(automix);
    },
    read: (s) => ({ sec: clamp(0, 12)(num(s, 'crossfade_seconds', 0)), automix: flag(s, 'smart_fade_enabled', false) }),
    write: (v) => ({ crossfade_seconds: int(v.sec), smart_fade_enabled: bool(v.automix) }),
  }),
  boolean('autoplay', true, () => player().autoplay, (on) => player().setAutoplay(on)),
  boolean('shuffle_enabled', false, () => player().shuffle, () => player().toggleShuffle()),
  shared<RepeatMode>({
    keys: ['repeat_mode'],
    get: () => player().repeat,
    set: (v) => player().setRepeat(v),
    read: (s) => REPEAT[num(s, 'repeat_mode', 0)] ?? 'off',
    write: (v) => ({ repeat_mode: int(REPEAT.indexOf(v)) }),
  }),
  boolean('show_nerd_stats', false, () => player().showNerdStats, (on) => player().setShowNerdStats(on)),
  boolean('prefer_music_only', false, () => player().preferMusicOnly, (on) => player().setPreferMusicOnly(on)),
  boolean('loudness_normalization', true, () => dsp().loudnessNormalization, (loudnessNormalization) => dsp().set({ loudnessNormalization })),
  boolean('skip_silence', false, () => dsp().skipSilence, (skipSilence) => dsp().set({ skipSilence })),
  boolean('dont_repeat_suggestions', false, () => dsp().dontRepeatSuggestions, (dontRepeatSuggestions) => dsp().set({ dontRepeatSuggestions })),
  boolean('smart_version_alignment', true, () => dsp().smartVersionAlignment, (smartVersionAlignment) => dsp().set({ smartVersionAlignment })),
  shared({
    keys: ['automix_performance_mode'],
    get: () => dsp().automixPerformance,
    set: (automixPerformance) => dsp().set({ automixPerformance }),
    read: (s) => oneOf(text(s, 'automix_performance_mode'), ['BALANCED', 'EFFICIENT', 'PERFORMANCE'] as const, 'BALANCED'),
    write: (v) => ({ automix_performance_mode: str(v) }),
  }),
  shared<MixChoice>({
    keys: ['automix_transition'],
    get: () => useMixChoice.getState().transition,
    set: (transition) => useMixChoice.getState().setTransition(transition),
    read: (s) => oneOf(text(s, 'automix_transition'), MIX_CHOICES, 'AUTO'),
    write: (v) => ({ automix_transition: str(v) }),
  }),
  boolean('equalizer_enabled', false, () => dsp().equalizerEnabled, (equalizerEnabled) => dsp().set({ equalizerEnabled })),
  shared({
    keys: ['equalizer_mode'],
    get: () => dsp().equalizerMode,
    set: (equalizerMode) => dsp().set({ equalizerMode }),
    read: (s) => oneOf(text(s, 'equalizer_mode'), ['DYNAMIC', 'MANUAL'] as const, 'DYNAMIC'),
    write: (v) => ({ equalizer_mode: str(v) }),
  }),
  whole('equalizer_tone_x', 0, clamp(-TONE_STEPS, TONE_STEPS), () => dsp().equalizerToneX, (equalizerToneX) => dsp().set({ equalizerToneX })),
  whole('equalizer_tone_y', 0, clamp(-TONE_STEPS, TONE_STEPS), () => dsp().equalizerToneY, (equalizerToneY) => dsp().set({ equalizerToneY })),
  boolean('equalizer_focused', false, () => dsp().equalizerFocused, (equalizerFocused) => dsp().set({ equalizerFocused })),
  shared<number>({
    keys: ['equalizer_balance'],
    get: () => dsp().equalizerBalance,
    set: (equalizerBalance) => dsp().set({ equalizerBalance }),
    read: (s) => clamp(-1, 1)(num(s, 'equalizer_balance', 0)),
    write: (v) => ({ equalizer_balance: pref('float', String(v)) }),
  }),
  shared<number[]>({
    keys: ['equalizer_bands'],
    get: () => dsp().equalizerBands,
    set: (equalizerBands) => dsp().set({ equalizerBands }),
    read: (s) => {
      const bands = (text(s, 'equalizer_bands') ?? '').split(',').map((b) => Number(b.trim() || NaN)).filter(Number.isFinite);
      return Array.from({ length: PRESETS.FLAT.length }, (_, i) => clamp(-MANUAL_RANGE_DB, MANUAL_RANGE_DB)(bands[i] ?? 0));
    },
    write: (v) => ({ equalizer_bands: str(v.join(',')) }),
  }),
  boolean('direct_source_stream', false, () => useAddons.getState().directSourceStream, (on) => useAddons.getState().setDirectSourceStream(on)),
  whole('upgrade_length_slack_seconds', DEFAULT_LENGTH_SLACK_SEC, clamp(0, 10), () => useAddons.getState().lengthSlackSec, (n) => useAddons.getState().setLengthSlackSec(n)),
  boolean('youtube_premium_audio', false, () => useYoutubePremium.getState().enabled, (on) => useYoutubePremium.getState().setEnabled(on)),

  // Appearance.
  shared<PlayerTheme>({
    keys: ['player_theme'],
    get: () => useUi.getState().playerTheme,
    set: (v) => useUi.getState().setPlayerTheme(v),
    read: (s) => (Object.entries(PLAYER_THEME).find(([, name]) => name === text(s, 'player_theme'))?.[0] as PlayerTheme | undefined) ?? 'continuation',
    write: (v) => ({ player_theme: str(PLAYER_THEME[v]) }),
  }),
  shared<BackdropMotion>({
    keys: ['backdrop_motion'],
    get: () => useUi.getState().backdropMotion,
    set: (v) => useUi.getState().setBackdropMotion(v),
    // The phone also has Reactive, which here is Animated.
    read: (s) => (text(s, 'backdrop_motion') === 'STATIC' ? 'static' : 'animated'),
    write: (v) => ({ backdrop_motion: str(v === 'static' ? 'STATIC' : 'ANIMATED') }),
  }),
  shared({
    keys: ['theme_mode'],
    get: () => useUi.getState().theme,
    set: (v) => useUi.getState().setTheme(v),
    read: (s) => oneOf((text(s, 'theme_mode') ?? '').toLowerCase(), ['system', 'light', 'dark'] as const, 'system'),
    write: (v) => ({ theme_mode: str(v.toUpperCase()) }),
  }),
  shared({
    keys: ['accent_color'],
    get: () => useAccent.getState().accent,
    set: (v) => useAccent.getState().setAccent(v),
    read: (s) => accentFrom(text(s, 'accent_color')),
    write: (v) => ({ accent_color: str(v in ACCENTS ? v : 'blue') }),
  }),
  boolean('reduce_dynamic_blur', false, () => useGlass.getState().solid, (on) => useGlass.getState().setSolid(on)),
  shared<number>({
    keys: ['glass_opacity'],
    get: () => useGlass.getState().opacity,
    set: (v) => useGlass.getState().setOpacity(v),
    // A Kotlin Float written as text can carry more digits than it means.
    read: (s) => Number(clampOpacity(num(s, 'glass_opacity', OPACITY_DEFAULT)).toFixed(4)),
    write: (v) => ({ glass_opacity: pref('float', String(v)) }),
  }),
  boolean('glass_accent_tint', false, () => useGlass.getState().accentTint, (on) => useGlass.getState().setAccentTint(on)),
  shared<GlassStyle>({
    keys: ['glass_style'],
    get: () => useGlass.getState().style,
    set: (v) => useGlass.getState().setStyle(v),
    read: (s) => oneOf(text(s, 'glass_style'), GLASS_STYLES, 'LIQUID'),
    write: (v) => ({ glass_style: str(v) }),
  }),
  boolean('reduce_animation', false, reduceAnimation, setReduceAnimation),
  shared<string>({
    keys: ['app_font'],
    // An imported face is a file on this computer: a backup does not carry it, nor does one of the phone's bring it here.
    get: () => (isCustomFont(display().font) ? DEFAULT_FONT : display().font),
    set: (v) => !isCustomFont(v) && display().setFont(v),
    read: (s) => fontId(text(s, 'app_font') ?? DEFAULT_FONT),
    write: (v) => ({ app_font: str(v) }),
  }),
  boolean('full_bleed_detail_artwork', false, () => display().fullBleedDetail, (on) => display().setFullBleedDetail(on)),
  boolean('download_canvas', false, () => useDownloadSettings.getState().downloadCanvas, (on) => setDownloadSettings({ downloadCanvas: on })),
  boolean('download_animated_covers', false, () => useDownloadSettings.getState().downloadAnimatedArt, (on) => setDownloadSettings({ downloadAnimatedArt: on })),
  boolean('animated_canvas', true, () => useSpotifySettings.getState().canvas, (on) => useSpotifySettings.getState().setCanvas(on)),
  shared<{ enabled: boolean; apiUrl: string }>({
    keys: ['signature_api_enabled', 'signature_api_url'],
    get: () => ({ enabled: useArtistSignatureSettings.getState().enabled, apiUrl: useArtistSignatureSettings.getState().apiUrl }),
    set: (v) => useArtistSignatureSettings.getState().hydrate(v),
    read: (s) => ({ enabled: flag(s, 'signature_api_enabled', false), apiUrl: text(s, 'signature_api_url') ?? '' }),
    write: (v) => ({ signature_api_enabled: bool(v.enabled), signature_api_url: str(v.apiUrl) }),
  }),

  // Home, Library and the DJ.
  boolean('hide_recents', false, () => home().hideRecents, (on) => home().setHideRecents(on)),
  boolean('hide_home_videos', false, () => home().hideVideos, (on) => home().setHideVideos(on)),
  boolean('hide_top_picks', false, () => home().hideTopPicks, (on) => home().setHideTopPicks(on)),
  boolean('hide_home_moods', false, () => home().hideMoods, (on) => home().setHideMoods(on)),
  boolean('square_video_thumbnails', false, () => home().squareVideoThumbnails, (on) => home().setSquareVideoThumbnails(on)),
  boolean('show_library_stats', false, () => home().showLibraryStats, (on) => home().setShowLibraryStats(on)),
  whole('home_local_weight', DEFAULT_WEIGHT, clampWeight, () => home().localWeight, (n) => home().setLocalWeight(n)),
  shared<string[]>({
    keys: ['home_local_shelves'],
    get: () => LOCAL_SHELF_KINDS.filter((k) => home().enabled[k]),
    set: (on) => LOCAL_SHELF_KINDS.forEach((k) => home().setShelf(k, on.includes(k))),
    read: (s) => {
      const chosen = s.home_local_shelves?.type === 'stringSet' ? (s.home_local_shelves.values ?? []) : null;
      return LOCAL_SHELF_KINDS.filter((k) => !chosen || chosen.includes(k));
    },
    write: (v) => ({ home_local_shelves: { type: 'stringSet', value: null, values: v } }),
  }),
  boolean('separate_local_folders', false, () => display().separateLocalFolders, (on) => display().setSeparateLocalFolders(on)),
  boolean('filter_local_music', false, () => display().filterLocalMusic, (on) => display().setFilterLocalMusic(on)),
  sort('local_music_sort', useLocalSort),
  sort('downloaded_music_sort', useDownloadedSort),
  boolean('dj_voice', true, () => dj().voice, (voice) => dj().set({ voice })),
  boolean('dj_chatty', false, () => dj().chatty, (chatty) => dj().set({ chatty })),
  boolean('show_dj_tab', true, () => dj().showTab, (showTab) => dj().set({ showTab })),
  whole('dj_block_size', BLOCK_SIZE.default, clampBlockSize, () => dj().blockSize, (blockSize) => dj().set({ blockSize })),
  shared({
    keys: ['dj_language'],
    get: () => dj().language,
    set: (language) => dj().set({ language }),
    read: (s) => oneOf(text(s, 'dj_language'), ['es', 'en'] as const, defaultLanguage()),
    write: (v) => ({ dj_language: str(v) }),
  }),
  shared<string[]>({
    keys: ['pinned_playlists'],
    get: () => usePins.getState().pinned,
    set: (pinned) => usePins.setState({ pinned }),
    read: (s) => names(s, 'pinned_playlists').filter((id) => !phoneOnlyPage(id)).map((id) => homePageId(id) ?? id).slice(0, MAX_PINNED),
    write: (v, held) => ({ pinned_playlists: str([...v.map(phonePageId), ...names(held, 'pinned_playlists').filter(phoneOnlyPage)].slice(0, MAX_PINNED).join(',')) }),
  }),
  shared<RecentList[]>({
    keys: ['recent_sources'],
    // Only what the phone has a page for; the rest travels with this app's own settings.
    get: () => useRecents.getState().lists.filter((r) => phoneRecent(r) !== null),
    set: (lists) => useRecents.setState({ lists }),
    read: (s) => phoneRecents(s).map((o) => homeRecent(o.id as string, o.title as string, typeof o.thumb === 'string' ? o.thumb : null)).filter((r): r is RecentList => r !== null).slice(0, MAX_RECENTS),
    write: (v, held) => {
      const at = new Map(phoneRecents(held).map((o) => [o.id, o.at]));
      const list = v.map((r) => ({ id: phoneRecent(r)!, title: r.title, thumb: r.thumbnail ?? '', at: at.get(phoneRecent(r)!) ?? 0 }));
      return { recent_sources: str(JSON.stringify(list)) };
    },
  }),

  // Lyrics.
  shared<{ order: LyricsSourceId[]; disabled: LyricsSourceId[]; preferSyllables: boolean; lyricsOffsetMs: number }>({
    keys: ['lyrics_source_order', 'lyrics_sources', 'lyrics_sources_seen', 'prioritize_syllable_sync', 'lyrics_offset_ms'],
    get: () => {
      const { order, disabled, preferSyllables, lyricsOffsetMs } = useLyricsSettings.getState();
      return { order, disabled: ALL_LYRICS.filter((id) => disabled.includes(id)), preferSyllables, lyricsOffsetMs };
    },
    set: (v) => useLyricsSettings.getState().hydrate(v),
    read: (s) => {
      const chosen = text(s, 'lyrics_sources') === null ? null : names(s, 'lyrics_sources');
      const seen = text(s, 'lyrics_sources_seen') === null ? LEGACY_LYRICS : names(s, 'lyrics_sources_seen');
      const order = known(names(s, 'lyrics_source_order'));
      return {
        order: orderedSources(order.length ? order : ALL_LYRICS),
        // Off only when the phone's list was chosen knowing the source; one it never saw is on.
        disabled: chosen ? ALL_LYRICS.filter((id) => seen.includes(toStoredProvider(id)) && !chosen.includes(toStoredProvider(id))) : [],
        preferSyllables: flag(s, 'prioritize_syllable_sync', false),
        lyricsOffsetMs: normalizeLyricsOffsetMs(num(s, 'lyrics_offset_ms', 0)),
      };
    },
    write: (v, held) => {
      const on = v.order.filter((id) => !v.disabled.includes(id)).map(toStoredProvider);
      const all = ALL_LYRICS.map(toStoredProvider);
      return {
        lyrics_source_order: str([...v.order.map(toStoredProvider), ...foreign(names(held, 'lyrics_source_order'))].join(',')),
        lyrics_sources: str([...on, ...foreign(names(held, 'lyrics_sources'))].join(',')),
        lyrics_sources_seen: str([...new Set([...all, ...names(held, 'lyrics_sources_seen')])].join(',')),
        prioritize_syllable_sync: bool(v.preferSyllables),
        lyrics_offset_ms: int(v.lyricsOffsetMs),
      };
    },
  }),
  shared<Record<string, LyricsSourceId>>({
    keys: ['lyrics_favorites'],
    get: () => useLyricsSettings.getState().favorites,
    set: (favorites) => useLyricsSettings.getState().hydrate({ favorites }),
    read: (s) => Object.fromEntries(Object.entries(favoriteNames(s)).flatMap(([key, name]) => known([name]).map((id) => [key, id]))),
    write: (v, held) => {
      // A favourite this app has no provider for is the phone's to keep, unless the song has another by now.
      const theirs = Object.entries(favoriteNames(held)).filter(([key, name]) => !known([name]).length && !(key in v));
      return { lyrics_favorites: str(JSON.stringify(Object.fromEntries([...theirs, ...Object.entries(v).map(([key, id]) => [key, toStoredProvider(id)])]))) };
    },
  }),
  shared<LyricsSourceId[]>({
    keys: ['lyrics_download_extras'],
    get: () => ALL_LYRICS.filter((id) => useLyricsSettings.getState().extras.includes(id)),
    set: (on) => ALL_LYRICS.forEach((id) => useLyricsSettings.getState().setExtra(id, on.includes(id))),
    read: (s) => {
      const on = known(names(s, 'lyrics_download_extras'));
      return ALL_LYRICS.filter((id) => on.includes(id));
    },
    write: (v, held) => ({ lyrics_download_extras: str([...v.map(toStoredProvider), ...foreign(names(held, 'lyrics_download_extras'))].join(',')) }),
  }),

  // Offline and downloads.
  boolean('offline_forced', false, () => useNet.getState().manual, (on) => useNet.getState().setManual(on)),
  boolean('offline_streaming', false, () => useNet.getState().streamWhenManual, (on) => useNet.getState().setStreamWhenManual(on)),
  boolean('offline_lyrics', true, () => useOfflineSettings.getState().lyricsWhenOffline, (on) => useOfflineSettings.getState().setLyricsWhenOffline(on)),
  boolean('offline_top_picks', false, () => useOfflineSettings.getState().topPicksOfflineOnly, (on) => useOfflineSettings.getState().setTopPicksOfflineOnly(on)),
  shared<'standard' | 'high' | 'lossless'>({
    keys: ['audio_quality_download'],
    // "Automatic" is this app's own: it takes the best there is, as the phone's Lossless does.
    get: () => {
      const { quality } = useDownloadSettings.getState();
      return quality === 'auto' ? 'lossless' : quality;
    },
    set: (quality) => setDownloadSettings({ quality }),
    read: (s) => oneOf((text(s, 'audio_quality_download') ?? '').toLowerCase(), ['standard', 'high', 'lossless'] as const, 'lossless'),
    write: (v) => ({ audio_quality_download: str(v.toUpperCase()) }),
  }),
  whole('download_concurrency', 4, clampConcurrency, () => useDownloadSettings.getState().concurrency, (concurrency) => setDownloadSettings({ concurrency })),
  shared<string>({
    keys: ['download_template'],
    get: () => useDownloadSettings.getState().folderTemplate,
    set: (folderTemplate) => setDownloadSettings({ folderTemplate }),
    read: (s) => {
      const template = text(s, 'download_template');
      return template && validFolderTemplate(template) ? template : DEFAULT_FOLDER_TEMPLATE;
    },
    write: (v) => ({ download_template: str(v) }),
  }),
  boolean('sync_downloaded_playlists', true, () => useDownloadSettings.getState().syncDownloadedLists, (syncDownloadedLists) => setDownloadSettings({ syncDownloadedLists })),

  // Who is listening, and what it is shown on.
  shared<ProfileValue>({
    keys: [PROFILE_KEY],
    get: () => {
      const { name, nameIsDefault, photo } = useProfile.getState();
      return { name: nameIsDefault ? '' : name, photo: photo?.startsWith('https://') ? photo : null };
    },
    set: ({ name, photo }) => {
      const profile = useProfile.getState();
      profile.setName(name);
      // A picture that is a file of the phone does not travel: the one here stays (see keepsPhoto).
      if (photo || !keepsPhoto) profile.setPhoto(photo);
    },
    read: (s) => {
      const p = json(text(s, PROFILE_KEY));
      if (!isObj(p) || typeof p.id !== 'string' || !p.id) return undefined;
      const photo = typeof p.photo === 'string' && p.photo ? p.photo : null;
      keepsPhoto = photo !== null && !photo.startsWith('https://');
      return { name: typeof p.name === 'string' && p.nameIsDefault !== true ? p.name.slice(0, MAX_NAME) : '', photo: photo?.startsWith('https://') ? photo : null };
    },
    write: (v, held) => {
      const before = json(text(held, PROFILE_KEY));
      // Without a name or a picture there is no one to send: the phone then keeps its own profile.
      if (!isObj(before) && !v.name && !v.photo) return {} as Settings;
      const { id, createdAt } = useProfile.getState();
      const base: Obj = isObj(before) ? before : { id, partyUserId: null, connectRoom: null, createdAt, migratedFrom: 'none' };
      const phonePhoto = typeof base.photo === 'string' && !base.photo.startsWith('https://') ? base.photo : null;
      return { [PROFILE_KEY]: str(JSON.stringify({ ...base, name: v.name || (base.nameIsDefault === true ? base.name : 'Me'), nameIsDefault: !v.name, photo: v.photo ?? phonePhoto })) };
    },
  }),
  boolean('connect_enabled', true, () => useConnectSettings.getState().enabled, (on) => useConnectSettings.getState().setEnabled(on)),
  shared({
    keys: ['discord_use_details', 'discord_show_audio_quality', 'discord_status', 'discord_activity_type', 'discord_activity_name', 'discord_button_1_text', 'discord_button_1_visible', 'discord_button_2_text', 'discord_button_2_visible'],
    get: () => {
      const o = useDiscordOptions.getState().options;
      return { useDetails: o.useDetails, showAudioQuality: o.showAudioQuality, status: o.status, activityType: o.activityType, activityName: o.activityName, button1Text: o.button1Text, button1Visible: o.button1Visible, button2Text: o.button2Text, button2Visible: o.button2Visible };
    },
    set: (v) => useDiscordOptions.getState().set(v),
    read: (s) => ({
      useDetails: flag(s, 'discord_use_details', false),
      showAudioQuality: flag(s, 'discord_show_audio_quality', true),
      status: oneOf(text(s, 'discord_status'), ['online', 'idle', 'dnd', 'invisible'] as const, 'online'),
      activityType: oneOf(text(s, 'discord_activity_type'), ['listening', 'playing', 'watching', 'competing'] as const, 'listening'),
      activityName: text(s, 'discord_activity_name') ?? '',
      button1Text: text(s, 'discord_button_1_text') ?? '',
      button1Visible: flag(s, 'discord_button_1_visible', true),
      button2Text: text(s, 'discord_button_2_text') ?? '',
      button2Visible: flag(s, 'discord_button_2_visible', true),
    }),
    write: (v) => ({
      discord_use_details: bool(v.useDetails),
      discord_show_audio_quality: bool(v.showAudioQuality),
      discord_status: str(v.status),
      discord_activity_type: str(v.activityType),
      discord_activity_name: str(v.activityName),
      discord_button_1_text: str(v.button1Text),
      discord_button_1_visible: bool(v.button1Visible),
      discord_button_2_text: str(v.button2Text),
      discord_button_2_visible: bool(v.button2Visible),
    }),
  }),
];

/** Set while a profile is read: its picture is a file of the phone, so the one here is left. */
let keepsPhoto = false;

/** Every phone key this app reads and writes. */
export const SHARED_KEYS: string[] = SHARED.flatMap((e) => e.keys);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- What only this app has ------------------------------------------------------------------------------------

function ownSettings(): Obj {
  const p = player();
  const offline = useOfflineSettings.getState();
  const sync = useAutoSyncSettings.getState();
  const apple = useAppleSettings.getState();
  const lyrics = useLyricsSettings.getState();
  const downloads = useDownloadSettings.getState();
  const { photo } = useProfile.getState();
  return {
    volume: p.volume,
    muted: p.muted,
    automixBars: p.automixBars,
    syncSong: p.syncSong,
    translateLyrics: lyrics.translateLyrics,
    romanizeLyrics: lyrics.romanizeLyrics,
    artistArt: apple.artistArt,
    motion: apple.motion,
    motionQuality: apple.motionQuality,
    offlineEnabled: offline.enabled,
    offlineWithLyrics: offline.withLyrics,
    offlineKeepUpdated: offline.keepUpdated,
    autoSync: sync.enabled,
    autoSyncOnDataSaver: sync.alsoOnDataSaver,
    autoQuality: downloads.quality === 'auto',
    downloadLyrics: downloads.downloadLyrics,
    downloadAnimatedArt: downloads.downloadAnimatedArt,
    playFromAddons: useAddons.getState().playFromAddons,
    shareHistory: useHistorySettings.getState().share,
    searches: useRecentSearches.getState().queries,
    recents: useRecents.getState().lists.filter((r) => phoneRecent(r) === null),
    language: chosenLanguage,
    photo: photo?.startsWith('data:image/') ? photo : null,
  };
}

function applyOwn(raw: unknown, file: Settings): void {
  if (!isObj(raw)) return;
  const on = (key: string, set: (value: boolean) => void) => {
    if (typeof raw[key] === 'boolean') set(raw[key] as boolean);
  };
  if (typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1) player().setVolume(raw.volume);
  on('muted', (muted) => player().muted !== muted && player().toggleMute());
  if (typeof raw.automixBars === 'number' && raw.automixBars >= 1 && raw.automixBars <= 64) player().setAutomixBars(Math.round(raw.automixBars));
  on('syncSong', player().setSyncSong);
  // A backup of 0.1.0, which did not write the phone's own key.
  if (raw.font === 'system') display().setFont('system');
  on('translateLyrics', useLyricsSettings.getState().setTranslateLyrics);
  on('romanizeLyrics', useLyricsSettings.getState().setRomanizeLyrics);
  on('artistArt', useAppleSettings.getState().setArtistArt);
  on('motion', useAppleSettings.getState().setMotion);
  if (isMotionQuality(raw.motionQuality)) useAppleSettings.getState().setMotionQuality(raw.motionQuality);
  on('offlineEnabled', useOfflineSettings.getState().setEnabled);
  on('offlineWithLyrics', useOfflineSettings.getState().setWithLyrics);
  on('offlineKeepUpdated', useOfflineSettings.getState().setKeepUpdated);
  on('autoSync', useAutoSyncSettings.getState().setEnabled);
  on('autoSyncOnDataSaver', useAutoSyncSettings.getState().setAlsoOnDataSaver);
  // "Automatic" went to the phone as Lossless: it is that again only if the phone did not change it.
  if (raw.autoQuality === true && text(file, 'audio_quality_download') === 'LOSSLESS') setDownloadSettings({ quality: 'auto' });
  on('downloadLyrics', (downloadLyrics) => setDownloadSettings({ downloadLyrics }));
  on('downloadAnimatedArt', (downloadAnimatedArt) => setDownloadSettings({ downloadAnimatedArt }));
  on('playFromAddons', useAddons.getState().setPlayFromAddons);
  on('shareHistory', useHistorySettings.getState().setShare);
  if (Array.isArray(raw.recents)) {
    const extra = cleanRecents(raw.recents).filter((r) => typeof r.id === 'string' && typeof r.title === 'string');
    const now = useRecents.getState().lists;
    useRecents.setState({ lists: [...now, ...extra.filter((r) => !now.some((n) => recentKey(n) === recentKey(r)))].slice(0, MAX_RECENTS) });
  }
  if (raw.language === null || (typeof raw.language === 'string' && LANGUAGES.includes(raw.language))) keepLanguage(raw.language);
  if (typeof raw.photo === 'string' && raw.photo.startsWith('data:image/') && !useProfile.getState().photo?.startsWith('https://')) useProfile.getState().setPhoto(raw.photo);
}

/** What was searched for: this app keeps the words, the phone what was opened (its titles are the words here). */
function applySearches(file: Settings, own: unknown): void {
  const words = isObj(own) && Array.isArray(own.searches) ? own.searches : null;
  const opened = json(text(file, 'search_history'));
  const queries = words ?? (Array.isArray(opened) ? opened.filter(isObj).map((e) => e.title) : []);
  useRecentSearches.setState({ queries: [...new Set(queries.filter((q): q is string => typeof q === 'string' && !!q.trim()))].slice(0, 10) });
}

function applyDjSets(raw: unknown): void {
  if (!isObj(raw)) return;
  const sets = (v: unknown): SessionEntry[] =>
    Array.isArray(v) ? (v.filter((c) => isObj(c) && typeof c.id === 'string' && typeof c.kind === 'string' && Array.isArray(c.preview) && Array.isArray(c.covers)) as unknown as SessionEntry[]) : [];
  const variants = isObj(raw.variants) ? Object.fromEntries(Object.entries(raw.variants).filter((e): e is [string, number] => typeof e[1] === 'number')) : {};
  useDjSets.setState({ recent: sets(raw.recent), saved: sets(raw.saved), variants });
}

// ---- Both ways -------------------------------------------------------------------------------------------------

/**
 * The settings of a backup written now: the phone's own as it last sent them, with everything both apps have as it is
 * set here. A value that means the same here is left exactly as the phone wrote it.
 */
export function currentSettings(held: Settings): Settings {
  const out: Settings = { ...held };
  for (const entry of SHARED) {
    const value = entry.get();
    if (entry.keys.some((k) => k in held) && same(entry.read(held), value)) continue;
    Object.assign(out, entry.write(value, held));
  }
  out[PC_SETTINGS_KEY] = str(JSON.stringify(ownSettings()));
  return out;
}

export function currentDjSets(): { recent: SessionEntry[]; saved: SessionEntry[]; variants: Record<string, number> } {
  const { recent, saved, variants } = useDjSets.getState();
  return { recent, saved, variants };
}

/** Applies a backup's settings here. One that cannot be applied is skipped: the rest must not be lost to it. */
export function applySettings(file: Settings, djSets: unknown): void {
  if (Object.keys(file).length === 0) return;
  const attempt = (what: string, fn: () => void) => {
    try {
      fn();
    } catch (error) {
      console.warn(`Auden backup: ${what} was not applied`, error);
    }
  };
  for (const entry of SHARED) {
    attempt(entry.keys[0]!, () => {
      const value = entry.read(file);
      if (value !== undefined && !same(value, entry.get())) entry.set(value);
    });
  }
  const own = json(text(file, PC_SETTINGS_KEY));
  attempt('the searches', () => applySearches(file, own));
  attempt('this app’s settings', () => applyOwn(own, file));
  attempt('the DJ’s sets', () => applyDjSets(djSets ?? json(text(file, PC_DJ_SETS_KEY))));
}

/** The name a party is told (Listen Together's nickname), which the phone's backup carries apart from its settings. */
export const currentNickname = deviceNickname;
export function applyNickname(nickname: string): void {
  if (nickname.trim() !== partySettings().nickname.trim()) savePartySettings({ nickname: nickname.trim().slice(0, MAX_NAME) });
}
