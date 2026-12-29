import { finishMosaics } from '@/auden/backup/mosaics';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { reasonOf, recheck, useNet, watchNetwork } from '@/auden/offline/state';
import { Onboarding } from '@/auden/onboarding/Onboarding';
import { resumeSession } from '@/party/listenTogether';
import { startPartySync } from '@/party/partySync';
import { useConnectSession } from '@/auden/connect/useConnectSession';
import { useDiscordPresence } from '@/playback/discordPresence';
import { startHistoryReporting } from '@/playback/historyReporting';
import { startPlayRecorder } from '@/auden/stats/recorder';
import { startAudenQuerySync } from '@/auden/db';
import { installLocalLibrary } from '@/auden/library/localResolver';
import { startAutoSync } from '@/auden/playlists/autoSync';
import { JobBanner } from '@/auden/jobs/JobBanner';
import { startLivePresence } from '@/playback/livePresence';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { useSelection } from '@/state/selection';
import { PrefetchLink } from '@/components/PrefetchLink';
import { config } from '@/config';
import { useExtension } from '@/extension/useExtension';
import { isMobileBrowser } from '@/lib/platform';
import { useUi } from '@/state/ui';
import { desktop } from '@/desktop';
import { startConfigSync } from '@/desktopConfigSync';
import { useDesktopPlaybackSync } from '@/desktopPlaybackSync';
import { useQueueClosedByDj } from '@/auden/dj/ui/useDjScreen';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { useRowContextMenu } from './useRowContextMenu';
import { Banner, bannerCardButtonClass } from './Banner';
import { MobileTopBar } from './MobileTopBar';
import { PlayerBar } from './PlayerBar';
import { SelectionBar } from './SelectionBar';
import { SidePanel } from './SidePanel';
import { QualityInfoDialog } from './QualityInfoDialog';
import { startClipDownloads } from '@/playback/clipDownloads';
import { ScrollEdge } from './ScrollEdge';
import { Sidebar } from './Sidebar';
import { TitleBar } from './TitleBar';
import { AudioPipelineDialog } from './AudioPipelineDialog';
import { AutomixOverviewDialog } from './AutomixOverviewDialog';
import { SongInfoDialog } from './SongInfoDialog';
import { NewPlaylistDialog } from '@/auden/playlists/ui/NewPlaylistDialog';
import { SpotifyMatchHost } from './SpotifyMatchDialog';
import { MatchReviewHost } from '@/auden/playlists/ui/MatchReviewDialog';
import { SoftwareUpdateHost } from './UpdateDialog';
import { WhatsNewHost } from './WhatsNewDialog';
import { Toaster } from '@/components/Toaster';
import { FullScreenPlayer } from './fullScreenLoader';
import { installCoverFlight } from './coverFlight';
import { usePageEntrance } from './pageEntrance';
import { isGroupedPath, useRouteMemoryAndScroll } from './navigationMemory';

const mobile = isMobileBrowser();

/**
 * The app frame (report §1): glass sidebar, the scrolling page, the floating
 * player pill, the side panel, and the bottom band when there is one.
 */
