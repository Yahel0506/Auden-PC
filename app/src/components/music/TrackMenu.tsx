import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ChevronLeft, ChevronRight, Minus, MoreHorizontal, Plus, Search, Unlink } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AddToPlaylistIcon,
  AlbumIcon,
  ArtistIcon,
  AutomixIcon,
  CopyLogIcon,
  DislikeFilledIcon,
  DislikeIcon,
  DownloadIcon,
  DownloadedIcon,
  DownloadProgressRing,
  HistoryIcon,
  InfoIcon,
  LikeFilledIcon,
  LikeIcon,
  MusicNoteIcon,
  PlayLastIcon,
  PlayNextIcon,
  RadioIcon,
  RemoveFromPlaylistIcon,
  ShareIcon,
  SleepTimerIcon,
  SlidersIcon,
  UpgradeIcon,
  VideoIcon,
} from '@/components/icons/MenuIcons';
import { type MenuPoint,
  Menu,
  MenuHeader,
  MenuItem,
  MenuQuickAction,
  MenuQuickActions,
  MenuSeparator,
  type MenuPlacement,
} from '@/components/Menu';
import {
  useAddToPlaylist,
  useLikeStatus,
  usePlaylistOptions,
  useRemoveFromHistory,
  useRemoveFromPlaylist,
  useSetDisliked,
  useSetLiked,
  useSignedIn,
} from '@/data/music/queries';
import type { Track } from '@/data/music/types';
import { ensureAddonsLoaded, useAddons } from '@/addons/store';
import { useUpgrades } from '@/addons/upgrade';
import { config } from '@/config';
import { useParty } from '@/party/listenTogether';
import {
  cancelDownload,
  clearDownloadFailure,
  downloadTrack,
  removeDownloadedTrack,
  useDownloads,
  verifyDownloadedTrack,
} from '@/playback/download';
import type { QueueSource } from '@/playback/queue/timeline';
import {
  formatLyricsOffset,
  LYRICS_OFFSET_STEP_MS,
  MAX_LYRICS_OFFSET_MS,
  MIN_LYRICS_OFFSET_MS,
  useLyricsSettings,
} from '@/lyrics/settings';
import {
  cancelSleepTimer,
  CUSTOM_MAX,
  CUSTOM_MIN,
  CUSTOM_STEP,
  formatCountdown,
  setCustomMinutes,
  setSleepFadeOut,
  sleepAfterThisSong,
  sleepDuration,
  SLEEP_PRESETS,
  startSleepTimer,
  useSleepTimer,
} from '@/playback/sleepTimer';
import { useTrackLog } from '@/playback/trackLog';
import { useVersionSwitch, versionsOf } from '@/playback/versionSwitch';
import { PillLoader } from '@/components/PillLoader';
import { describeStream } from '@/shell/NerdStats';
import { albumPageFor, artistPageFor } from '@/shell/nowPlayingLinks';
import { openSongInfo } from '@/shell/SongInfoDialog';
import { convertVersion, revertToOriginal, upgradeQuality, usePlayer } from '@/state/player';
import { copyText, toast } from '@/state/toast';
import { useUi } from '@/state/ui';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { DevicePlaylistChoices } from '@/auden/playlists/ui/DevicePlaylistChoices';
import { TRACK_MENU_OPEN } from '@/shell/useRowContextMenu';
import { setDeviceLiked, useDeviceLiked, usesDeviceLikes } from '@/auden/library/deviceLikes';
import { audenKey } from '@/auden/db/queries';
import { tracks } from '@/auden/db/dao';
import { unlinkMatch } from '@/auden/library/unlink';
import { useMatchDialog } from '@/data/spotify/matchDialog';
import { localRowIdOf, sourceOf } from '@/playback/source';

export type TrackMenuVariant = 'outside' | 'now-playing';

const isAddonKey = (videoId: string) => videoId.startsWith('src:');

/** The link YouTube Music's own Share gives. */
const shareUrl = (videoId: string) => `https://music.youtube.com/watch?v=${videoId}`;

