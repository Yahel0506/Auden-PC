import { t as translateUi } from '@/auden/backup/ui/i18n';
import { BcShuffle, MdAdd, MdCheck } from '@/components/icons/mobile';
import { useState } from 'react';
import { BackButton } from '@/components/BackButton';
import { PrefetchLink } from '@/components/PrefetchLink';
import { PlayIcon } from '@/components/icons/Transport';
import { useSetListSaved, useSignedIn } from '@/data/music/queries';
import type { QueueSource } from '@/playback/queue/timeline';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import type { AppleMotion } from '@/data/apple/motionArt';
import type { HeaderInfo } from '@/data/music/types';
import { HIGHEST_SQUARE_SIZE } from '@/lib/artwork';
import { useDisplay } from '@/auden/appearance/display';
import { Artwork } from './Artwork';
import { DescriptionText } from './DescriptionText';
import { ExplicitBadge } from './ExplicitBadge';
import { MotionArtwork } from './MotionArtwork';
import { isQueueSourceCurrent } from './nowPlayingMatch';
import { PlayingIndicator } from './PlayingIndicator';
import { artistHref } from './links';
import { localizeDetailMeta } from './detailMeta';

interface DetailHeaderProps {
  info: HeaderInfo;
  onPlay: () => void;
  onShuffle: () => void;
  canPlay: boolean;
  /** More actions after the library toggle (a Spotify playlist's Import). */
  extra?: React.ReactNode;
  /** Actions aligned on the right side of the header actions bar, parallel to the artwork. */
  rightActions?: React.ReactNode;
  /** Apple's motion artwork for an album, over the cover once it plays. */
  motion?: AppleMotion | null;
  /** Drawn in the artwork's place instead of the picture (a Top Pick's moving cover). */
  cover?: React.ReactNode;
  /** Queue context source for showing the now-playing badge on this playlist/album header. */
  source?: QueueSource;
}

/** Shuffle (circle) · Play (pill), report §14; also the Spotify playlist's Import button. */
export const detailButton = {
  pill: 'inline-flex h-9 min-w-[150px] items-center justify-center gap-1.5 rounded-pill bg-pill-bg px-3 type-title-3-emphasized text-pill disabled:opacity-40 enabled:hover:opacity-90',
  circle:
    'grid size-9 place-items-center rounded-full border-[0.75px] border-quaternary bg-quinary text-primary disabled:opacity-40 enabled:hover:bg-quaternary',
};

/**
 * Album and playlist header (report §3, §14): artwork with its glow, title,
 * artist, metadata, a three-line description, then Shuffle · Play.
 */
