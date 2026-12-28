import { BcPlay, BcShuffle, MdIosShare, MdKeyboardArrowDown, SfArrowBack, SfChevronRight, SfClock } from '@/components/icons/mobile';
import { useRef, useState } from 'react';
import { t as translateUi, locale as appLocale } from '@/auden/backup/ui/i18n';
import { Artwork } from '@/components/music/Artwork';
import { Menu, MenuItem } from '@/components/Menu';
import { artworkAtPixels } from '@/lib/artwork';
import { findArtistImage } from '@/data/music/api';
import { newPlaylist } from '@/auden/playlists/actions';
import { toast } from '@/state/toast';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { SquareLockup } from '@/components/music/Lockups';
import { playList, shuffleList, type ListContext } from '@/components/music/play';
import { TrackList } from '@/components/music/TrackList';
import { ShelfScroller, ShelfTitle } from '@/components/music/ShelfView';
import { shelfSection } from '@/components/shelf';
import { artistHref } from '@/components/music/links';
import type { MusicItem, Track } from '@/data/music/types';
import { PlainSkeleton } from '@/skeletons/PageSkeletons';
import { albumRows, artistRows, cardsOf, formatDay, formatListening, formatMinutes, genreRows, grouped, type ReplayHeroCard, type ReplayRow, type ReplayStoryPage } from '../rows';
import { milestonesOf, ReplayPeriod, type IsoDay, type RankedEntry, type ReplaySong, type ReplaySummary } from '../summary';
import { ReplayGlow } from './ReplayGlow';
import { ReplayShareDialog } from './ReplayShareDialog';
import { ReplayStories } from './stories/ReplayStories';
import { hourText, labelText, listeningText, playsText, stretchName, whenText } from './text';

/** Songs in the period's queue: the Play and Shuffle of the page. Stored songs that are YouTube videos only. */
const PLAYABLE = /^[A-Za-z0-9_-]{11}$/;
const QUEUE_LIMIT = 50;
const SONG_ROWS = 20;

export function songTrack(song: ReplaySong): Track {
  return {
    videoId: song.videoId,
    title: song.title,
    artists: song.artist.trim() ? [{ name: song.artist, id: song.artistId }] : [],
    album: song.albumName ? { name: song.albumName, id: song.albumId } : null,
    durationSec: null,
    explicit: false,
    thumbnail: song.thumbnailUrl,
    index: null,
    plays: null,
  };
}

const kindLabel = (kind: ReplayHeroCard['kind']): string =>
  translateUi(
    kind === 'MINUTES' ? 'replay.minutes_listened' : kind === 'TOP_SONG' ? 'replay.top_song' : kind === 'TOP_ARTIST' ? 'replay.top_artist' : 'replay.top_album',
  );

/** A hero card's detail line: the parts joined with a dot, as the phone's card. */
function detailText(card: ReplayHeroCard, summary: ReplaySummary): string {
  return card.details
    .map((d) => {
      switch (d.kind) {
        case 'TEXT':
          return d.text;
        case 'PLAYS':
          return playsText(d.count);
        case 'LISTENING':
          return listeningText(d.amount);
        case 'LABEL':
          return labelText(summary, appLocale);
      }
    })
    .filter((s) => s.trim() !== '')
    .join(' · ');
}

