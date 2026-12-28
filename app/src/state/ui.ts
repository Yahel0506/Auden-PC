import { create } from 'zustand';

import { prefersReducedMotion } from '@/lib/reduceMotion';
export type SidePanel = 'up-next' | 'lyrics' | null;
export type FullScreenPanel = 'lyrics' | 'queue' | null;
/** What the full-screen player stands on, the phone's three (PlayerTheme: DEFAULT, LEGACY, SIMPLE). */
export const PLAYER_THEMES = ['continuation', 'colors', 'blur'] as const;
export type PlayerTheme = (typeof PLAYER_THEMES)[number];
/** Whether Continuation's colours drift while the music plays. */
export const BACKDROP_MOTIONS = ['static', 'animated'] as const;
export type BackdropMotion = (typeof BACKDROP_MOTIONS)[number];
export type ThemePreference = 'system' | 'light' | 'dark';
export type FullScreenPhase = 'closed' | 'opening' | 'open' | 'closing';

interface UiState {
  /** The right-hand glass panel (report §7); one of Up Next or Lyrics at a time. */
  sidePanel: SidePanel;
  toggleSidePanel: (panel: Exclude<SidePanel, null>) => void;
  closeSidePanel: () => void;
  /** The full-screen player: artwork, controls and lyrics over the artwork's mesh (report §7). */
  fullScreen: boolean;
  fullScreenPhase: FullScreenPhase;
  playerTheme: PlayerTheme;
  setPlayerTheme: (theme: PlayerTheme) => void;
  backdropMotion: BackdropMotion;
  setBackdropMotion: (motion: BackdropMotion) => void;
  /** Remembered right-hand column in the full-screen player; closed by default. */
  fullScreenPanel: FullScreenPanel;
  setFullScreenPanel: (panel: FullScreenPanel) => void;
  setFullScreen: (open: boolean) => void;
  setFullScreenPhase: (phase: FullScreenPhase) => void;
  finishCloseFullScreen: () => void;
  /** The sidebar as a drawer, below 484px where it's otherwise hidden. */
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  /** The sidebar at the width of its icons, with no words. */
  sidebarCompact: boolean;
  setSidebarCompact: (compact: boolean) => void;
  /** The extension install banner, dismissed for this tab only. */
  installBannerDismissed: boolean;
  dismissInstallBanner: () => void;
  /** Appearance: follows the OS ('system'), or forced 'light' / 'dark'. */
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  /** Open modals that push the underlying surface back. */
  modalDepth: number;
  pushModalDepth: () => void;
  popModalDepth: () => void;
  /** Audio Pipeline telemetry sheet opened from QualityBadge (miniplayer or full-screen). */
  /** The song's information, opened by the player's quality bubble. */
  qualityInfoOpen: boolean;
  setQualityInfoOpen: (open: boolean) => void;
  audioPipelineOpen: boolean;
  setAudioPipelineOpen: (open: boolean) => void;
  /** Android-parity Automix overview popup opened from player menu or Mixing label. */
  automixOverviewOpen: boolean;
  setAutomixOverviewOpen: (open: boolean) => void;
  /** Monotonic token bumped by keyboard volume/mute shortcuts to briefly raise the VolumeControl. */
  volumeRevealToken: number;
  revealVolume: () => void;
}

const BANNER_KEY = 'bitchord:install-banner-dismissed';
const THEME_KEY = 'bitchord:theme';
const FS_PANEL_KEY = 'bitchord:fs-panel';
const PLAYER_THEME_KEY = 'bitchord:fs-theme';
const BACKDROP_MOTION_KEY = 'auden:backdrop-motion';
const SIDEBAR_COMPACT_KEY = 'auden:sidebar-compact';

function readInitialFsPanel(): FullScreenPanel {
  const saved = localStorage.getItem(FS_PANEL_KEY);
  return saved === 'lyrics' || saved === 'queue' ? saved : null;
}

/** 0.1.0 had two of its own: Glass was the blurred cover, and Simple, its default, becomes the phone's. */
function readInitialPlayerTheme(): PlayerTheme {
  const saved = localStorage.getItem(PLAYER_THEME_KEY);
  if (saved === 'glassy') return 'blur';
  return PLAYER_THEMES.find((theme) => theme === saved) ?? 'continuation';
}

const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

function resolveTheme(pref: ThemePreference): 'light' | 'dark' {
  return pref === 'system' ? (darkMedia.matches ? 'dark' : 'light') : pref;
}

