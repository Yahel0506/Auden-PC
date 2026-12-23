import { t as translateUi } from '@/auden/backup/ui/i18n';
import { StarFilledIcon, StarIcon } from '@/components/icons/Transport';
import { useLikeStatus, useSetLiked, useSignedIn } from '@/data/music/queries';

interface FavoriteButtonProps {
  videoId: string | null;
  className?: string;
  size?: number;
  /** Drawn even when there is nothing to like against (a guest, a device song), dimmed and inert: the phone keeps the star in place. */
  alwaysShow?: boolean;
}

/**
 * Apple's Favorite star, backed by YouTube Music's like (a liked song joins
 * Liked Music). Only shown signed in; the state is read from the track's
 * watch page, as YouTube's own player reads it.
 */
export function FavoriteButton({ videoId, className, size = 18, alwaysShow = false }: FavoriteButtonProps) {
  const signedIn = useSignedIn();
  const isAddonKey = (id: string) => id.startsWith('src:');
  const status = useLikeStatus(videoId && !isAddonKey(videoId) ? videoId : null);
  const setLiked = useSetLiked();
  const ownSong = !!videoId && !isAddonKey(videoId);
  if (!alwaysShow && (!signedIn || !videoId)) return null;
  if (!signedIn || !ownSong) {
    return (
      <button className={`${className ?? ''} opacity-40`} aria-label={translateUi('selection.like')} aria-pressed={false} aria-disabled title={translateUi('track_menu.sign_in_to_like')} onClick={(event) => event.stopPropagation()}>
        <StarIcon size={size} />
      </button>
    );
  }
  const liked = status.data === 'LIKE';
  return (
    <button
      className={className}
      aria-label={liked ? translateUi('track_menu.remove_from_liked') : translateUi('selection.like')}
      aria-pressed={liked}
      disabled={status.isPending || setLiked.isPending}
      onClick={(event) => {
        event.stopPropagation();
        setLiked.mutate({ videoId, liked: !liked });
      }}
    >
      {liked ? <StarFilledIcon size={size} /> : <StarIcon size={size} />}
    </button>
  );
}
