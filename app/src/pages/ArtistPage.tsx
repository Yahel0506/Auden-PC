import { localizeDetailMeta } from '@/components/music/detailMeta';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo, useState, type CSSProperties } from 'react';
import { useParams } from 'react-router';
import { PrefetchLink } from '@/components/PrefetchLink';
import { BackButton, overlayGlassButtonClass } from '@/components/BackButton';
import { ShareIcon } from '@/components/icons/MenuIcons';
import { SfStar, SfStarFill } from '@/components/icons/mobile';
import { followArtists, unfollowArtist, useFollowedArtists } from '@/auden/library/followedArtists';
import { PlayIcon } from '@/components/icons/Transport';
import { desktop } from '@/desktop';
import { Artwork } from '@/components/music/Artwork';
import { DescriptionText } from '@/components/music/DescriptionText';
import { ExplicitBadge } from '@/components/music/ExplicitBadge';
import { TrackLockup } from '@/components/music/Lockups';
import { MotionArtwork } from '@/components/music/MotionArtwork';
import { browseHref, hrefFor } from '@/components/music/links';
import { playList, playTrack } from '@/components/music/play';
import {
  ShelfArrows,
  Shelves,
  ShelfTitle,
  TrackShelf,
  trackItem,
  useShelfScroll,
} from '@/components/music/ShelfView';
import { LoadError, NeedsExtension } from '@/components/music/States';
import { requestAppleAccess, useAppleArtistArt, useUngrantedAppleOrigins, type AppleArtistArt } from '@/data/apple/artistArt';
import { selectArtistHeroSource } from '@/data/artistHeroSource';
import { useAppleSettings } from '@/data/apple/motionArt';
import { useArtistSignature, usePreparedSignatureSrc, type ArtistSignature } from '@/data/artistSignature';
import { metered, useReducedMotion } from '@/data/spotify/canvas';
import { albumQuery, playlistQuery, useArtist, useYouTubeReady } from '@/data/music/queries';
import type { BrowseLink, MusicItem, Shelf, Track } from '@/data/music/types';
import type { QueueSource } from '@/playback/queue/timeline';
import { useArtworkColor, type ArtworkColor } from '@/lib/artworkColor';
import { useArtistIconColor, useIsDarkTheme, usePageTint } from '@/lib/usePageTint';
import { queryClient } from '@/lib/queryClient';
import { ArtistSkeleton } from '@/skeletons/PageSkeletons';
import { copyText } from '@/state/toast';
import { useUi } from '@/state/ui';

function upgradeSquareYoutubeHero(url: string | null | undefined): string | null {
  if (!url) return null;
  if (!/googleusercontent\.com|ggpht\.com/.test(url)) return url;
  return url.replace(/=w(\d+)-h\1(?=(?:-[^/=]+)*$)/, (full, size) => (Number(size) < 1200 ? '=w1200-h1200' : full));
}