function applyTheme(pref: ThemePreference, animate: boolean) {
  const resolved = resolveTheme(pref);
  const current = document.documentElement.dataset.theme;
  if (current === resolved) return;
  const commit = () => {
    document.documentElement.dataset.theme = resolved;
  };
  if (animate && typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
    document.startViewTransition(commit);
  } else {
    commit();
  }
}

/** `<html data-sidebar-compact>` narrows the sidebar's column for everything laid out beside it (tokens.css). */
function applySidebarCompact(compact: boolean): void {
  document.documentElement.toggleAttribute('data-sidebar-compact', compact);
}

function readInitialSidebarCompact(): boolean {
  const compact = localStorage.getItem(SIDEBAR_COMPACT_KEY) === '1';
  applySidebarCompact(compact);
  return compact;
}

function readInitialTheme(): ThemePreference {
  const saved = localStorage.getItem(THEME_KEY);
  const pref: ThemePreference = saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark';
  document.documentElement.dataset.theme = resolveTheme(pref);
  return pref;
}

export const useUi = create<UiState>()((set) => ({
  sidePanel: null,
  toggleSidePanel: (panel) => set((s) => ({ sidePanel: s.sidePanel === panel ? null : panel })),
  closeSidePanel: () => set({ sidePanel: null }),
  fullScreen: false,
  fullScreenPhase: 'closed',
  playerTheme: readInitialPlayerTheme(),
  setPlayerTheme: (playerTheme) => {
    localStorage.setItem(PLAYER_THEME_KEY, playerTheme);
    set({ playerTheme });
  },
  backdropMotion: localStorage.getItem(BACKDROP_MOTION_KEY) === 'static' ? 'static' : 'animated',
  setBackdropMotion: (backdropMotion) => {
    localStorage.setItem(BACKDROP_MOTION_KEY, backdropMotion);
    set({ backdropMotion });
  },
  fullScreenPanel: readInitialFsPanel(),
  setFullScreenPanel: (fullScreenPanel) => {
    if (fullScreenPanel) localStorage.setItem(FS_PANEL_KEY, fullScreenPanel);
    else localStorage.removeItem(FS_PANEL_KEY);
    set({ fullScreenPanel });
  },
  setFullScreen: (open) =>
    set((s) => {
      if (open) {
        if (s.fullScreenPhase === 'open' || s.fullScreenPhase === 'opening') return s;
        return { fullScreen: true, fullScreenPhase: 'opening' };
      }
      if (s.fullScreenPhase === 'closed' || s.fullScreenPhase === 'closing') return s;
      return { fullScreen: true, fullScreenPhase: 'closing' };
    }),
  setFullScreenPhase: (phase) => set({ fullScreenPhase: phase, fullScreen: phase !== 'closed' }),
  finishCloseFullScreen: () =>
    set((s) => (s.fullScreenPhase === 'closing' ? { fullScreenPhase: 'closed', fullScreen: false } : s)),
  drawerOpen: false,
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  sidebarCompact: readInitialSidebarCompact(),
  setSidebarCompact: (sidebarCompact) => {
    localStorage.setItem(SIDEBAR_COMPACT_KEY, sidebarCompact ? '1' : '0');
    applySidebarCompact(sidebarCompact);
    set({ sidebarCompact });
  },
  installBannerDismissed: sessionStorage.getItem(BANNER_KEY) === '1',
  dismissInstallBanner: () => {
    sessionStorage.setItem(BANNER_KEY, '1');
    set({ installBannerDismissed: true });
  },
  theme: readInitialTheme(),
  setTheme: (theme) => {
    localStorage.setItem(THEME_KEY, theme);
    applyTheme(theme, true);
    set({ theme });
  },
  modalDepth: 0,
  pushModalDepth: () => set((s) => ({ modalDepth: s.modalDepth + 1 })),
  popModalDepth: () => set((s) => ({ modalDepth: Math.max(0, s.modalDepth - 1) })),
  qualityInfoOpen: false,
  setQualityInfoOpen: (qualityInfoOpen) => set({ qualityInfoOpen }),
  audioPipelineOpen: false,
  setAudioPipelineOpen: (audioPipelineOpen) => set({ audioPipelineOpen }),
  automixOverviewOpen: false,
  setAutomixOverviewOpen: (automixOverviewOpen) => set({ automixOverviewOpen }),
  volumeRevealToken: 0,
  revealVolume: () => set((s) => ({ volumeRevealToken: s.volumeRevealToken + 1 })),
}));

darkMedia.addEventListener('change', () => {
  if (useUi.getState().theme === 'system') applyTheme('system', true);
});

// For browser-driven tests, next to __bcPlayer.
if (import.meta.env.DEV) Object.assign(window, { __bcUi: useUi });
