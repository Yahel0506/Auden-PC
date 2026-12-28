// The sidebar's icons: the phone's tab bar and library ones.

export {
  BcDjRing as DjNavIcon,
  BcHome as HomeIcon,
  BcTabExplore as NewIcon,
  BcTabSearch as SearchIcon,
  MdCategory as GenresNavIcon,
  SfAlbum as AlbumsIcon,
  SfArtist as ArtistsIcon,
  SfAutoAwesome as ReplayNavIcon,
  SfDownload as DownloadsNavIcon,
  SfFolder as FoldersNavIcon,
  type MobileIconProps as NavIconProps,
} from './mobile';

/** The bar with its sidebar marked: compacts it, or opens it again. The phone has none; drawn with the weight of the ones above. */
export function SidebarIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="4.75" width="18" height="14.5" rx="3.6" />
      <path d="M9.4 5v14M5.7 8.5h1M5.7 11.4h1" />
    </svg>
  );
}
