import { t as translateUi } from '@/auden/backup/ui/i18n';
import { setDeviceLiked, useDeviceLiked, usesDeviceLikes } from '@/auden/library/deviceLikes';
import { StarFilledIcon, StarIcon } from '@/components/icons/Transport';
import { useLikeStatus, useSetLiked, useSignedIn } from '@/data/music/queries';
import type { Track } from '@/data/music/types';

interface FavoriteButtonProps {
  videoId: string | null;
  className?: string;
  size?: number;
  /** Drawn even when there is nothing to like against (a clip, a song with no match), dimmed and inert: the phone keeps the star in place. */
  alwaysShow?: boolean;
  /** The song itself, so a like can be kept on the device (a guest, a local file, an addon song). Without it only the account's like works. */
  track?: Track | null;
}

/**
 * Apple's Favorite star. A YouTube song liked while signed in is YouTube Music's like (it joins Liked Music, read
 * from the track's watch page as YouTube's own player reads it); everything else (a guest, a local file, a download,
 * an addon song) is liked on this device, into the "Liked songs" playlist, and nothing is sent to an account.
 */
export function FavoriteButton({ videoId, className, size = 18, alwaysShow = false, track = null }: FavoriteButtonProps) {
  const signedIn = useSignedIn();
  const device = usesDeviceLikes(videoId, signedIn);
  const status = useLikeStatus(videoId && !device ? videoId : null);
  const setLiked = useSetLiked();
  const deviceLiked = useDeviceLiked(videoId);
  // A like kept here before signing in still shows as a like, and taking it off takes it off here too.
  const onDevice = deviceLiked.data === true;
  const canDevice = device && !!track && track.videoId === videoId;
  const rated = !!videoId && ((signedIn && !device) || canDevice);
  if (!rated) {
    if (!alwaysShow) return null;
    return (
      <button className={`${className ?? ''} opacity-40`} aria-label={translateUi('selection.like')} aria-pressed={false} aria-disabled title={translateUi('track_menu.sign_in_to_like')} onClick={(event) => event.stopPropagation()}>
        <StarIcon size={size} />
      </button>
    );
  }
  const liked = device ? onDevice : status.data === 'LIKE' || onDevice;
  return (
    <button
      className={className}
      aria-label={liked ? translateUi('track_menu.remove_from_liked') : translateUi('selection.like')}
      aria-pressed={liked}
      disabled={!device && (status.isPending || setLiked.isPending)}
      onClick={(event) => {
        event.stopPropagation();
        if (device) void setDeviceLiked(track!, !liked);
        else {
          setLiked.mutate({ videoId: videoId!, liked: !liked });
          if (liked && onDevice && track) void setDeviceLiked(track, false);
        }
      }}
    >
      {liked ? <StarFilledIcon size={size} /> : <StarIcon size={size} />}
    </button>
  );
}