/** The hero cards: minutes, top song, top artist and top album, in a responsive grid. */
function HeroCards({ summary, onOpen }: { summary: ReplaySummary; onOpen: (page: ReplayStoryPage, from: HTMLElement) => void }) {
  return (
    <ul className="mx-(--body-gutter) mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 @min-[1000px]/page:grid-cols-4">
      {cardsOf(summary).map((card) => (
        <li key={card.kind} className="min-w-0">
          <button
            type="button"
            aria-label={`${kindLabel(card.kind)}: ${card.value}`}
            onClick={(e) => onOpen(card.page, e.currentTarget)}
            className="flex w-full min-w-0 items-center gap-4 rounded-[20px] bg-quaternary p-4 text-start transition-[background-color] hover:bg-quinary "
          >
          {/* The wrapper sets the width: Artwork's own frame is full width, and would win over a class put on it here. */}
          <div className="w-[88px] flex-none">
            <Artwork src={card.artworkUrl} displayWidth={112} radius={14} />
          </div>
          <div className="min-w-0">
            <p className="type-callout-emphasized text-secondary">{kindLabel(card.kind)}</p>
            <p className={`truncate ${card.kind === 'MINUTES' ? 'type-header-emphasized' : 'type-title-2-emphasized'}`}>{card.value}</p>
            <p className="truncate type-body text-secondary">{detailText(card, summary)}</p>
          </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A section's heading, the shelf heading's size. */
function Heading({ children }: { children: string }) {
  return <h2 className="mx-(--body-gutter) mb-3.5 type-title-2-emphasized">{children}</h2>;
}

/** An artist as a round card: artwork, the rank over it, the name and the listening under it. */
function ArtistCircle({ row, entry }: { row: ReplayRow; entry: RankedEntry }) {
  const href = artistHref(entry.browseId);
  const body = (
    <>
      <span className="relative block w-full">
        <Artwork src={row.artworkUrl} displayWidth={280} radius="50%" />
        <span className="absolute -start-1 -top-1 grid size-7 place-items-center rounded-full bg-thin-material type-callout-emphasized">{row.rank}</span>
      </span>
      <span className="max-w-full truncate text-center type-body group-hover/circle:underline">{row.title}</span>
      <span className="max-w-full truncate text-center type-footnote text-secondary">{listeningText(formatListening(row.ms))}</span>
    </>
  );
  return (
    <div className="group/circle flex min-w-0 flex-col items-center gap-2 [contain:layout_style]">
      {href ? <PrefetchLink to={href} className="flex w-full flex-col items-center gap-2.5">{body}</PrefetchLink> : body}
    </div>
  );
}

function ArtistShelf({ summary }: { summary: ReplaySummary }) {
  const rows = artistRows(summary, 20);
  return (
    <section className={shelfSection} aria-label={translateUi('replay.your_top_artists')}>
      <ShelfTitle title={translateUi('replay.your_top_artists')} />
      <ShelfScroller key={rows.length} kind="circle">
        {rows.map((row, i) => (
          <li key={`${row.key}-${i}`}>
            <ArtistCircle row={row} entry={summary.artists[i]!} />
          </li>
        ))}
      </ShelfScroller>
    </section>
  );
}

function AlbumShelf({ summary }: { summary: ReplaySummary }) {
  const rows = albumRows(summary, 20);
  return (
    <section className={shelfSection} aria-label={translateUi('replay.your_top_albums')}>
      <ShelfTitle title={translateUi('replay.your_top_albums')} />
      <ShelfScroller key={rows.length} kind="square">
        {rows.map((row, i) => {
          const entry = summary.albums[i]!;
          const item: MusicItem = {
            kind: 'album',
            id: entry.browseId ?? '',
            title: entry.title,
            subtitle: entry.subtitle ?? '',
            artists: [],
            album: null,
            thumbnail: entry.artworkUrl,
            wide: false,
            durationSec: null,
            explicit: false,
          };
          return (
            <li key={`${row.key}-${i}`}>
              <SquareLockup item={item} />
            </li>
          );
        })}
      </ShelfScroller>
    </section>
  );
}

/** The listening hour by hour, as bars on the accent colour, the tallest at the full height. */
function HourChart({ summary }: { summary: ReplaySummary }) {
  const top = Math.max(...summary.hourOfDay, 0);
  if (top <= 0) return null;
  return (
    <div className="mt-6">
      <div role="img" aria-label={summary.peakHour === null ? undefined : translateUi('replay.listen_most_around', { hour: hourText(summary.peakHour) })} className="flex h-28 items-end gap-1">
        {summary.hourOfDay.map((ms, hour) => (
          <div
            key={hour}
            className="flex-1 rounded-t-[3px] [background:var(--keyColor)] transition-[height] duration-500 [transition-timing-function:var(--spring-soft)]"
            style={{ height: `${Math.max(2, (ms / top) * 100)}%`, opacity: ms > 0 ? 0.85 : 0.15 }}
            title={hourText(hour)}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between type-footnote text-secondary">
        <span>{hourText(0)}</span>
        <span>{hourText(12)}</span>
        <span>{hourText(23)}</span>
      </div>
      {summary.peakHour !== null && <p className="mt-3 type-body text-secondary">{translateUi('replay.listen_most_around', { hour: hourText(summary.peakHour) })}</p>}
    </div>
  );
}


const MILESTONE_COLORS: Record<string, string[]> = {
  MINUTES: ['#30D158', '#0A84FF', '#BF5AF2'],
  SONGS: ['#FFD60A', '#FF9F0A', '#FF453A'],
  ARTISTS: ['#64D2FF', '#5E5CE6', '#FF375F'],
};

/** Three rings that fill towards the next round number of minutes, songs and artists, as the phone's milestones. */
function Milestones({ summary }: { summary: ReplaySummary }) {
  return (
    <section className={shelfSection} aria-label={translateUi('replay.your_milestones')}>
      <Heading>{translateUi('replay.your_milestones')}</Heading>
      <ul className="mx-(--body-gutter) grid grid-cols-1 gap-3 sm:grid-cols-3">
        {milestonesOf(summary).map((m) => {
          const progress = Math.min(Math.max(m.value / m.next, 0), 1);
          const colors = MILESTONE_COLORS[m.kind]!;
          return (
            <li key={m.kind} className="flex min-w-0 flex-col items-center rounded-[22px] bg-quaternary px-3 py-5">
              <div className="relative size-[112px]">
                <svg viewBox="0 0 112 112" className="size-full -rotate-90" aria-hidden>
                  {colors.map((color, i) => {
                    const r = 56 - 4.5 - i * 12;
                    const c = 2 * Math.PI * r;
                    return (
                      <g key={color} fill="none" strokeWidth={9}>
                        <circle cx={56} cy={56} r={r} stroke={color} strokeOpacity={0.22} />
                        <circle cx={56} cy={56} r={r} stroke={color} strokeLinecap="round" strokeDasharray={`${c * progress} ${c}`} />
                      </g>
                    );
                  })}
                </svg>
                <span className="absolute inset-0 grid place-items-center type-title-3-emphasized">{grouped(m.value)}</span>
              </div>
              <p className="mt-3 max-w-full truncate type-body-emphasized">
                {translateUi(m.kind === 'MINUTES' ? 'replay.milestone_minutes' : m.kind === 'SONGS' ? 'replay.milestone_songs' : 'replay.milestone_artists')}
              </p>
              <p className="max-w-full truncate type-body text-secondary">{translateUi('replay.milestone_next', { value: grouped(m.next) })}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The end of the page: the Replay's songs, kept as a playlist of their own (ReplayScreen.kt's ClosingCard). */
function ClosingCard({ summary }: { summary: ReplaySummary }) {
  const songs = summary.songs.filter((s) => PLAYABLE.test(s.song.videoId)).slice(0, QUEUE_LIMIT);
  if (songs.length === 0) return null;
  const label = labelText(summary);
  const name = translateUi('replay.playlist_title', { value: label });
  const artists = `${summary.artists.slice(0, 5).map((a) => a.title).join(', ')}${summary.artists.length > 5 ? '…' : ''}`;
  const total = listeningText(formatListening(songs.reduce((sum, s) => sum + s.ms, 0)));
  const keep = async () => {
    const allTime = summary.period === ReplayPeriod.ALL_TIME;
    const lead = summary.artists[0];
    const photo = lead ? ((await findArtistImage(lead.title).catch(() => null)) ?? lead.artworkUrl) : null;
    // Its own cover, the banner itself, on it before anything shows it.
    const id = await newPlaylist(songs.map((s) => songTrack(s.song)), name, {
      word: translateUi('replay.title'),
      big: allTime ? '∞' : (summary.rangeEnd ?? new Date().toISOString()).slice(0, 4),
      period: allTime || summary.period === ReplayPeriod.YEAR ? null : label,
      artists,
      photo: photo ? artworkAtPixels(photo, 600) : null,
    });
    if (id) toast(translateUi('dj_shelves.playlist_saved', { name }));
  };
  return (
    <section className={shelfSection} aria-label={name}>
      <Heading>{name}</Heading>
      <button
        type="button"
        onClick={() => void keep()}
        className="mx-(--body-gutter) flex aspect-[2.6] w-[calc(100%-2*var(--body-gutter))] max-w-[640px] flex-col justify-between rounded-[30px] bg-[linear-gradient(180deg,#FFC107_0%,#FFA000_40%,#FF3D2E_62%,#B04A12_100%)] p-6 text-start text-white transition-transform duration-150 hover:scale-[1.01] "
      >
        <span className="flex items-center justify-between gap-4">
          <span className="type-header-emphasized">{translateUi('replay.title')}</span>
          {/* The phone's card opens the playlist; this one makes it, so it says so. */}
          <span className="flex-none rounded-pill bg-black/25 px-4 py-2 type-callout-emphasized">{translateUi('replay.keep_playlist')}</span>
        </span>
        <span className="flex flex-col">
          <span className="type-title-3-emphasized">{label}</span>
          <span className="line-clamp-2 type-body">{artists}</span>
          <span className="type-body opacity-80">{translateUi('replay.playlist_songs', { count: songs.length, total })}</span>
        </span>
      </button>
    </section>
  );
}

/** The stretches back from now, as the period menu's list: this one first, then each one before it. */
function PeriodMenu({
  anchor,
  period,
  offset,
  back,
  today,
  onOffset,
  onClose,
}: {
  anchor: HTMLElement;
  period: ReplayPeriod;
  offset: number;
  back: number;
  today: IsoDay;
  onOffset: (offset: number) => void;
  onClose: () => void;
}) {
  const offsets = Array.from({ length: back + 1 }, (_, i) => -i);
  return (
    <Menu anchor={anchor} onClose={onClose} label={translateUi('replay.title')} placement="below-start" panelClassName="max-h-[60vh]">
      {offsets.map((o) => (
        <MenuItem
          key={o}
          checked={o === offset}
          onSelect={() => {
            onClose();
            if (o !== offset) onOffset(o);
          }}
        >
          {stretchName(period, o, today)}
        </MenuItem>
      ))}
    </Menu>
  );
}

export interface ReplayViewProps {
  summary: ReplaySummary | null;
  loading: boolean;
  period: ReplayPeriod;
  offset: number;
  /** How many stretches back the period row reaches. */
  back: number;
  onPeriod: (period: ReplayPeriod) => void;
  onOffset: (offset: number) => void;
  /** The day the stretches are counted from. */
  today: IsoDay;
}

/** The Replay page: header and kind, the period row, the sentence, hero cards and the charts. */
export function ReplayView({ summary, loading, period, offset, back, onPeriod, onOffset, today }: ReplayViewProps) {
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareCard, setShareCard] = useState<ReplayStoryPage | undefined>(undefined);
  const [story, setStory] = useState<ReplayStoryPage | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const shareFrom = useRef<HTMLElement | null>(null);
  const openStory = (page: ReplayStoryPage, from: HTMLElement) => {
    returnTo.current = from;
    setStory(page);
  };
  const closeStory = () => {
    setStory(null);
    const el = returnTo.current;
    requestAnimationFrame(() => el?.focus());
  };
  const openShare = (card?: ReplayStoryPage) => {
    shareFrom.current = document.activeElement as HTMLElement | null;
    setShareCard(card);
    setSharing(true);
  };
  const closeShare = () => {
    setSharing(false);
    const el = shareFrom.current;
    requestAnimationFrame(() => el?.focus());
  };
  const queue = summary ? summary.songs.filter((s) => PLAYABLE.test(s.song.videoId)).slice(0, QUEUE_LIMIT).map((s) => songTrack(s.song)) : [];
  const context: ListContext = { source: { title: translateUi('replay.title'), type: 'other' } };
  const artwork = summary?.artists[0]?.artworkUrl ?? summary?.songs[0]?.song.thumbnailUrl ?? null;
  const showEmpty = !loading && (!summary || summary.isEmpty);

  return (
    <div className="relative min-h-full overflow-hidden pb-12">
      <ReplayGlow artwork={artwork} seed={summary?.artists[0]?.title ?? 'replay'} />
      <div className="relative">
        <PageHeader
          title={translateUi('replay.title')}
          trailing={
            <div className="flex items-center gap-2">
            {summary && !summary.isEmpty && (
              <button
                type="button"
                aria-label={translateUi('replay.share_button')}
                title={translateUi('replay.share_button')}
                onClick={() => openShare()}
                className="grid size-9 place-items-center rounded-pill bg-quaternary text-secondary transition-colors hover:text-primary"
              >
                <MdIosShare size={17} />
              </button>
            )}
            <div role="group" aria-label={translateUi('replay.title')} className="inline-flex rounded-pill bg-quaternary p-1">
              {([ReplayPeriod.WEEK, ReplayPeriod.MONTH] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={period === p}
                  onClick={() => {
                    if (period !== p) {
                      onPeriod(p);
                      onOffset(0);
                    }
                  }}
                  className={`rounded-pill px-3.5 py-1 type-callout-emphasized transition-[background-color,color] duration-150 ${period === p ? 'bg-thin-material text-primary' : 'text-secondary hover:text-primary'}`}
                >
                  {translateUi(p === ReplayPeriod.WEEK ? 'replay.kind_week' : 'replay.kind_month')}
                </button>
              ))}
            </div>
            </div>
          }
        />
        {story && summary && !summary.isEmpty && (
          <ReplayStories summary={summary} start={story} onClose={closeStory} onShare={(card) => openShare(card)} paused={sharing} />
        )}
        {sharing && summary && <ReplayShareDialog summary={summary} page={shareCard} onClose={closeShare} />}

        <div className="mx-(--body-gutter) mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={translateUi('ui.previous')}
            disabled={offset <= -back}
            onClick={() => onOffset(offset - 1)}
            className="grid size-9 place-items-center rounded-pill bg-quaternary text-secondary transition-colors hover:text-primary disabled:pointer-events-none disabled:opacity-40"
          >
            <SfArrowBack size={18} />
          </button>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menu !== null}
            onClick={(e) => setMenu(menu ? null : e.currentTarget)}
            className="inline-flex h-9 min-w-[160px] items-center justify-center gap-1.5 rounded-pill bg-quaternary px-4 type-title-3-emphasized transition-[background-color] hover:bg-quinary"
          >
            {summary ? labelText(summary) : ''}
            <MdKeyboardArrowDown size={14} className="text-secondary" />
          </button>
          <button
            type="button"
            aria-label={translateUi('ui.next')}
            disabled={offset >= 0}
            onClick={() => onOffset(offset + 1)}
            className="grid size-9 place-items-center rounded-pill bg-quaternary text-secondary transition-colors hover:text-primary disabled:pointer-events-none disabled:opacity-40"
          >
            <SfChevronRight size={18} />
          </button>
          {menu && (
            <PeriodMenu anchor={menu} period={period} offset={offset} back={back} today={today} onOffset={onOffset} onClose={() => setMenu(null)} />
          )}
          {!showEmpty && <div className="ms-auto flex gap-2">
            <button
              type="button"
              disabled={queue.length === 0}
              onClick={() => playList(queue, 0, context)}
              className="inline-flex h-9 items-center gap-2 rounded-pill bg-key-bg px-4 type-body-emphasized text-white disabled:opacity-40"
            >
              <BcPlay size={15} />
              {translateUi('local_playlist_page.play')}
            </button>
            <button
              type="button"
              disabled={queue.length === 0}
              onClick={() => shuffleList(queue, context)}
              className="inline-flex h-9 items-center gap-2 rounded-pill bg-quaternary px-4 type-body-emphasized text-primary disabled:opacity-40"
            >
              <BcShuffle size={15} />
              {translateUi('local_playlist_page.shuffle')}
            </button>
          </div>}
        </div>

        {loading && <PlainSkeleton />}
        {showEmpty && (
          <div className="grid min-h-[46vh] place-content-center justify-items-center gap-2 px-(--body-gutter) text-center" role="status">
            <SfClock size={44} className="mb-2 text-secondary opacity-65" aria-hidden />
            <p className="type-title-2-emphasized">{translateUi('replay.not_enough_listening')}</p>
            {/* Only the stretch still running can be filled. */}
            <p className="max-w-[38ch] text-balance type-body text-secondary">
              {translateUi(offset < 0 ? 'replay.empty_description' : period === ReplayPeriod.WEEK ? 'replay.not_enough_this_week' : 'replay.not_enough_this_month')}
            </p>
          </div>
        )}

        {summary && !summary.isEmpty && (
          <>
            <p className="mx-(--body-gutter) mt-6 type-title-1-emphasized">
              <span className="text-secondary">{translateUi('replay.you_listened')} </span>
              <span>{translateUi('replay.minutes_word', { value: formatMinutes(summary.totalMs) })}</span>
              <span className="text-secondary"> {whenText(summary)}</span>
            </p>
            <HeroCards summary={summary} onOpen={openStory} />
            <section className={shelfSection} aria-label={translateUi('replay.your_top_songs')}>
              <ShelfTitle title={translateUi('replay.your_top_songs')} />
              {/* TrackList carries the page gutter itself; a second one here indented it past the title. */}
              <TrackList tracks={queue.slice(0, SONG_ROWS)} variant="playlist" source={context.source} />
            </section>
            {summary.artists.length > 0 && <ArtistShelf summary={summary} />}
            {summary.albums.length > 0 && <AlbumShelf summary={summary} />}
            <Milestones summary={summary} />
            <ClosingCard summary={summary} />
            {summary.genres.length > 0 && (
              <section className={shelfSection} aria-label={translateUi('replay.top_genres')}>
                <Heading>{translateUi('replay.top_genres')}</Heading>
                <ul className="mx-(--body-gutter) flex flex-wrap gap-2">
                  {genreRows(summary, 24).map((row) => (
                    <li key={row.key} className="rounded-pill bg-quaternary px-3.5 py-1.5 type-body">
                      {row.title} <span className="text-secondary">{listeningText(formatListening(row.ms))}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className={shelfSection} aria-label={translateUi('replay.listening_shape')}>
              <Heading>{translateUi('replay.listening_shape')}</Heading>
              <dl className="mx-(--body-gutter) grid grid-cols-3 gap-3">
                {(
                  [
                    [translateUi('replay.songs'), summary.distinctSongs],
                    [translateUi('replay.artists'), summary.distinctArtists],
                    [translateUi('replay.albums'), summary.distinctAlbums],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="rounded-[18px] bg-quaternary p-4">
                    <dt className="type-callout text-secondary">{label}</dt>
                    <dd className="m-0 type-title-1-emphasized">{grouped(value)}</dd>
                  </div>
                ))}
              </dl>
              <div className="mx-(--body-gutter)">
                {/* The hours are kept by month: a week has none, and a heading with nothing under it says nothing. */}
                {summary.peakHour !== null && <p className="mt-6 type-title-3-emphasized">{translateUi('replay.when_you_listen_the_most')}</p>}
                <HourChart summary={summary} />
                {summary.busiestDay && (
                  <p className="mt-5 type-body text-secondary">
                    {translateUi('replay.your_biggest_day', { value: formatDay(summary.busiestDay, appLocale) })}{' '}
                    <span className="text-primary">{listeningText(formatListening(summary.busiestDayMs))}</span>
                  </p>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