/** Separate component so phase changes do not re-render the shell or active page. */
function FullScreenHost() {
  const mounted = useUi((s) => s.fullScreenPhase !== 'closed');
  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <FullScreenPlayer />
    </Suspense>
  );
}
export function AppShell() {
  const navigate = useNavigate();
  // A selection belongs to the page it was made on: moving to another page or tab puts it away.
  const location = useLocation();
  useEffect(() => useSelection.getState().exit(), [location.pathname, location.search]);
  useKeyboardShortcuts();
  useQueueClosedByDj();
  useRowContextMenu();
  useDiscordPresence();
  useConnectSession();
  // Listen Together: pick a party back up after a reload, and keep the player in step with it.
  useEffect(() => {
    resumeSession();
    return startPartySync();
  }, []);
  // Plays into the account's YouTube Music history (Settings › Share Listening Activity).
  useEffect(() => startHistoryReporting(), []);
  // Records local Auden listening independently of account history.
  useEffect(() => startPlayRecorder(), []);
  // Auden's own library: queries over the on-device database are kept fresh.
  useEffect(() => startAudenQuerySync(), []);
  // Local files: tells the player which songs have a file on this device, and keeps that current.
  useEffect(() => installLocalLibrary(), []);
  // Saved copies of YouTube Music / Spotify playlists gain their new songs (at most every 6 h, when the tab is in front).
  useEffect(() => startAutoSync(), []);
  // Spotify Canvas and animated covers kept with downloaded songs, one at a time.
  useEffect(() => startClipDownloads(), []);
  // The covers a restored backup could not draw yet.
  useEffect(() => finishMosaics(), []);
  // Counts this tab in the "listening now" figure beside the phone and PC apps.
  useEffect(() => startLivePresence(), []);
  // Desktop app: mirror settings into the user's Music folder config file.
  useEffect(() => startConfigSync(), []);
  // Desktop app: persist & restore last played track + timestamp (local or YouTube account).
  useDesktopPlaybackSync(navigate);
  const extension = useExtension();
  const bannerDismissed = useUi((s) => s.installBannerDismissed);
  const dismissBanner = useUi((s) => s.dismissInstallBanner);
  const fullScreen = useUi((s) => s.fullScreen);
  const [fullScreenMounted, setFullScreenMounted] = useState(fullScreen);
  if (fullScreen && !fullScreenMounted) setFullScreenMounted(true);
  useEffect(() => { if (!fullScreen) setFullScreenMounted(false); }, [fullScreen]);


  const scrollRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useRouteMemoryAndScroll(scrollRef, contentRef);
  usePageEntrance(contentRef);
  useEffect(() => installCoverFlight(), []);

  // Scale and dim the underlying page imperatively while the full-screen player or a modal is open.
  const canvasRef = useRef<HTMLDivElement>(null);
  const depthRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const apply = (phase: string, modalDepth: number) => {
      const canvas = canvasRef.current;
      const depth = depthRef.current;
      if (!canvas || !depth) return;
      const pushedBack = phase === 'open' || modalDepth > 0;
      const depthActive = phase !== 'closed' || modalDepth > 0;
      canvas.classList.toggle('bg-black', depthActive);
      depth.style.transition = pushedBack
        ? 'transform 0.48s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.36s ease-out'
        : 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s ease-out';
      depth.style.transform = pushedBack ? 'translate3d(0, 0, 0) scale(0.92)' : 'translate3d(0, 0, 0) scale(1)';
      depth.style.opacity = pushedBack ? '0.55' : '1';
      depth.style.borderRadius = depthActive ? '22px' : '0px';
    };
    const init = useUi.getState();
    apply(init.fullScreenPhase, init.modalDepth);
    return useUi.subscribe((s, prev) => {
      if (s.fullScreenPhase !== prev.fullScreenPhase || s.modalDepth !== prev.modalDepth) {
        apply(s.fullScreenPhase, s.modalDepth);
      }
    });
  }, []);

  const offline = useNet(reasonOf);
  useEffect(() => watchNetwork(), []);
  let banner = null;
  if (offline !== 'ONLINE') {
    banner = (
      <Banner
        variant="card"
        title={translateUi('offline.title')}
        detail={translateUi(offline === 'MANUAL' ? 'offline.manual' : offline === 'NO_NETWORK' ? 'offline.no_network' : 'offline.unreachable')}
        action={
          <button type="button" className={bannerCardButtonClass} onClick={() => (offline === 'MANUAL' ? useNet.getState().setManual(false) : recheck())}>
            {translateUi(offline === 'MANUAL' ? 'offline.reconnect' : 'offline.retry')}
          </button>
        }
      />
    );
  } else if (mobile) {
    banner = (
      <Banner
        variant="card"
        title={translateUi('pc.auden_is_better_in_the_app')}
        detail={translateUi('pc.phone_browsers_can_t_run_the')}
        action={
          <a className={bannerCardButtonClass} href={config.androidAppUrl} target="_blank" rel="noreferrer">
            {translateUi('pc.get_the_app')}
          </a>
        }
      />
    );
  } else if (extension.state === 'missing' && !bannerDismissed) {
    banner = (
      <Banner
        variant="card"
        title={translateUi('pc.play_youtube_music_with_the_auden')}
        detail={translateUi('pc.playback_youtube_music_sign_in_spotify')}
        action={
          <PrefetchLink className={bannerCardButtonClass} to="/extension">
            {translateUi('pc.get_the_extension_2')}
          </PrefetchLink>
        }
        onDismiss={dismissBanner}
      />
    );
  }

  // The notice's real height (it can wrap or go away): the player and the pages' bottom room follow it.
  const bannerRef = useRef<HTMLDivElement>(null);
  const [bannerHeight, setBannerHeight] = useState(0);
  const hasBanner = banner !== null;
  useEffect(() => {
    const el = bannerRef.current;
    if (!hasBanner || !el) {
      setBannerHeight(0);
      return;
    }
    const measure = () => setBannerHeight(Math.ceil(el.getBoundingClientRect().height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasBanner]);

  return (
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto]" data-title-bar={desktop && desktop.platform !== 'darwin' ? '' : undefined}>
      <Onboarding />
      {/* macOS draws its own window buttons and menus: only a strip to drag the window by. It takes no clicks: the search field and the back button lie
          under it, and global.css takes every control out of the draggable area. */}
      {desktop?.platform === 'darwin' && (
        <div
          className="pointer-events-none fixed inset-x-0 top-0 z-(--z-web-chrome) h-8"
          style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        />
      )}
      <div className="row-start-1"><TitleBar /></div>
      <div
        ref={canvasRef}
        // clip, not hidden: a hidden box can still be scrolled (by focus or scrollIntoView), and the whole window slid up.
        data-app-canvas=""
        className="relative min-h-0 overflow-clip"
        // With the card up, the player bar and the pages' bottom room move above it (both are :root calc()s, so both are set).
        style={bannerHeight ? ({ '--player-bottom-offset': `${bannerHeight + 8}px`, '--bar-clearance': `calc(var(--player-pill-height) + ${bannerHeight + 8}px + 24px)` } as React.CSSProperties) : undefined}
      >
        <div
          ref={depthRef}
          className="absolute inset-0 origin-center overflow-clip bg-page [contain:strict]"
          style={{
            transform: 'translate3d(0, 0, 0) scale(1)',
            opacity: 1,
            borderRadius: '0px',
            willChange: 'transform, opacity',
          }}
        >
          <Sidebar />
          <MobileTopBar />
          <main
            ref={scrollRef}
            id="scrollable-page"
            data-grouped={isGroupedPath(location.pathname) ? '' : undefined}
            className="absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-contain page-inset pr-(--page-inset-right) pl-(--web-navigation-width) @container/page will-change-[scroll-position] [contain:strict] [scrollbar-gutter:stable] data-grouped:bg-(--set-page) data-tint:bg-(--page-tint) data-tint:transition-[background-color] data-tint:duration-300 data-tint:ease-in max-sm:pt-(--mobile-top-bar-height) max-sm:pl-0"
          >
            <ScrollEdge />
            <div ref={contentRef} className="min-h-full pb-[calc(var(--bar-clearance)+16px)]">
              <Outlet />
            </div>
          </main>
          {/* The page, and its tint, run under the floating sidebar: nothing fades it near the bar. */}
          <SidePanel />
        </div>
        <PlayerBar />
        <SelectionBar />
        {banner && <div ref={bannerRef} className="pointer-events-none absolute inset-x-0 bottom-0 z-(--z-banner)">{banner}</div>}
      </div>
      <div>
        <JobBanner />
      </div>
<FullScreenHost />
      <QualityInfoDialog />
      <AudioPipelineDialog />
      <AutomixOverviewDialog />
      <SongInfoDialog />
      <NewPlaylistDialog />
      <SpotifyMatchHost />
      <MatchReviewHost />
      {config.desktop && <SoftwareUpdateHost />}
      <WhatsNewHost />
      <Toaster />
    </div>
  );
}