function parseRgb(color: string): [number, number, number] | null {
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    return [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
  }
  const m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(color);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function rgbLuminance([r, g, b]: [number, number, number]): number {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr! + 0.7152 * lg! + 0.0722 * lb!;
}

function luminance(color: string): number {
  const rgb = parseRgb(color);
  return rgb ? rgbLuminance(rgb) : 0;
}

function fitContrast(color: string, onDarkSurface: boolean, minDarkLuminance = 0.22, maxLightLuminance = 0.34): string {
  const rgb = parseRgb(color);
  if (!rgb) return color;
  let lum = rgbLuminance(rgb);
  const target: [number, number, number] = onDarkSurface ? [255, 255, 255] : [0, 0, 0];
  let cur: [number, number, number] = rgb;
  // Blend gently toward white/black until readable against the backdrop while keeping the artist's hue.
  if (onDarkSurface && lum < minDarkLuminance) {
    for (let t = 0.15; t <= 1; t += 0.1) {
      cur = [
        Math.round(rgb[0] + (target[0] - rgb[0]) * t),
        Math.round(rgb[1] + (target[1] - rgb[1]) * t),
        Math.round(rgb[2] + (target[2] - rgb[2]) * t),
      ];
      lum = rgbLuminance(cur);
      if (lum >= minDarkLuminance) break;
    }
  } else if (!onDarkSurface && lum > maxLightLuminance) {
    for (let t = 0.15; t <= 1; t += 0.1) {
      cur = [
        Math.round(rgb[0] * (1 - t)),
        Math.round(rgb[1] * (1 - t)),
        Math.round(rgb[2] * (1 - t)),
      ];
      lum = rgbLuminance(cur);
      if (lum <= maxLightLuminance) break;
    }
  }
  return `#${cur.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
}

function pickRawArtistColor(apple: AppleArtistArt | null, heroAccent: string | null | undefined): string | null {
  if (apple) {
    if (apple.keyColor && apple.keyColor !== apple.background) return apple.keyColor;
    if (apple.accent && apple.accent !== apple.background) return apple.accent;
  }
  return heroAccent ?? null;
}

export function pickArtistIconColor(
  rawColor: string | null,
  isDarkTheme: boolean,
): string | null {
  if (!rawColor) return null;
  const lum = luminance(rawColor);
  if (isDarkTheme && lum < 0.08) return fitContrast(rawColor, true);
  // The light sidebar is glass: over a dark photograph it turns mid grey, where a pale colour cannot be read.
  if (!isDarkTheme && lum > 0.3) return fitContrast(rawColor, false, undefined, 0.1);
  return rawColor;
}

function parseReleaseYear(subtitle: string): number {
  const match = subtitle.match(/\b(19|20)\d{2}\b/);
  return match ? Number(match[0]) : -1;
}

/** Picks the newest album/single/EP from the artist's shelves, falling back to playlists. */
function pickLatestRelease(shelves: Shelf[]): MusicItem | null {
  const albums = shelves.flatMap((shelf) => shelf.items.filter((item) => item.kind === 'album'));
  const candidates =
    albums.length > 0 ? albums : shelves.flatMap((shelf) => shelf.items.filter((item) => item.kind === 'playlist'));
  if (!candidates.length) return null;

  let best = candidates[0]!;
  let bestYear = parseReleaseYear(best.subtitle);
  for (let i = 1; i < candidates.length; i++) {
    const item = candidates[i]!;
    const year = parseReleaseYear(item.subtitle);
    if (year > bestYear) {
      best = item;
      bestYear = year;
    }
  }
  return best;
}

function extractSongCount(meta: string | undefined, trackCount: number | undefined): string | null {
  const match = meta?.match(/\b(\d+)\s+songs?\b/i);
  if (match) {
    const count = Number(match[1]);
    return `${count} ${count === 1 ? 'song' : 'songs'}`;
  }
  if (trackCount && trackCount > 0) {
    return `${trackCount} ${trackCount === 1 ? 'song' : 'songs'}`;
  }
  return null;
}

function useLatestRelease(item: MusicItem): {
  songCount: string | null;
  playing: boolean;
  onPlay: () => Promise<void>;
} {
  const { ready } = useYouTubeReady();
  const [playing, setPlaying] = useState(false);
  const album = useQuery({
    ...albumQuery(item.id),
    enabled: ready && item.kind === 'album' && item.id.length > 0,
  });
  const playlist = useInfiniteQuery({
    ...playlistQuery(item.id),
    enabled: ready && item.kind === 'playlist' && item.id.length > 0,
  });

  let songCount: string | null = null;
  if (item.kind === 'album' && album.data) {
    songCount = extractSongCount(album.data.meta, album.data.tracks.length);
  } else if (item.kind === 'playlist' && playlist.data) {
    const firstPage = playlist.data.pages[0];
    songCount = extractSongCount(firstPage?.header?.meta, firstPage?.tracks.length);
  }

  const onPlay = async () => {
    if (playing) return;
    setPlaying(true);
    try {
      if (item.kind === 'album') {
        const data = album.data ?? (ready && item.id ? await queryClient.ensureQueryData(albumQuery(item.id)) : null);
        if (data?.tracks.length) {
          playList(data.tracks, 0, {
            source: { title: data.title, type: 'album', id: data.id },
            fallbackArtwork: data.thumbnail,
            fallbackArtists: data.artists,
          });
          return;
        }
      } else if (item.kind === 'playlist') {
        const data =
          playlist.data ??
          (ready && item.id ? await queryClient.ensureInfiniteQueryData(playlistQuery(item.id)) : null);
        const firstPage = data?.pages[0];
        if (firstPage?.tracks.length) {
          playList(firstPage.tracks, 0, {
            source: { title: item.title, type: 'playlist', id: item.id },
            fallbackArtwork: firstPage.header?.thumbnail ?? item.thumbnail,
            fallbackArtists: firstPage.header?.artists?.length ? firstPage.header.artists : item.artists,
          });
          return;
        }
      }
      playTrack(item);
    } finally {
      setPlaying(false);
    }
  };

  return { songCount, playing, onPlay };
}

function LatestReleaseCard({ item }: { item: MusicItem }) {
  const href = hrefFor(item);
  const { songCount, playing, onPlay } = useLatestRelease(item);
  const meta = (
    <>
      {item.subtitle && <span className="truncate type-callout text-secondary">{item.subtitle}</span>}
      <span className="flex min-w-0 items-baseline type-body-emphasized text-primary group-hover/title:underline">
        <span className="min-w-0 line-clamp-2 break-words">{item.title}</span>
        {item.explicit && <ExplicitBadge />}
      </span>
      {songCount && <span className="truncate type-callout text-secondary">{localizeDetailMeta(songCount)}</span>}
    </>
  );

  return (
    <section data-enter="latest" className="min-w-0 w-fit max-w-full" aria-label={translateUi('ui.latest_release')}>
      <div className="mb-3.5 flex min-h-[22px] items-center">
        <h2 className="type-title-2-emphasized">{translateUi('ui.latest_release')}</h2>
      </div>
      <div className="inline-flex max-w-full items-center gap-4">
        <div className="group/art relative aspect-square size-[180px] sm:size-[196px] shrink-0 overflow-hidden rounded-artwork-lg shadow-[0_8px_24px_-6px_#00000066]">
          <Artwork src={item.thumbnail} displayWidth={400} aspect={1} radius="var(--radius-artwork-large)" />
          {href ? (
            <PrefetchLink to={href} className="absolute inset-0 z-1 rounded-inherit" aria-label={item.title} />
          ) : (
            <button
              type="button"
              className="absolute inset-0 z-1 rounded-inherit"
              aria-label={`${translateUi('ui.play')} ${item.title}`}
              onClick={() => void onPlay()}
            />
          )}
          <div className="pointer-events-none absolute inset-0 z-2 rounded-inherit bg-lockup-hover opacity-0 transition-opacity duration-100 ease-in group-hover/art:opacity-100" />
          <button
            type="button"
            className="glass-round glass-dark lens-32 glass-fade glass-hidden group-hover/art:glass-shown focus-visible:glass-shown hover:wash-key pointer-events-auto absolute bottom-2.5 left-2.5 z-3 grid size-8 place-items-center text-white disabled:opacity-45"
            aria-label={`${translateUi('ui.play')} ${item.title}`}
            disabled={playing}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void onPlay();
            }}
          >
            <PlayIcon size={15} />
          </button>
        </div>
        {href ? (
          <PrefetchLink to={href} className="group/title flex min-w-0 max-w-[168px] flex-col gap-0.5">
            {meta}
          </PrefetchLink>
        ) : (
          <button
            type="button"
            className="group/title flex min-w-0 max-w-[168px] flex-col gap-0.5 text-left"
            onClick={() => void onPlay()}
          >
            {meta}
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * Shared horizontal scroller pairing Latest Release with Top Songs on desktop
 * so scrolling right glides Latest Release out alongside the track columns.
 */
function LatestAndTopSongs({
  latestRelease,
  tracks,
  topSongsSeeAll,
  source,
}: {
  latestRelease: MusicItem;
  tracks: Track[];
  topSongsSeeAll: BrowseLink | null;
  source: QueueSource;
}) {
  const { ref, edges, onScroll, page } = useShelfScroll<HTMLDivElement>();
  return (
    <div className="group/shelf relative pt-9">
      <div
        ref={ref}
        onScroll={onScroll}
        className="flex flex-col gap-y-8 md:flex-row md:items-start md:gap-x-7 md:-my-[15px] md:px-(--body-gutter) md:py-[15px] md:scroll-px-(--body-gutter) md:overflow-x-auto md:overflow-y-hidden md:overscroll-x-none md:snap-x md:snap-mandatory md:scroll-smooth md:motion-reduce:scroll-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="shrink-0 max-md:px-(--body-gutter) md:snap-start">
          <LatestReleaseCard item={latestRelease} />
        </div>
        <section className="min-w-0 md:flex-none" aria-label={translateUi('ui.top_songs')}>
          <ShelfTitle
            title={translateUi('ui.top_songs')}
            to={topSongsSeeAll ? browseHref(topSongsSeeAll) : null}
            className="mb-3.5 flex min-h-[22px] items-center type-title-2-emphasized max-md:mx-(--body-gutter)"
          />
          <ul className="grid grid-flow-col grid-rows-[repeat(4,max-content)] auto-cols-[270px] gap-x-2.5 gap-y-0 *:min-w-0 *:snap-start max-md:-my-[15px] max-md:px-(--body-gutter) max-md:py-[15px] max-md:scroll-px-(--body-gutter) max-md:overflow-x-auto max-md:overflow-y-hidden max-md:overscroll-x-none max-md:snap-x max-md:snap-mandatory max-md:scroll-smooth max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden md:auto-cols-[295px] lg:auto-cols-[310px] lg:gap-x-5 xl:auto-cols-[330px]">
            {tracks.map((track, i) => (
              <li key={track.videoId} data-enter="songs">
                <TrackLockup item={trackItem(track)} onPlay={() => playList(tracks, i, { source })} />
              </li>
            ))}
          </ul>
        </section>
      </div>
      <ShelfArrows edges={edges} page={page} />
    </div>
  );
}

function SignedByCaption({ name, className = '' }: { name: string; className?: string }) {
  return (
    <p className={`type-callout text-secondary ${className}`.trim()}>
      {translateUi('ui.signed_by')} <span className="font-semibold text-primary">{name}</span>
    </p>
  );
}

/**
 * The name, Apple's title logo, or (when configured and no Apple logo exists)
 * the artist's handwritten signature with a "Signed by" caption underneath.
 * Until the image draws, the name stands in so the header is never empty.
 */
function ArtistName({
  name,
  apple,
  signature,
  darkSurface,
}: {
  name: string;
  apple: AppleArtistArt | null;
  signature: ArtistSignature | null;
  darkSurface: boolean;
}) {
  const logo = apple?.logoUrl ?? null;
  const activeSignature = logo === null ? signature : null;
  const prepared = usePreparedSignatureSrc(activeSignature, darkSurface);
  const imageSrc = logo ?? (activeSignature ? prepared.src : null);
  const isSignature = logo === null && activeSignature !== null;
  const aspect = isSignature
    ? Math.min(Math.max(activeSignature.aspect, 0.4), 6)
    : (apple?.logoAspect ?? 1);
  const [shown, setShown] = useState<string | null>(null);
  const imageShown = Boolean(imageSrc && shown === imageSrc);
  const svgFilter =
    isSignature && prepared.isSvg ? (darkSurface ? 'brightness(0) invert(1)' : 'brightness(0)') : undefined;

  return (
    <div className="flex w-full flex-col items-center">
      <h1
        className="type-header-emphasized text-[clamp(34px,5vw,64px)] leading-[1.05] text-primary [[data-tint=dark]_&]:[text-shadow:0_2px_20px_#00000059] [[data-theme=dark]_&]:[text-shadow:0_2px_20px_#00000059] [[data-tint=light]_&]:[text-shadow:none] data-logo:w-full data-logo:[text-shadow:none]"
        data-logo={imageShown || undefined}
      >
        {!imageShown && <span data-enter="name">{name}</span>}
        {imageSrc && (
          <img
            key={imageSrc}
            data-enter={imageShown ? 'logo' : undefined}
            className={
              isSignature
                ? prepared.isSvg
                  ? 'mx-auto mt-0 mb-1 block h-[clamp(56px,11vh,112px)] w-auto max-w-[min(57%,448px)] object-contain'
                  : 'mx-auto mt-0 mb-1 block h-auto max-h-[min(calc((100vw-var(--web-navigation-width)-var(--page-inset-right))/1.93*0.21),14.7vh)] w-auto max-w-[min(57%,448px)] object-contain [filter:drop-shadow(0_2px_12px_#00000033)]'
                : 'mx-auto mt-0 mb-1.5 block h-auto max-h-[min(calc((100vw-var(--web-navigation-width)-var(--page-inset-right))/1.93*0.3),21vh)] w-auto max-w-[min(82%,640px)] [filter:drop-shadow(0_2px_16px_#00000040)]'
            }
            src={imageSrc}
            alt={imageShown ? name : ''}
            referrerPolicy="no-referrer"
            // Not the `hidden` attribute: the `block` class would win over it and show the half-loaded logo next to the name.
            style={{
              ...(imageShown ? {} : { display: 'none' }),
              aspectRatio: String(aspect),
              ...(svgFilter ? { filter: svgFilter } : {}),
            }}
            decoding="async"
            onLoad={() => setShown(imageSrc)}
          />
        )}
      </h1>
      {isSignature && imageShown && <SignedByCaption name={name} className="mt-0.5 text-center" />}
    </div>
  );
}

/** Handwritten signature shown at the end of the About section when Apple's logo owns the hero. */
function AboutSignature({
  signature,
  name,
  darkSurface,
}: {
  signature: ArtistSignature;
  name: string;
  darkSurface: boolean;
}) {
  const prepared = usePreparedSignatureSrc(signature, darkSurface);
  const [loaded, setLoaded] = useState<string | null>(null);
  const isLoaded = Boolean(prepared.src && loaded === prepared.src);
  const aspect = Math.min(Math.max(signature.aspect, 0.4), 6);
  const svgFilter = prepared.isSvg ? (darkSurface ? 'brightness(0) invert(1)' : 'brightness(0)') : undefined;

  if (!prepared.src) return null;
  return (
    <div className="flex flex-col items-start gap-2 md:flex-1 md:items-center md:justify-center md:pl-6">
      <img
        key={prepared.src}
        data-enter={isLoaded ? 'signature' : undefined}
        src={prepared.src}
        alt={isLoaded ? name : ''}
        hidden={!isLoaded}
        decoding="async"
        className="h-24 w-auto max-w-[min(280px,100%)] object-contain md:h-auto md:max-h-[185px] md:w-full"
        style={{
          aspectRatio: String(aspect),
          maxWidth: prepared.isSvg ? 'min(100%, 420px)' : 'min(100%, 340px)',
          ...(svgFilter ? { filter: svgFilter } : {}),
        }}
        onLoad={() => setLoaded(prepared.src)}
      />
      {isLoaded && <SignedByCaption name={name} className="md:text-center" />}
    </div>
  );
}

/** The phone's star: keeps the artist in Auden's own library, on this device. Nothing is sent to any account. */
function FollowButton({ id, name, thumb }: { id: string; name: string; thumb: string | null }) {
  const followed = useFollowedArtists().some((a) => a.id === id);
  if (!id.startsWith('UC')) return null;
  const label = translateUi(followed ? 'ui.remove_from_library' : 'ui.add_to_library');
  return (
    <button
      type="button"
      className={`${overlayGlassButtonClass} absolute top-4 right-[calc(var(--body-gutter)+44px)] z-2`}
      style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
      aria-label={label}
      aria-pressed={followed}
      title={label}
      onClick={() => (followed ? unfollowArtist(id) : followArtists([{ id, name, thumb, originService: 'YT_MUSIC', originId: id, addedAt: Date.now() }]))}
    >
      {followed ? <SfStarFill size={19} /> : <SfStar size={19} />}
    </button>
  );
}

/**
 * An artist (report §4): full-bleed hero with the name and Play, Top Songs,
 * then shelves. Where Apple Music has the artist, the page takes Apple's
 * header as the phone does: its photograph, its title logo over it, its
 * colour behind the whole page, and its colour on the Play button.
 */
export default function ArtistPage() {
  const id = decodeURIComponent(useParams().id ?? '');
  const { missing } = useYouTubeReady();
  const artist = useArtist(id);
  const apple = useAppleArtistArt(artist.data?.name);
  const signature = useArtistSignature(artist.data?.name);
  const appleUngranted = useUngrantedAppleOrigins();
  const motionEnabled = useAppleSettings((s) => s.motion);
  const reducedMotion = useReducedMotion();
  const covered = useUi((s) => s.fullScreen);
  const isDarkTheme = useIsDarkTheme();
  const [motionAspect, setMotionAspect] = useState<number | null>(null);
  const [ytHeroSize, setYtHeroSize] = useState<{ url: string; width: number; height: number } | null>(null);
  const [ytHeroFallback, setYtHeroFallback] = useState<string | null>(null);
  const [ytHeroError, setYtHeroError] = useState<string | null>(null);
  const [appleHeroSize, setAppleHeroSize] = useState<{ url: string; width: number; height: number } | null>(null);
  const allowMotion = motionEnabled && !reducedMotion && !metered();

  const upgradedYtHero = upgradeSquareYoutubeHero(artist.data?.heroImage);
  const ytHeroSrc =
    artist.data?.heroImage && ytHeroFallback === artist.data.heroImage ? artist.data.heroImage : upgradedYtHero;
  const ytMatch = ytHeroSrc && ytHeroSize?.url === ytHeroSrc ? ytHeroSize : null;
  const appleMatch = apple && appleHeroSize?.url === apple.heroUrl ? appleHeroSize : null;
  const heroSource = selectArtistHeroSource({
    allowMotion,
    apple: apple
      ? {
          heroAspect: apple.heroAspect,
          hasMotion: Boolean(apple.motion),
          heroSmall: apple.heroSmall,
          heroCircular: apple.heroCircular,
        }
      : null,
    appleLoaded: appleMatch ? { width: appleMatch.width, height: appleMatch.height } : null,
    youtubeUrl: ytHeroSrc,
    youtubeLoaded: ytMatch ? { width: ytMatch.width, height: ytMatch.height } : null,
    youtubeError: Boolean(ytHeroSrc && ytHeroError === ytHeroSrc),
  });
  const useAppleVisual = heroSource === 'apple-motion' || heroSource === 'apple';
  const heroColor = useArtworkColor(
    !useAppleVisual || (!apple?.keyColor && !apple?.accent) ? artist.data?.heroImage : null,
  );

  const tint = useMemo<ArtworkColor | null>(
    () => (useAppleVisual && apple ? { background: apple.background, dark: luminance(apple.background) < 0.34 } : heroColor),
    [useAppleVisual, apple, heroColor],
  );
  const darkSurface = tint ? tint.dark : isDarkTheme;
  usePageTint(tint);
  const rawArtistColor = pickRawArtistColor(useAppleVisual ? apple : null, heroColor?.accent);
  const sidebarArtistIconColor = pickArtistIconColor(rawArtistColor, isDarkTheme);
  // Overlay controls always sit inside a dark smoked-glass pill so keeping a luminous artist tint (>= 0.62) guarantees legibility on both white and black photos.
  const heroArtistIconColor = rawArtistColor ? fitContrast(rawArtistColor, true, 0.62) : '#ffffff';
  useArtistIconColor(sidebarArtistIconColor);

  if (missing) return <NeedsExtension />;
  if (artist.isError) return <LoadError error={artist.error} onRetry={() => void artist.refetch()} />;
  if (!artist.data) return <ArtistSkeleton />;

  const data = artist.data;
  const aboutSignature = apple?.logoUrl ? signature : null;
  const topSongs = { title: translateUi('ui.artist_top_songs_queue', { name: data.name }), type: 'artist' as const, id: data.id, name: data.name, image: data.heroImage };
  const latestRelease = pickLatestRelease(data.shelves);
  const activeMotion = heroSource === 'apple-motion';
  const heroAspect = activeMotion && motionAspect && motionAspect >= 1.35 ? motionAspect : 1165 / 604;

  const staticHeroStyle = (natural: { width: number; height: number } | null): CSSProperties => {
    const naturalAspect = natural && natural.height > 0 ? natural.width / natural.height : null;
    return {
      objectFit: 'cover',
      objectPosition: naturalAspect && naturalAspect > 1165 / 604 + 0.05 ? '50% 50%' : '50% 22%',
    };
  };

  const ytHeroStyle = staticHeroStyle(ytMatch);
  const appleHeroStyle = staticHeroStyle(
    appleMatch ?? (apple ? { width: apple.heroAspect, height: 1 } : null),
  );

  const shareUrl = data.id.startsWith('UC')
    ? `https://music.youtube.com/channel/${data.id}`
    : `https://music.youtube.com/browse/${data.id}`;

  const heroGlassStyle = {
    aspectRatio: String(heroAspect),
    '--hero-artist-icon': heroArtistIconColor,
  } as CSSProperties;

  return (
    <>
      {/* The hero (report §4): full-bleed 1165/604 frame matching Apple Art dimensions, expanding only for wide motion loops. */}
      <header
        data-page-hero=""
        className="relative w-full min-h-[340px] max-h-[min(704px,82vh)] [--bleed:var(--web-navigation-width)] max-sm:[--bleed:0px]"
        style={heroGlassStyle}
      >
        <BackButton variant="overlay" className="absolute top-4 left-(--body-gutter) z-2" />
        <FollowButton id={data.id} name={data.name} thumb={data.heroImage} />
        <button
          type="button"
          className={`${overlayGlassButtonClass} absolute top-4 right-(--body-gutter) z-2`}
          style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
          aria-label={translateUi('ui.share_artist')}
          title={translateUi('ui.share')}
          onClick={() => void copyText(shareUrl, translateUi('track_menu.link_copied'))}
        >
          <ShareIcon size={17} />
        </button>
        {/* The picture keeps the hero's height (set by the page column) and reaches under the floating sidebar and side panel. */}
        <div className="absolute inset-y-0 right-[calc(var(--page-inset-right)*-1)] left-[calc(var(--bleed)*-1)] overflow-hidden">
          {ytHeroSrc && (
            <img
              key={ytHeroSrc}
              data-enter="photo"
              ref={(img) => {
                if (img && img.complete && img.naturalWidth > 0) {
                  img.setAttribute('data-loaded', '');
                }
              }}
              className={`absolute inset-0 size-full opacity-0 transition-opacity duration-250 ease-in ${
                useAppleVisual && appleMatch ? 'opacity-0' : 'data-loaded:opacity-100'
              }`}
              style={ytHeroStyle}
              src={ytHeroSrc}
              alt=""
              referrerPolicy="no-referrer"
              loading="eager"
              decoding="async"
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                img.setAttribute('data-loaded', '');
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setYtHeroSize({ url: ytHeroSrc, width: img.naturalWidth, height: img.naturalHeight });
                }
              }}
              onError={() => {
                if (data.heroImage && ytHeroSrc !== data.heroImage) {
                  setYtHeroFallback(data.heroImage);
                } else if (ytHeroSrc) {
                  setYtHeroError(ytHeroSrc);
                }
              }}
            />
          )}
          {/* Apple's Mac/TV-quality photograph (and motion loop when available) fades in over YouTube's when it is a proper rectangle banner or motion is active. */}
          {apple && (useAppleVisual || !ytMatch) && (
            <img
              key={apple.heroUrl}
              data-enter="photo-apple"
              ref={(img) => {
                if (img && img.complete && img.naturalWidth > 0) {
                  img.setAttribute('data-loaded', '');
                }
              }}
              className={`absolute inset-0 size-full opacity-0 transition-opacity duration-400 ease-in ${
                useAppleVisual ? 'data-loaded:opacity-100' : 'opacity-0'
              }`}
              style={appleHeroStyle}
              src={apple.heroUrl}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                img.setAttribute('data-loaded', '');
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setAppleHeroSize({ url: apple.heroUrl, width: img.naturalWidth, height: img.naturalHeight });
                }
              }}
            />
          )}
          {activeMotion && apple?.motion && (
            <MotionArtwork
              key={apple.motion.url}
              motion={apple.motion}
              layout="apple-hero"
              onNaturalAspect={setMotionAspect}
              className="absolute inset-0 size-full opacity-0 transition-opacity duration-600 ease-in data-ready:opacity-100"
              playing={!covered}
            />
          )}
        </div>
        {/* The image melts into the page at the bottom (Apple's masked blur frame), into Apple's colour when the page is tinted with it. */}
        <div
          className="pointer-events-none absolute inset-y-0 right-[calc(var(--page-inset-right)*-1)] left-[calc(var(--bleed)*-1)] z-1 bg-[linear-gradient(180deg,transparent_45%,color-mix(in_srgb,var(--page-tint,var(--pageBG))_70%,transparent)_80%,var(--page-tint,var(--pageBG))_100%)]"
          aria-hidden="true"
        />
        <div className="absolute inset-x-0 bottom-6 z-2 flex flex-col items-center gap-1.5 px-(--body-gutter) text-center">
          <ArtistName name={data.name} apple={apple} signature={signature} darkSurface={darkSurface} />
          {data.audience && <p data-enter="name" className="type-callout-emphasized text-secondary">{data.audience}</p>}
          <button
            data-enter="name"
            // The 56px key-colour play button.
            className="mt-2.5 grid size-14 place-items-center rounded-full bg-(--play-fill,var(--keyColorBG)) text-(--play-glyph,#fff) shadow-[0_2px_6px_-4px_#0006,inset_0_0_2px_#ffffff1a] disabled:opacity-40 enabled:hover:scale-[1.04]"
            // Apple's fill for the Play circle, with the triangle in the page's colour,
            // as the phone cuts it out of the circle; white without a key colour.
            style={
              useAppleVisual && apple
                ? ({
                    '--play-fill': apple.keyColor ?? (tint?.dark ? '#ffffff' : '#111111'),
                    '--play-glyph': apple.background,
                  } as CSSProperties)
                : undefined
            }
            aria-label={`${translateUi('ui.play')} ${data.name}`}
            disabled={!data.topSongs.length}
            onClick={() => playList(data.topSongs, 0, { source: topSongs })}
          >
            <PlayIcon size={26} />
          </button>
          {!apple && appleUngranted.length > 0 && (
            // The lyrics panel's permission notice, as a pill over the photograph.
            <div className="mt-3 flex items-center gap-2.5 blur-pill bg-[#0000004d] py-1.5 pr-2 pl-3.5 type-callout text-[#ffffffcc] [backdrop-filter:blur(20px)_saturate(1.6)]">
              <span>{translateUi('ui.apple_music_artist_art_needs_the_extensi')}</span>
              <button
                className="flex-none rounded-pill bg-[#ffffff26] px-2.5 py-1 type-callout-emphasized text-white hover:bg-[#ffffff40]"
                // Stays until the extension confirms the grant (checked when this tab comes back).
                onClick={requestAppleAccess}
              >
                {translateUi('ui.allow')}
              </button>
            </div>
          )}
        </div>
      </header>

      {latestRelease && data.topSongs.length > 0 ? (
        <LatestAndTopSongs
          key={`${data.id}:${latestRelease.id}:${data.topSongs.length}`}
          latestRelease={latestRelease}
          tracks={data.topSongs}
          topSongsSeeAll={data.topSongsSeeAll}
          source={topSongs}
        />
      ) : (
        <>
          {latestRelease && (
            <div className="mx-(--body-gutter) pt-9">
              <LatestReleaseCard item={latestRelease} />
            </div>
          )}
          {data.topSongs.length > 0 && (
            <TrackShelf
              title={translateUi('ui.top_songs')}
              to={data.topSongsSeeAll ? browseHref(data.topSongsSeeAll) : null}
              tracks={data.topSongs}
              source={topSongs}
            />
          )}
        </>
      )}

      <Shelves shelves={data.shelves} />

      {(data.description || aboutSignature) && (
        <section
          className="mx-(--body-gutter) mt-3 mb-10 flex flex-col gap-6 md:flex-row md:items-center md:gap-10"
          aria-label={`${translateUi('ui.about')} ${data.name}`}
        >
          <div className="min-w-0 md:max-w-[720px] md:flex-1">
            <h2 className="type-title-2-emphasized">{translateUi('ui.about')} {data.name}</h2>
            {data.description && (
              <p className="mt-2 max-w-[720px] type-body-tall whitespace-pre-line text-secondary">
                <DescriptionText text={data.description} />
              </p>
            )}
          </div>
          {aboutSignature && <AboutSignature signature={aboutSignature} name={data.name} darkSurface={darkSurface} />}
        </section>
      )}
    </>
  );
}
