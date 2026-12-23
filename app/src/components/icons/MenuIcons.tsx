// The phone's song and collection menus' icons (SongActionsMenu, BrowseActionsMenu).

export {
  BrokenHeartFill as DislikeFilledIcon,
  BrokenHeartOutline as DislikeIcon,
  MdDownloadDone as DownloadedIcon,
  MdSort as SortIcon,
  SfAddToPlaylist as AddToPlaylistIcon,
  SfAlbum as AlbumIcon,
  SfArtist as ArtistIcon,
  SfBug as CopyLogIcon,
  SfDownload as DownloadIcon,
  SfGraphicEq as AutomixIcon,
  SfHistory as HistoryIcon,
  SfInfo as InfoIcon,
  SfMusicNote as MusicNoteIcon,
  SfPlayLast as PlayLastIcon,
  SfPlayNext as PlayNextIcon,
  SfRadio as RadioIcon,
  SfRemoveFromPlaylist as RemoveFromPlaylistIcon,
  SfRevert as RevertIcon,
  SfShare as ShareIcon,
  SfSleepTimer as SleepTimerIcon,
  SfSliders as SlidersIcon,
  SfStar as LikeIcon,
  SfStarFill as LikeFilledIcon,
  SfUpgrade as UpgradeIcon,
  SfVideo as VideoIcon,
} from './mobile';

/** Something is loading: the ring, turning. */
export function Spinner({ size = 17, className }: { size?: number; className?: string }) {
  return (
    <span className={`inline-grid ${className ?? ''}`}>
      <DownloadProgressRing fraction={0} size={size} />
    </span>
  );
}

/** Circular download progress ring with an optional Apple-style stop square inside. */
export function DownloadProgressRing({
  fraction,
  size = 17,
  stopSquare = false,
}: {
  fraction: number;
  size?: number;
  stopSquare?: boolean;
}) {
  const r = 7;
  const c = 2 * Math.PI * r;
  const indeterminate = fraction <= 0;
  const dashOffset = indeterminate ? c * 0.72 : c * (1 - Math.max(0.04, Math.min(1, fraction)));
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <g className={indeterminate ? 'origin-center animate-spin' : undefined}>
        <circle cx="10" cy="10" r={r} stroke="currentColor" strokeOpacity={0.22} strokeWidth={2} />
        <circle
          cx="10"
          cy="10"
          r={r}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 10 10)"
        />
      </g>
      {stopSquare && <rect x="7.25" y="7.25" width="5.5" height="5.5" rx="1.1" fill="currentColor" />}
    </svg>
  );
}
