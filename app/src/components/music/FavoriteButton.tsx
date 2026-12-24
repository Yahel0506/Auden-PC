import { t as translateUi } from '@/auden/backup/ui/i18n';
import { canLike, setDeviceLiked, useDeviceLiked } from '@/auden/library/deviceLikes';
import { StarFilledIcon, StarIcon } from '@/components/icons/Transport';
import type { Track } from '@/data/music/types';

interface FavoriteButtonProps {
  videoId: string | null;
  className?: string;
  size?: number;
  /** Drawn even when there is nothing to like against (a clip, a song with no match), dimmed and inert: the phone keeps the star in place. */
  alwaysShow?: boolean;
  /** The song itself, which the "Liked songs" list keeps. */
  track?: Track | null;
}

/** The Favorite star: Auden's own like, kept in "Liked songs" on this device, signed in or not. Nothing is sent to an account. */
export function FavoriteButton({ videoId, className, size = 18, alwaysShow = false, track = null }: FavoriteButtonProps) {
  const liked = useDeviceLiked(videoId).data === true;
  if (!canLike(videoId) || track?.videoId !== videoId) {
    if (!alwaysShow) return null;
    return (
      <button className={`${className ?? ''} opacity-40`} aria-label={translateUi('selection.like')} aria-pressed={false} aria-disabled onClick={(event) => event.stopPropagation()}>
        <StarIcon size={size} />
      </button>
    );
  }
  return (
    <button
      className={className}
      aria-label={liked ? translateUi('track_menu.remove_from_liked') : translateUi('selection.like')}
      aria-pressed={liked}
      onClick={(event) => {
        event.stopPropagation();
        void setDeviceLiked(track, !liked);
      }}
    >
      {liked ? <StarFilledIcon size={size} /> : <StarIcon size={size} />}
    </button>
  );
}