export function DetailHeader({ info, onPlay, onShuffle, canPlay, extra, rightActions, motion, cover, source }: DetailHeaderProps) {
  const [expanded, setExpanded] = useState(false);
  const fullBleed = useDisplay((s) => s.fullBleedDetail);
  const signedIn = useSignedIn();
  const setSaved = useSetListSaved();
  const library = signedIn ? info.library : null;
  // The full-screen player covers the page: its motion artwork holds still under it.
  const covered = useUi((s) => s.fullScreen);
  const isCurrent = usePlayer((s) => {
    if (!s.nowPlaying || !source || (source.type !== 'playlist' && source.type !== 'album')) return false;
    const activeSource = s.queue[s.index]?.source ?? null;
    return isQueueSourceCurrent(activeSource, source.type, source.id);
  });
  const isPlaying = usePlayer((s) => isCurrent && (s.status === 'playing' || s.status === 'buffering'));
  return (
    <div className="relative">
      {/* Settings › Appearance › Full-bleed cover: the sleeve runs off the top edge and dissolves into the page. */}
      {fullBleed && info.thumbnail && (
        <div
          data-full-bleed
          className="bleed-under-sidebar pointer-events-none absolute top-0 left-0 -z-1 h-[460px] overflow-hidden opacity-60 [mask-image:linear-gradient(to_bottom,#000_30%,transparent)]"
          aria-hidden="true"
        >
          {/* A pixel out on every side: the sleeve's hairline is not part of a backdrop. */}
          <div className="-m-px">
            <Artwork src={info.thumbnail} displayWidth={HIGHEST_SQUARE_SIZE} radius="0" />
          </div>
        </div>
      )}
      <div className="mx-(--body-gutter) pt-5 max-md:pt-4">
        <BackButton />
      </div>
      {/* Artwork beside the headings, description and actions; stacked and centred below 768px. */}
      <div className="mx-(--body-gutter) mb-10 grid grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_1fr_auto] gap-x-[34px] pt-5 [grid-template-areas:'artwork_headings'_'artwork_description'_'artwork_actions'] max-md:grid-cols-[1fr] max-md:grid-rows-[auto] max-md:justify-items-center max-md:pt-3 max-md:text-center max-md:[grid-template-areas:'artwork'_'headings'_'actions'_'description']">
        <div className="relative w-[270px] self-start squircle-artwork-lg shadow-[0_10px_20px_0_var(--radiosityShadowColor)] [grid-area:artwork] max-lg:w-[220px] max-md:w-[min(270px,70vw)]">
          {info.thumbnail && (
            // A blurred copy behind the artwork: Apple's radiosity glow.
            <div className="absolute inset-0 -z-1 scale-88 opacity-30 blur-[20px] saturate-200" aria-hidden="true">
              <Artwork src={info.thumbnail} displayWidth={80} radius="var(--radius-artwork-large)" />
            </div>
          )}
          {cover ? (
            <div className="relative isolate aspect-square overflow-hidden squircle-artwork-lg bg-black artwork-stroke">{cover}</div>
          ) : (
            <Artwork src={info.thumbnail} displayWidth={HIGHEST_SQUARE_SIZE} radius="var(--radius-artwork-large)" eager />
          )}
          {/* Apple's motion artwork, over the cover once it's playing. */}
          {motion && (
            <MotionArtwork
              key={motion.url}
              motion={motion}
              className="absolute inset-0 size-full squircle-artwork-lg object-cover opacity-0 transition-opacity duration-600 ease-in data-ready:opacity-100"
              playing={!covered}
            />
          )}
          {isCurrent && (
            <PlayingIndicator playing={isPlaying} className="pointer-events-none absolute right-3 bottom-3 z-2" />
          )}
        </div>
        <div className="flex flex-col pt-[37px] [grid-area:headings] max-md:items-center max-md:pt-5">
          <h1 className="flex items-center type-large-title-emphasized leading-[30px] max-md:justify-center" title={info.title}>
            <span className="min-w-0 line-clamp-2 break-words">{info.title}</span>
            {info.explicit && <ExplicitBadge size={16} />}
          </h1>
          {info.artists.length > 0 && (
            <div className="type-large-title leading-[30px] text-primary">
              {info.artists.map((artist, i) => {
                const href = artistHref(artist.id);
                return (
                  <span key={`${artist.name}-${i}`}>
                    {i > 0 && ', '}
                    {href ? (
                      <PrefetchLink to={href} className="hover:underline">
                        {artist.name}
                      </PrefetchLink>
                    ) : (
                      artist.name
                    )}
                  </span>
                );
              })}
            </div>
          )}
          <div className="mt-1 type-callout-emphasized text-secondary">{[info.subtitle, info.meta].filter(Boolean).map(localizeDetailMeta).join(' · ')}</div>
        </div>
        {info.description && (
          <div className="mt-[38px] flex max-w-[440px] items-end type-body-tall text-secondary [grid-area:description] max-md:mt-5">
            <p className={expanded ? 'min-w-0 whitespace-pre-line' : 'min-w-0 line-clamp-3'}>
              <DescriptionText text={info.description} />
            </p>
            {!expanded && info.description.length > 180 && (
              <button className="shrink-0 ps-[5px] type-subhead-emphasized text-primary" onClick={() => setExpanded(true)}>
                {translateUi('ui.more_2')}
              </button>
            )}
          </div>
        )}
        <div className="mt-3.5 flex flex-wrap items-center gap-3.5 self-end [grid-area:actions] max-md:mt-5 max-md:justify-center">
          <button className={detailButton.circle} aria-label={translateUi('ui.shuffle')} onClick={onShuffle} disabled={!canPlay}>
            <BcShuffle size={18} />
          </button>
          <button className={detailButton.pill} onClick={onPlay} disabled={!canPlay}>
            <PlayIcon size={18} />
            <span>{translateUi('ui.play')}</span>
          </button>
          {library && (
            <button
              className={detailButton.circle}
              aria-label={library.saved ? translateUi('ui.remove_from_library') : translateUi('ui.add_to_library')}
              aria-pressed={library.saved}
              title={library.saved ? translateUi('ui.in_your_library') : translateUi('ui.add_to_library')}
              disabled={setSaved.isPending}
              onClick={() => setSaved.mutate({ playlistId: library.playlistId, saved: !library.saved })}
            >
              {library.saved ? <MdCheck size={18} /> : <MdAdd size={18} />}
            </button>
          )}
          {extra}
          {rightActions && <div className="flex items-center gap-2.5 md:ml-auto">{rightActions}</div>}
        </div>
      </div>
    </div>
  );
}