export function PlaylistChoices({
  videoId,
  onDone,
  onBack,
}: {
  videoId: string | string[];
  onDone: () => void;
  /** Left out when the choices follow others that already have a way back. */
  onBack?: () => void;
}) {
  const firstId = Array.isArray(videoId) ? (videoId[0] ?? '') : videoId;
  const options = usePlaylistOptions(firstId, Boolean(firstId));
  const add = useAddToPlaylist();
  const count = Array.isArray(videoId) ? videoId.length : 1;
  return (
    <>
      {onBack && (
        <>
          <MenuItem icon={<ChevronLeft size={14} />} onSelect={onBack}>
            {translateUi('device_playlist_choices.back')}
          </MenuItem>
          <MenuSeparator />
        </>
      )}
      <MenuHeader>{translateUi('selection.add_to_playlist')}</MenuHeader>
      {options.isPending && (
        <MenuItem disabled onSelect={() => {}}>
          {translateUi('track_menu.loading')}
        </MenuItem>
      )}
      {options.isError && (
        <MenuItem disabled onSelect={() => {}}>
          {translateUi('track_menu.playlists_load_failed')}
        </MenuItem>
      )}
      {options.data?.length === 0 && (
        <MenuItem disabled onSelect={() => {}}>
          {translateUi('track_menu.no_playlists')}
        </MenuItem>
      )}
      {options.data?.map((option) => (
        <MenuItem
          key={option.playlistId}
          onSelect={() => {
            add.mutate(
              { playlistId: option.playlistId, videoId },
              {
                onSuccess: () =>
                  toast(count > 1 ? translateUi('track_menu.added_songs_to_playlist', { count, title: option.title }) : translateUi('track_menu.added_to_playlist', { title: option.title })),
                onError: () => toast(translateUi('track_menu.add_to_playlist_failed', { title: option.title })),
              },
            );
            onDone();
          }}
        >
          {option.title}
        </MenuItem>
      ))}
    </>
  );
}

/** "12:04 left", ticking while the submenu is open. */
function useSleepRemaining(): number | null {
  const endsAt = useSleepTimer((s) => s.endsAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt === null) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [endsAt]);
  return endsAt === null ? null : endsAt - now;
}

/** Android's SleepTimerPicker: presets, After this song, Custom, Fade out, and Turn off while one runs. */
function SleepTimerChoices({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const afterTrack = useSleepTimer((s) => s.afterTrack);
  const fadeOut = useSleepTimer((s) => s.fadeOut);
  const customMinutes = useSleepTimer((s) => s.customMinutes);
  const remaining = useSleepRemaining();
  const running = remaining !== null || afterTrack;
  const choose = (minutes: number) => {
    startSleepTimer(minutes);
    toast(translateUi('track_menu.sleep_timer_set', { duration: sleepDuration(minutes) }));
    onDone();
  };

  return (
    <>
      <MenuItem icon={<ChevronLeft size={14} />} onSelect={onBack}>
        {translateUi('device_playlist_choices.back')}
      </MenuItem>
      <MenuSeparator />
      <MenuHeader>
        {remaining !== null ? translateUi('track_menu.sleep_timer_left', { time: formatCountdown(remaining) }) : afterTrack ? translateUi('track_menu.sleep_timer_after_song') : translateUi('track_menu.sleep_timer')}
      </MenuHeader>
      <MenuItem
        checked={afterTrack}
        onSelect={() => {
          sleepAfterThisSong();
          toast(translateUi('track_menu.sleep_stops_after_song'));
          onDone();
        }}
      >
        {translateUi('track_menu.after_this_song')}
      </MenuItem>
      {SLEEP_PRESETS.map((minutes) => (
        <MenuItem key={minutes} checked={false} onSelect={() => choose(minutes)}>
          {sleepDuration(minutes)}
        </MenuItem>
      ))}
      <div className="flex items-center gap-2 squircle-[9px] px-2 py-1">
        <span className="inline-grid w-3.5 flex-none" />
        <button
          className="min-w-0 flex-1 truncate squircle-[7px] py-0.5 text-start type-body text-primary hover:bg-quinary"
          onClick={() => choose(customMinutes)}
        >
          {translateUi('track_menu.sleep_custom', { duration: sleepDuration(customMinutes) })}
        </button>
        <button
          className="grid size-6 flex-none place-items-center rounded-full text-secondary hover:bg-quinary hover:text-primary disabled:opacity-40"
          aria-label={translateUi('track_menu.shorter')}
          disabled={customMinutes <= CUSTOM_MIN}
          onClick={() => setCustomMinutes(customMinutes - CUSTOM_STEP)}
        >
          <Minus size={13} />
        </button>
        <button
          className="grid size-6 flex-none place-items-center rounded-full text-secondary hover:bg-quinary hover:text-primary disabled:opacity-40"
          aria-label={translateUi('track_menu.longer')}
          disabled={customMinutes >= CUSTOM_MAX}
          onClick={() => setCustomMinutes(customMinutes + CUSTOM_STEP)}
        >
          <Plus size={13} />
        </button>
      </div>
      <MenuSeparator />
      <MenuItem checked={fadeOut} description={translateUi('track_menu.fade_out_hint')} onSelect={() => setSleepFadeOut(!fadeOut)}>
        {translateUi('track_menu.fade_out')}
      </MenuItem>
      {running && (
        <MenuItem
          destructive
          checked={false}
          onSelect={() => {
            cancelSleepTimer();
            toast(translateUi('track_menu.sleep_timer_off'));
            onDone();
          }}
        >
          {translateUi('track_menu.turn_off_timer')}
        </MenuItem>
      )}
    </>
  );
}

/** Android's LyricsOffsetSheet as a subpage of the player's three-dot menu. */
function LyricsOffsetChoices({ onBack }: { onBack: () => void }) {
  const offsetMs = useLyricsSettings((s) => s.lyricsOffsetMs);
  const setOffsetMs = useLyricsSettings((s) => s.setLyricsOffsetMs);
  const [dragging, setDragging] = useState(false);

  const fraction =
    (offsetMs - MIN_LYRICS_OFFSET_MS) / (MAX_LYRICS_OFFSET_MS - MIN_LYRICS_OFFSET_MS);

  const updateFromClientX = (clientX: number, rect: DOMRect) => {
    if (rect.width <= 0) return;
    const f = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = MIN_LYRICS_OFFSET_MS + f * (MAX_LYRICS_OFFSET_MS - MIN_LYRICS_OFFSET_MS);
    setOffsetMs(Math.round(raw / LYRICS_OFFSET_STEP_MS) * LYRICS_OFFSET_STEP_MS);
  };

  return (
    <>
      <MenuItem icon={<ChevronLeft size={14} />} onSelect={onBack}>
        {translateUi('device_playlist_choices.back')}
      </MenuItem>
      <MenuSeparator />
      <div className="px-2.5 pt-1 pb-2">
        <div className="type-[700_15px/19px] text-primary">{translateUi('lyrics_panel.offset')}</div>
        <p className="mt-0.5 type-caption-1 text-secondary">{translateUi('track_menu.lyrics_offset_hint')}</p>

        <div className="mt-3 squircle-[14px] bg-quinary px-2.5 py-3 text-center">
          <div className="type-[600_21px/26px] tabular-nums text-primary" data-testid="lyrics-offset-readout">
            {formatLyricsOffset(offsetMs)}
          </div>
          <div className="mt-2.5 flex items-center gap-1.5">
            <button
              type="button"
              className="grid size-7 flex-none place-items-center rounded-full text-primary/85 transition-colors hover:bg-quaternary disabled:opacity-25"
              aria-label={translateUi('track_menu.lyrics_offset_decrease')}
              disabled={offsetMs <= MIN_LYRICS_OFFSET_MS}
              onClick={() => setOffsetMs(offsetMs - LYRICS_OFFSET_STEP_MS)}
            >
              <Minus size={14} strokeWidth={2.2} />
            </button>
            <div
              role="slider"
              tabIndex={0}
              aria-label={translateUi('lyrics_panel.offset')}
              aria-valuemin={MIN_LYRICS_OFFSET_MS}
              aria-valuemax={MAX_LYRICS_OFFSET_MS}
              aria-valuenow={offsetMs}
              aria-valuetext={formatLyricsOffset(offsetMs)}
              data-dragging={dragging || undefined}
              className="group/offset flex h-7 flex-1 cursor-pointer touch-none items-center outline-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setDragging(true);
                updateFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onPointerMove={(e) => {
                if (dragging) updateFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onPointerUp={() => setDragging(false)}
              onPointerCancel={() => setDragging(false)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.stopPropagation();
                  e.preventDefault();
                  setOffsetMs(offsetMs - LYRICS_OFFSET_STEP_MS);
                } else if (e.key === 'ArrowRight') {
                  e.stopPropagation();
                  e.preventDefault();
                  setOffsetMs(offsetMs + LYRICS_OFFSET_STEP_MS);
                } else if (e.key === 'Home') {
                  e.stopPropagation();
                  e.preventDefault();
                  setOffsetMs(MIN_LYRICS_OFFSET_MS);
                } else if (e.key === 'End') {
                  e.stopPropagation();
                  e.preventDefault();
                  setOffsetMs(MAX_LYRICS_OFFSET_MS);
                }
              }}
            >
              <div className="relative h-1.5 w-full overflow-hidden rounded-pill bg-quaternary transition-[height] duration-120 ease-out group-hover/offset:h-2.5 group-data-dragging/offset:h-2.5">
                <div
                  className="h-full rounded-pill bg-primary/90"
                  style={{ width: `${Math.max(4, fraction * 100)}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              className="grid size-7 flex-none place-items-center rounded-full text-primary/85 transition-colors hover:bg-quaternary disabled:opacity-25"
              aria-label={translateUi('track_menu.lyrics_offset_increase')}
              disabled={offsetMs >= MAX_LYRICS_OFFSET_MS}
              onClick={() => setOffsetMs(offsetMs + LYRICS_OFFSET_STEP_MS)}
            >
              <Plus size={14} strokeWidth={2.2} />
            </button>
          </div>
        </div>

        <div className="mt-2.5 flex justify-center">
          <button
            type="button"
            disabled={offsetMs === 0}
            className={`rounded-pill px-4 py-1.5 type-caption-1 font-medium transition-colors ${
              offsetMs === 0
                ? 'cursor-default text-primary/35'
                : 'cursor-pointer text-primary/85 hover:bg-quinary'
            }`}
            onClick={() => setOffsetMs(0)}
          >
            {translateUi('lyrics_panel.reset')}
          </button>
        </div>
      </div>
    </>
  );
}

function QuickActionsGroup({ track, signedIn, nowPlaying }: { track: Track; signedIn: boolean; nowPlaying: boolean }) {
  const ownSong = !isAddonKey(track.videoId);
  const status = useLikeStatus(signedIn && ownSong ? track.videoId : null);
  const setLiked = useSetLiked();
  const setDisliked = useSetDisliked();
  const liked = status.data === 'LIKE';
  const disliked = status.data === 'DISLIKE';
  const rated = signedIn && ownSong && !usesDeviceLikes(track.videoId, signedIn);
  // A guest, a local file or an addon song is liked on the device (the "Liked songs" playlist), never on an account.
  const onDeviceOnly = !rated && usesDeviceLikes(track.videoId, signedIn);
  const deviceLiked = useDeviceLiked(track.videoId).data === true;

  return (
    <MenuQuickActions>
      {onDeviceOnly && (
        <MenuQuickAction
          icon={deviceLiked ? <LikeFilledIcon size={20} /> : <LikeIcon size={20} />}
          label={deviceLiked ? translateUi('track_menu.liked') : translateUi('selection.like')}
          active={deviceLiked}
          onSelect={() => void setDeviceLiked(track, !deviceLiked)}
        />
      )}
      {rated && (
        <MenuQuickAction
          icon={liked ? <LikeFilledIcon size={20} /> : <LikeIcon size={20} />}
          label={liked ? translateUi('track_menu.liked') : translateUi('selection.like')}
          active={liked}
          disabled={status.isPending || setLiked.isPending}
          onSelect={() =>
            setLiked.mutate(
              { videoId: track.videoId, liked: !liked },
              { onError: () => toast(translateUi('track_menu.likes_failed')) },
            )
          }
        />
      )}
      {rated && (
        <MenuQuickAction
          icon={disliked ? <DislikeFilledIcon size={20} /> : <DislikeIcon size={20} />}
          label={disliked ? translateUi('track_menu.disliked') : translateUi('track_menu.dislike')}
          active={disliked}
          disabled={status.isPending || setDisliked.isPending}
          onSelect={() => {
            setDisliked.mutate(
              { videoId: track.videoId, disliked: !disliked },
              { onError: () => toast(translateUi('track_menu.rating_failed')) },
            );
            // The phone's rule: disliking the song that's playing moves on from it.
            if (!disliked && nowPlaying && usePlayer.getState().nowPlaying?.videoId === track.videoId) {
              usePlayer.getState().next();
            }
          }}
        />
      )}
      <MenuQuickAction
        icon={<ShareIcon size={20} />}
        label={translateUi('track_menu.share')}
        disabled={!ownSong}
        onSelect={() => void copyText(shareUrl(track.videoId), translateUi('track_menu.link_copied'))}
      />
    </MenuQuickActions>
  );
}

/**
 * The playing song's own rows: which copy ("Revert to Original" over an
 * addon's, "Upgrade Quality" over YouTube's) and which cut ("Convert to Audio"
 * / "Convert to Video").
 */
function NowPlayingItems({ track, onClose }: { track: Track; onClose: () => void }) {
  const stream = usePlayer((s) => (s.nowPlaying?.videoId === track.videoId ? s.nowPlaying.stream : null));
  const current = usePlayer((s) => s.nowPlaying?.videoId === track.videoId);
  const addonsOn = useAddons((s) => s.playFromAddons && s.sources.some((source) => source.enabled));
  const upgrading = useUpgrades((s) => s.upgrading.includes(track.videoId));
  const noBetter = useUpgrades((s) => s.noBetter?.videoId === track.videoId);
  const inParty = useParty((s) => !!s.code);
  const ownSong = !isAddonKey(track.videoId);
  // The addon list loads lazily; the row needs it to know addons are set up.
  useEffect(() => void ensureAddonsLoaded(), []);
  const versions = useQuery({
    queryKey: ['versions', track.videoId],
    queryFn: () => versionsOf(track),
    enabled: current && ownSong && !inParty,
    staleTime: Infinity,
    retry: false,
  });
  const switching = useVersionSwitch((s) => s.switching === track.videoId);
  const missing = useVersionSwitch((s) => s.missing.includes(track.videoId));
  if (!current || !ownSong) return null;

  const isVideo = versions.data?.isVideo ?? !track.album;
  const onAddon = stream?.mode === 'addon';
  const copyRow = config.desktop && (addonsOn || onAddon);
  const versionRow = !inParty;
  if (!copyRow && !versionRow) return null;

  const upgrade = async () => {
    onClose();
    toast(translateUi('track_menu.upgrade_searching'));
    const upgraded = await upgradeQuality();
    if (upgraded === true) toast(translateUi('track_menu.upgraded'));
    else if (upgraded === false) toast(translateUi('track_menu.no_better_copy'));
    else toast(translateUi('track_menu.nothing_to_upgrade'));
  };

  return (
    <>
      <MenuSeparator />
      {copyRow &&
        (onAddon ? (
          <MenuItem
            icon={<UpgradeIcon size={17} />}
            description={stream?.client ? translateUi('track_menu.playing_from', { client: stream.client }) : null}
            onSelect={() => {
              onClose();
              toast(revertToOriginal() ? translateUi('track_menu.back_to_original') : translateUi('track_menu.revert_failed'));
            }}
          >
            {translateUi('track_menu.revert_to_original')}
          </MenuItem>
        ) : (
          <MenuItem
            icon={<UpgradeIcon size={17} />}
            description={isVideo ? translateUi('track_menu.music_video_hint') : stream ? null : translateUi('track_menu.waiting_for_stream')}
            disabled={upgrading || noBetter || isVideo || !stream}
            onSelect={() => void upgrade()}
          >
            {upgrading ? translateUi('track_menu.upgrading') : noBetter ? translateUi('track_menu.no_better_copy') : translateUi('track_menu.upgrade_quality')}
          </MenuItem>
        ))}
      {versionRow && (
        <MenuItem
          icon={switching ? <PillLoader size={17} /> : isVideo ? <MusicNoteIcon size={17} /> : <VideoIcon size={17} />}
          disabled={versions.isPending || switching || missing}
          onSelect={() => (onClose(), void convertVersion())}
        >
          {switching
            ? translateUi('track_menu.converting')
            : missing
              ? isVideo
                ? translateUi('track_menu.no_audio_version')
                : translateUi('track_menu.no_video_version')
              : isVideo
                ? translateUi('track_menu.convert_to_audio')
                : translateUi('track_menu.convert_to_video')}
        </MenuItem>
      )}
    </>
  );
}

/** The phone's Copy log: this track's log lines, then its stats for nerds. */
function copyLog(track: Track) {
  const np = usePlayer.getState().nowPlaying;
  const ids = new Set([track.videoId, ...(np?.videoId === track.videoId ? (np.aliasVideoIds ?? []) : [])]);
  const lines = useTrackLog.getState().lines.filter((line) => line.about && ids.has(line.about));
  const text = [
    `${track.title} — ${track.artists.map((a) => a.name).join(', ')} (${track.videoId})`,
    ...lines.map((line) => `+${(line.t / 1000).toFixed(3)}s ${line.level.toUpperCase()[0]} ${line.message}`),
  ];
  if (np && np.videoId === track.videoId) {
    text.push('', translateUi('track_menu.log_stats_heading'));
    const stream = describeStream(np);
    if (stream) text.push(translateUi('track_menu.log_stream', { value: stream }));
    if (np.streamInfo) text.push(translateUi('track_menu.log_info', { value: np.streamInfo }));
    if (np.format) text.push(translateUi('track_menu.log_format', { value: np.format }));
    if (np.loudnessDb != null) text.push(translateUi('track_menu.log_loudness', { db: np.loudnessDb.toFixed(1) }));
  }
  void copyText(text.join('\n'), translateUi('track_menu.log_copied', { count: lines.length }));
}

/** Android-parity Download row: stays open to show live progress ring + %, flips to Downloaded, then auto-collapses. */
function DownloadMenuRow({ track, onClose }: { track: Track; onClose: () => void }) {
  const downloading = useDownloads((s) => s.active[track.videoId]);
  const downloadedPath = useDownloads((s) => s.downloaded[track.videoId]);
  const failure = useDownloads((s) => s.failed[track.videoId]);
  const wasDownloading = useRef(false);

  useEffect(() => {
    void verifyDownloadedTrack(track.videoId);
    return () => clearDownloadFailure(track.videoId);
  }, [track.videoId]);

  useEffect(() => {
    if (downloading !== undefined) {
      wasDownloading.current = true;
      return;
    }
    if (wasDownloading.current && downloadedPath && !failure) {
      wasDownloading.current = false;
      const timer = setTimeout(onClose, 850);
      return () => clearTimeout(timer);
    }
    wasDownloading.current = false;
  }, [downloading, downloadedPath, failure, onClose]);

  if (downloading !== undefined) {
    const pct = downloading > 0 ? `${Math.round(downloading * 100)}%` : undefined;
    return (
      <MenuItem
        icon={
          <span className="text-primary">
            <DownloadProgressRing fraction={downloading} size={17} />
          </span>
        }
        trailing={pct ? <span className="type-caption-1 font-semibold text-primary tabular-nums">{pct}</span> : undefined}
        onSelect={() => cancelDownload(track.videoId)}
      >
        {translateUi('track_menu.downloading')}
      </MenuItem>
    );
  }

  if (failure) {
    return (
      <MenuItem
        icon={<AlertCircle size={17} className="text-red" />}
        trailing={<span className="type-caption-1 font-semibold text-red">{translateUi('track_menu.retry')}</span>}
        description={failure}
        onSelect={() => void downloadTrack(track)}
      >
        {translateUi('track_menu.download_failed')}
      </MenuItem>
    );
  }

  if (downloadedPath) {
    return (
      <MenuItem
        icon={
          <span className="text-primary">
            <DownloadedIcon size={17} />
          </span>
        }
        trailing={<span className="type-caption-1 font-medium text-primary">{translateUi('track_menu.remove')}</span>}
        onSelect={() => {
          onClose();
          void removeDownloadedTrack(track.videoId);
        }}
      >
        {translateUi('track_menu.downloaded')}
      </MenuItem>
    );
  }

  return (
    <MenuItem icon={<DownloadIcon size={17} />} onSelect={() => void downloadTrack(track)}>
      {translateUi('track_menu.download')}
    </MenuItem>
  );
}

/**
 * Unlinks a local song from the YouTube Music song it was matched to, with Undo on the toast (Android 2.1: "Unlink a
 * wrong match"). Shown only for a file that is linked to a streamed version.
 */
function UnlinkMenuItem({ track, onClose }: { track: Track; onClose: () => void }) {
  const rowId = Number(localRowIdOf(track.videoId) ?? Number.NaN);
  const row = useQuery({
    queryKey: audenKey('track', 'row', rowId),
    queryFn: () => tracks.get(rowId),
    enabled: sourceOf(track) === 'local' && Number.isFinite(rowId),
  });
  if (!row.data?.videoId) return null;
  return (
    <MenuItem icon={<Unlink size={17} />} onSelect={() => (onClose(), void unlinkWithUndo(rowId))}>
      {translateUi('track_menu.unlink_wrong_match')}
    </MenuItem>
  );
}

async function unlinkWithUndo(rowId: number): Promise<void> {
  let undo: (() => Promise<void>) | null;
  try {
    undo = await unlinkMatch(rowId);
  } catch {
    undo = null;
  }
  const restore = undo;
  if (!restore) {
    toast(translateUi('track_menu.unlink_failed'));
    return;
  }
  toast(translateUi('track_menu.unlinked'), {
    label: translateUi('track_menu.unlink_undo'),
    run: () => void restore().catch(() => toast(translateUi('match_review.failed'))),
  });
}

function TrackMenuItems({
  track,
  variant,
  source,
  onClose,
}: {
  track: Track;
  variant: TrackMenuVariant;
  source?: QueueSource | null;
  onClose: () => void;
}) {
  const [view, setView] = useState<'main' | 'playlists' | 'sleep-timer' | 'lyrics-offset'>('main');
  const signedIn = useSignedIn();
  const automix = usePlayer((s) => s.automix);
  const lyricsOffsetMs = useLyricsSettings((s) => s.lyricsOffsetMs);
  const sleepEndsAt = useSleepTimer((s) => s.endsAt);
  const sleepAfterTrack = useSleepTimer((s) => s.afterTrack);
  const navigate = useNavigate();
  const removeFromPlaylist = useRemoveFromPlaylist();
  const removeFromHistory = useRemoveFromHistory();

  if (view === 'playlists') {
    return (
      <>
        <DevicePlaylistChoices tracks={[track]} onDone={onClose} onBack={() => setView('main')} />
        {signedIn && !isAddonKey(track.videoId) && (
          <>
            <MenuSeparator />
            <PlaylistChoices videoId={track.videoId} onDone={onClose} />
          </>
        )}
      </>
    );
  }
  if (view === 'sleep-timer') {
    return <SleepTimerChoices onBack={() => setView('main')} onDone={onClose} />;
  }
  if (view === 'lyrics-offset') {
    return <LyricsOffsetChoices onBack={() => setView('main')} />;
  }
  // A Spotify row with no YouTube Music song yet has nothing to queue, like or look lyrics up for: only its match can be fixed.
  if (track.spotifyId && track.unavailable) {
    return (
      <MenuItem icon={<Search size={17} />} onSelect={() => (onClose(), useMatchDialog.getState().show(track))}>
        {translateUi('track_menu.fix_spotify_match')}
      </MenuItem>
    );
  }

  const { playNext, addToQueue, startRadio } = usePlayer.getState();
  const nowPlaying = variant === 'now-playing';
  const isAddonTrack = isAddonKey(track.videoId);
  // A file of this computer: nothing to download, and YouTube has no station for it.
  const onDevice = localRowIdOf(track.videoId) !== null || track.videoId.startsWith('disk:');
  const removal = !nowPlaying && signedIn && !isAddonTrack ? (track.removal ?? null) : null;
  const historyToken =
    !nowPlaying && signedIn && !isAddonTrack && (track.historyToken ?? null) && (!source || source.type === 'library')
      ? track.historyToken!
      : null;
  const artistNames = track.artists.map((a) => a.name).filter(Boolean).join(', ');
  const showAlbum = !isAddonTrack && Boolean(track.album?.id || track.album?.name || nowPlaying);
  const showArtist = !isAddonTrack && track.artists.length > 0;
  const fallbackQuery = [track.title, artistNames].filter(Boolean).join(' ');

  /** Opens a page whose address may need a lookup first; the full player closes as the route changes. */
  const go = (resolve: () => Promise<string>) => {
    onClose();
    resolve()
      .then((href) => {
        useUi.getState().setFullScreen(false);
        navigate(href);
      })
      .catch(() => toast(translateUi('track_menu.open_failed')));
  };

  return (
    <>
      <QuickActionsGroup track={track} signedIn={signedIn} nowPlaying={nowPlaying} />

      {nowPlaying && <NowPlayingItems track={track} onClose={onClose} />}

      <MenuSeparator />
      <MenuItem icon={<AddToPlaylistIcon size={17} />} trailing={<ChevronRight size={14} />} onSelect={() => setView('playlists')}>
        {translateUi('selection.add_to_playlist')}
      </MenuItem>
      {removal && (
        <MenuItem
          icon={<RemoveFromPlaylistIcon size={17} />}
          onSelect={() => {
            onClose();
            removeFromPlaylist.mutate(
              { playlistId: removal.playlistId, videoId: track.videoId, setVideoId: removal.setVideoId },
              {
                onSuccess: () => toast(translateUi('track_menu.removed_from_playlist')),
                onError: () => toast(translateUi('track_menu.remove_from_playlist_failed')),
              },
            );
          }}
        >
          {translateUi('track_menu.remove_from_this_playlist')}
        </MenuItem>
      )}

      <MenuSeparator />
      {!isAddonTrack && !onDevice && (
        <MenuItem
          icon={<RadioIcon size={17} />}
          onSelect={() => {
            onClose();
            startRadio(track).catch(() => toast(translateUi('track_menu.radio_failed')));
          }}
        >
          {translateUi('track_menu.start_radio')}
        </MenuItem>
      )}
      <MenuItem icon={<PlayNextIcon size={17} />} onSelect={() => (onClose(), playNext([track]), toast(translateUi('selection.toast_playing_next')))}>
        {translateUi('selection.play_next')}
      </MenuItem>
      <MenuItem icon={<PlayLastIcon size={17} />} onSelect={() => (onClose(), addToQueue([track]), toast(translateUi('selection.toast_added_to_queue')))}>
        {translateUi('selection.add_to_queue')}
      </MenuItem>
      {!onDevice && <DownloadMenuRow track={track} onClose={onClose} />}
      {historyToken && (
        <MenuItem
          icon={<HistoryIcon size={17} />}
          onSelect={() => {
            onClose();
            removeFromHistory.mutate({ token: historyToken }, {
              onSuccess: () => toast(translateUi('track_menu.removed_from_history')),
              onError: () => toast(translateUi('track_menu.remove_from_history_failed')),
            });
          }}
        >
          {translateUi('track_menu.remove_from_history')}
        </MenuItem>
      )}
      {track.spotifyId && (
        <MenuItem icon={<Search size={17} />} onSelect={() => (onClose(), useMatchDialog.getState().show(track))}>
          {translateUi('track_menu.fix_spotify_match')}
        </MenuItem>
      )}
      <UnlinkMenuItem track={track} onClose={onClose} />

      <MenuSeparator />
      {showArtist && (
        <MenuItem
          icon={<ArtistIcon size={17} />}
          description={artistNames || null}
          onSelect={() => go(() => artistPageFor(track.videoId, track.artists[0]!))}
        >
          {translateUi('track_menu.open_artist')}
        </MenuItem>
      )}
      {showAlbum && (
        <MenuItem
          icon={<AlbumIcon size={17} />}
          description={track.album?.name ?? null}
          onSelect={() => go(() => albumPageFor(track.videoId, track.album, fallbackQuery))}
        >
          {translateUi('track_menu.open_album')}
        </MenuItem>
      )}
      <MenuItem icon={<InfoIcon size={17} />} onSelect={() => (onClose(), openSongInfo(track))}>
        {translateUi('track_menu.song_info')}
      </MenuItem>

      {nowPlaying && (
        <>
          <MenuSeparator />
          <MenuItem
            icon={<SlidersIcon size={17} />}
            description={lyricsOffsetMs !== 0 ? formatLyricsOffset(lyricsOffsetMs) : null}
            trailing={<ChevronRight size={14} />}
            onSelect={() => setView('lyrics-offset')}
          >
            {translateUi('lyrics_panel.offset')}
          </MenuItem>
          <MenuItem
            icon={<SleepTimerIcon size={17} />}
            description={sleepEndsAt !== null ? translateUi('track_menu.on') : sleepAfterTrack ? translateUi('track_menu.after_this_song') : null}
            trailing={<ChevronRight size={14} />}
            onSelect={() => setView('sleep-timer')}
          >
            {translateUi('track_menu.sleep_timer')}
          </MenuItem>
          {automix && (
            <MenuItem icon={<AutomixIcon size={17} />} onSelect={() => (onClose(), useUi.getState().setAutomixOverviewOpen(true))}>
              {translateUi('track_menu.automix_overview')}
            </MenuItem>
          )}
          <MenuItem icon={<CopyLogIcon size={17} />} onSelect={() => (onClose(), copyLog(track))}>
            {translateUi('track_menu.copy_log')}
          </MenuItem>
        </>
      )}
    </>
  );
}

/**
 * The ⋯ button for a track: `'now-playing'` (miniplayer & full-screen player)
 * or `'outside'` (track rows, cards, and search results), matching Android's
 * SongActionsMenu without "Remove from cache".
 */
export function TrackMenu({
  track,
  className,
  placement,
  variant = 'outside',
  source,
  onOpenChange,
  clearBar = false,
}: {
  track: Track;
  className?: string;
  /** Where the menu opens from the button; the player's sit at the bottom of the window. */
  placement?: MenuPlacement;
  /** Now Playing (PlayerBar + FullScreenPlayer) vs Outside Playing Now (rows/cards/search). */
  variant?: TrackMenuVariant;
  /** Optional container context for playlist/history-specific actions. */
  source?: QueueSource | null;
  /** Told when the menu opens and closes; most mounts don't need to know. */
  onOpenChange?: (open: boolean) => void;
  /** The button lives in the floating PlayerBar: the menu opens above the whole pill. */
  clearBar?: boolean;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  const close = useCallback(() => (setAnchor(null), setAt(null)), []);
  // A right click or the Menu key on the song's row opens this menu where it happened (shell/useRowContextMenu).
  useEffect(() => {
    const el = button.current;
    if (!el) return;
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ anchor?: HTMLElement; at?: MenuPoint }>).detail;
      setAt(detail?.at ?? null);
      setAnchor(detail?.anchor ?? el);
    };
    el.addEventListener(TRACK_MENU_OPEN, onOpen);
    return () => el.removeEventListener(TRACK_MENU_OPEN, onOpen);
  }, []);
  useEffect(() => {
    onOpenChange?.(anchor !== null);
  }, [anchor, onOpenChange]);

  return (
    <>
      <button
        ref={button}
        data-track-menu
        className={className}
        aria-label={translateUi('track_menu.more_options', { title: track.title })}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-open={anchor !== null || undefined}
        onClick={(event) => {
          event.stopPropagation();
          setAt(null);
          setAnchor(anchor ? null : event.currentTarget);
        }}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <MoreHorizontal size={18} strokeWidth={2} />
      </button>
      {anchor && (
        <Menu
          key={at ? `${at.x},${at.y}` : 'button'}
          anchor={anchor}
          at={at}
          placement={placement}
          onClose={close}
          label={track.title}
          panelClassName="w-[252px]"
          clearOf={clearBar ? document.querySelector<HTMLElement>('[data-player-pill]') : undefined}
        >
          <TrackMenuItems track={track} variant={variant} source={source} onClose={close} />
        </Menu>
      )}
    </>
  );
}
