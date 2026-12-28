import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useMemo, useEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { MdCheck, MdDragHandle } from '@/components/icons/mobile';
import { t } from '@/auden/backup/ui/i18n';
import { PrefetchLink } from '@/components/PrefetchLink';
import { PauseIcon, PlayIcon } from '@/components/icons/Transport';
import type { ArtistRef, Track } from '@/data/music/types';
import { usePlayer } from '@/state/player';
import { useSelection } from '@/state/selection';
import { Artwork } from './Artwork';
import { ExplicitBadge } from './ExplicitBadge';
import { OnDeviceMark } from '@/auden/library/ui/OnDeviceMark';
import { albumHref, artistHref, formatDuration } from './links';
import { playList, playTrack, prepareTrack, type ListContext } from './play';
import { isTrackRowCurrent } from './nowPlayingMatch';
import { PlayingIndicator } from './PlayingIndicator';
import { TrackMenu } from './TrackMenu';

type Variant = 'album' | 'playlist';

const ROW_HEIGHT: Record<Variant, number> = { album: 46, playlist: 54 };
/** Below this, plain rows: an album or a short playlist gains nothing from virtualizing. */
const VIRTUALIZE_FROM = 80;

interface TrackListProps {
  tracks: Track[];
  variant: Variant;
  /** Album artwork, for rows that have none of their own (album tracks). */
  fallbackArtwork?: string | null;
  /** The album's artists, credited when a track has none of its own. */
  fallbackArtists?: ArtistRef[];
  /** Called when the list nears its end, to load the next page of a long playlist. */
  onNearEnd?: () => void;
  /** Where the list comes from: playing a row queues the list from there. Without it, a row plays alone. */
  source?: ListContext['source'];
  /** Optional override when playing a filtered subset while queueing from the full list. */
  onPlayTrack?: (track: Track, index: number) => void;
  /**
   * Drag to reorder (a playlist): `entryIds[i]` is row i's entry. Dropping a row on another calls
   * `onDrop(dragged, target)`; each row shows a grip on hover or focus.
   */
  reorder?: { entryIds: number[]; onDrop: (draggedEntryId: number, targetEntryId: number) => void };
  /** Extra controls for row i, placed in its trailing cell (the caller positions and reveals them). */
  rowActions?: (index: number) => ReactNode;
}

/* Multi-selection (state/selection.ts): a checkbox in the first column, the row click toggles. */
const rowPicked = [
  'after:pointer-events-none after:absolute after:inset-x-2 after:inset-y-0 after:-z-10 after:content-[""] after:hidden after:rounded-inherit',
  'after:bg-[color-mix(in_srgb,var(--systemPrimary)_8%,transparent)] data-picked:after:block',
].join(' ');

/** A round checkbox; ticked it fills with the accent. */
function SelectBox({ checked, label, className = '', onClick }: { checked: boolean; label: string; className?: string; onClick?: (e: MouseEvent) => void }) {
  return (
    <span
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
      className={`grid size-[18px] shrink-0 place-items-center rounded-full border-[1.5px] transition-colors ${
        checked ? 'border-key bg-key text-white' : 'border-current text-tertiary'
      } ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {checked && <MdCheck size={12} aria-hidden="true" />}
    </span>
  );
}

/** The drag-to-reorder handlers of one row (see `reorder`). */
interface RowDrag {
  over: boolean;
  onDragStart: (e: DragEvent) => void;
  onDragOver: (e: DragEvent) => void;
  onDrop: (e: DragEvent) => void;
  onDragEnd: () => void;
}

/* Track lists (report §3 album rows, §14 playlist rows). */

const cell = 'flex h-full min-w-0 items-center';
// 396 / 274 / 274 / 141 at 1440px (report §14).
const playlistColumns = 'grid-cols-[minmax(0,36.5fr)_minmax(0,25.25fr)_minmax(0,25.25fr)_minmax(0,13fr)]';
// Artist and album: playlists only, and not below 768px.
const secondary = `${cell} pe-2.5 max-md:hidden`;
const tertiary = `${cell} pe-4 max-md:hidden`;
// A row from another catalogue with no YouTube Music song (yet) is dimmed.
const dimmed = 'group-data-unavailable/row:opacity-45';
const link = 'text-inherit hover:underline group-data-current/row:text-primary';

/**
 * A hairline on top of every row, hidden on hover and around the playing row;
 * a fill on hover, a stronger one for the playing row.
 */
const row = [
  'group/row relative grid items-center bg-transparent [contain:layout_style] hover:bg-tracklist-hover focus-within:bg-tracklist-hover data-unavailable:cursor-default data-over:outline-2 data-over:outline-key',
  'data-current:bg-[color-mix(in_srgb,var(--systemPrimary)_12%,transparent)]',
  'before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:border-t-[0.5px] before:border-t-divider',
  'hover:before:border-t-transparent data-current:before:border-t-transparent [&:hover+&]:before:border-t-transparent [&[data-current]+&]:before:border-t-transparent',
].join(' ');

const rowVariant: Record<Variant, string> = {
  album: 'h-[46px] grid-cols-[minmax(0,1fr)_auto] rounded-row [content-visibility:auto] [contain-intrinsic-size:auto_46px]',
  playlist: `h-[54px] ${playlistColumns} rounded-[12px] [content-visibility:auto] [contain-intrinsic-size:auto_54px] max-md:grid-cols-[minmax(0,1fr)_auto]`,
};

function Artists({ artists }: { artists: ArtistRef[] }) {
  return (
    <>
      {artists.map((artist, i) => {
        const href = artistHref(artist.id);
        return (
          <span key={`${artist.name}-${i}`}>
            {i > 0 && ', '}
            {href ? (
              <PrefetchLink to={href} className={link}>
                {artist.name}
              </PrefetchLink>
            ) : (
              artist.name
            )}
          </span>
        );
      })}
    </>
  );
}

const time: Record<Variant, string> = {
  album: 'relative justify-end pe-3 type-body tabular-nums',
  playlist: 'relative justify-end pe-[18px] type-body tabular-nums',
};

interface RowProps {
  track: Track;
  variant: Variant;
  position: number;
  fallbackArtwork: string | null | undefined;
  fallbackArtists?: ArtistRef[];
  source?: ListContext['source'];
  onPlayRow: () => void;
  drag?: RowDrag;
  actions?: ReactNode;
  /** A click on the row: toggles it while selecting (shift = range), else ctrl/cmd-click starts a selection. */
  onPick: (e: MouseEvent) => void;
}

/** Up and down arrows walk the rows (each row's first button holds the focus); Enter on it plays the row. */
function moveBetweenRows(e: ReactKeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const target = e.target as HTMLElement;
  if (target.closest('input, textarea, select, [role="menu"]')) return;
  const rows = [...document.querySelectorAll<HTMLElement>('[data-variant]')];
  const next = rows[rows.indexOf(e.currentTarget) + (e.key === 'ArrowDown' ? 1 : -1)];
  const button = next?.querySelector<HTMLElement>('button');
  if (!button) return;
  e.preventDefault();
  button.focus();
  next!.scrollIntoView({ block: 'nearest' });
}

function Row({ track, variant, position, fallbackArtwork, fallbackArtists, source, onPlayRow, drag, actions, onPick }: RowProps) {
  const current = usePlayer((s) =>
    isTrackRowCurrent(s.nowPlaying, s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null, track, {
      source,
      fallbackArtists,
    }),
  );
  const playing = usePlayer((s) => current && (s.status === 'playing' || s.status === 'buffering'));
  const togglePlay = usePlayer((s) => s.togglePlay);
  const selecting = useSelection((s) => s.selecting);
  const picked = useSelection((s) => s.picked.has(track.videoId));
  const unavailable = track.unavailable;
  const onPlay = () => (unavailable ? undefined : current ? togglePlay() : onPlayRow());
  const label = `Select ${track.title}`;

  return (
    <div
      data-enter="tracks"
      className={`${row} ${rowVariant[variant]} ${rowPicked}${selecting ? ' select-none [&_a]:pointer-events-none' : ''}`}
      data-variant={variant}
      data-current={current || undefined}
      data-picked={picked || undefined}
      data-unavailable={unavailable}
      data-over={drag?.over || undefined}
      draggable={drag ? true : undefined}
      onDragStart={drag?.onDragStart}
      onDragOver={drag?.onDragOver}
      onDrop={drag?.onDrop}
      onDragEnd={drag?.onDragEnd}
      title={unavailable === 'matching' ? translateUi('pc.looking_for_this_on_youtube_music') : unavailable === 'missing' ? translateUi('pc.not_found_on_youtube_music') : undefined}
      onClick={onPick}
      onDoubleClick={selecting ? undefined : onPlay}
      onKeyDown={moveBetweenRows}
    >
      <div className={`${cell} gap-3 ${variant === 'playlist' ? 'pe-3' : ''}`}>
        {drag && (
          <MdDragHandle
            size={16}
           
            aria-hidden="true"
            className="pointer-events-none absolute start-[3px] top-1/2 -translate-y-1/2 cursor-grab text-tertiary opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100"
          />
        )}
        <div className={`relative grid w-10 shrink-0 place-items-center${variant === 'playlist' ? (drag ? ' ms-[24px]' : ' ms-[7px]') : ''}`}>
          {selecting ? (
            <SelectBox checked={picked} label={label} />
          ) : (
            <>
              {variant === 'playlist' ? (
                <>
                  <Artwork src={track.thumbnail ?? fallbackArtwork ?? null} displayWidth={40} radius="var(--radius-artwork-small)" />
                  {current && (
                    // Android's 3-bar now-playing badge centered over the artwork.
                    <PlayingIndicator
                      playing={playing}
                      className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 group-hover/row:invisible"
                    />
                  )}
                </>
              ) : (
                <span className="type-body text-secondary group-hover/row:invisible">
                  {current ? (
                    <PlayingIndicator playing={playing} plate={false} className="text-primary group-hover/row:invisible" />
                  ) : (
                    (track.index ?? position)
                  )}
                </span>
              )}
              <button
                className={`absolute inset-0 grid place-items-center rounded-artwork-sm opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 group-data-unavailable/row:hidden ${
                  variant === 'playlist' ? 'bg-lockup-hover text-white' : 'text-primary'
                }`}
                aria-label={playing ? translateUi('pc.pause_title', { title: track.title }) : translateUi('pc.play_title', { title: track.title })}
                // A modified click is a selection pick (the row handles it), not a play.
                onClick={(e) => (e.metaKey || e.ctrlKey || e.shiftKey ? undefined : onPlay())}
                disabled={!!unavailable}
              >
                {playing ? <PauseIcon size={variant === 'playlist' ? 18 : 16} /> : <PlayIcon size={variant === 'playlist' ? 18 : 16} />}
              </button>
              {/* Outside selection, the checkbox fades in at the slot's left edge; ticking it starts a selection with this row. */}
              <SelectBox
                checked={false}
                label={label}
                onClick={(e) => {
                  // Stops the row's own click, which would otherwise pick this row a second time.
                  e.stopPropagation();
                  useSelection.getState().enter(prepareTrack(track, { fallbackArtwork, fallbackArtists, source }));
                }}
                className={`absolute z-10 opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 ${
                  // Over a cover it takes the corner, clear of the play glyph in the middle.
                  variant === 'playlist' ? 'start-0.5 top-0.5 scale-[0.8] text-white' : '-start-1 top-1/2 -translate-y-1/2 scale-[0.8] text-tertiary'
                }`}
              />
            </>
          )}
        </div>
        <div
          className={`flex min-w-0 flex-col ${dimmed} group-data-[unavailable=matching]/row:animate-matching motion-reduce:group-data-[unavailable=matching]/row:animate-none`}
        >
          <div className="flex min-w-0 items-center">
            <span className="truncate type-body text-primary">{track.title}</span>
            {track.explicit && <ExplicitBadge />}
            <OnDeviceMark track={track} />
          </div>
          {variant === 'album' && track.artists.length > 0 && (
            <div className="truncate type-callout">
              <Artists artists={track.artists} />
            </div>
          )}
        </div>
      </div>
      {variant === 'playlist' && (
        <>
          <div className={`${secondary} ${dimmed}`}>
            <span className="truncate type-body">
              <Artists artists={track.artists} />
            </span>
          </div>
          <div className={`${tertiary} ${dimmed}`}>
            <span className="truncate type-body">
              {track.album &&
                (albumHref(track.album.id) ? (
                  <PrefetchLink to={albumHref(track.album.id)!} className={link}>
                    {track.album.name}
                  </PrefetchLink>
                ) : (
                  track.album.name
                ))}
            </span>
          </div>
        </>
      )}
      <div className={`${cell} ${time[variant]} ${dimmed}`}>
        {/* The ⋯ button (TrackMenu) takes the time's place on hover, as Apple's rows do. */}
        {/* A row with its own actions hides the time on hover even when unavailable, so they never overlap it. */}
        {/* While selecting there is no ⋯ and no row actions, so the time stays. */}
        <span className={selecting || (unavailable && !actions) ? undefined : 'group-focus-within/row:invisible group-hover/row:invisible group-has-[[data-open]]/row:invisible'}>
          {unavailable === 'missing' ? translateUi('pc.not_found') : formatDuration(track.durationSec)}
        </span>
        {!selecting && actions}
        {!unavailable && !selecting && (
          <TrackMenu
            track={prepareTrack(track, { fallbackArtwork, fallbackArtists, source })}
            source={source}
            className="absolute end-2.5 hidden size-7 place-items-center rounded-full text-secondary group-focus-within/row:grid group-hover/row:grid hover:bg-quinary hover:text-primary data-open:grid"
          />
        )}
      </div>
    </div>
  );
}

function Header({ reorder, selecting, allPicked, onToggleAll, showTime }: { reorder: boolean; selecting: boolean; allPicked: boolean; onToggleAll: () => void; showTime: boolean }) {
  return (
    <div data-enter="tracks" className={`grid h-8 items-center ${playlistColumns} type-callout-emphasized text-secondary max-md:hidden`} aria-hidden={selecting ? undefined : true}>
      <div className={`${cell} gap-3 ${reorder ? 'ps-[24px]' : 'ps-[7px]'}`}>
        {selecting && (
          // The select-all checkbox sits where the rows' checkboxes do.
          <button type="button" aria-label={t('selection.select_all')} onClick={onToggleAll} className="grid w-10 shrink-0 cursor-pointer place-items-center">
            <SelectBox checked={allPicked} label={t('selection.select_all')} />
          </button>
        )}
        {translateUi('pc.song')}
      </div>
      <div className={secondary}>{translateUi('pc.artist')}</div>
      <div className={tertiary}>{translateUi('pc.album')}</div>
      <div className={`${cell} ${time.playlist}`}>{showTime ? translateUi('pc.time') : null}</div>
    </div>
  );
}

/**
 * A row's identity is its song, not its place: with the place as key, removing a song hands its row, and the menu
 * open on it, to the next one. A song listed twice counts its appearances.
 */
export function rowKeys(tracks: Track[]): string[] {
  const seen = new Map<string, number>();
  return tracks.map(({ videoId }) => {
    const nth = seen.get(videoId) ?? 0;
    seen.set(videoId, nth + 1);
    return `${videoId}#${nth}`;
  });
}

/**
 * Album and playlist track lists (report §3, §14): hairline-divided rows,
 * hover fill, the number (or artwork) turning into a play button. Long lists
 * are virtualized against the page's scroll container (prompt §3).
 */
export function TrackList({ tracks, variant, fallbackArtwork, fallbackArtists, onNearEnd, source, onPlayTrack, reorder, rowActions }: TrackListProps) {
  const selecting = useSelection((s) => s.selecting);
  const allPicked = useSelection((s) => tracks.length > 0 && tracks.every((t) => s.picked.has(t.videoId)));
  useEffect(() => {
    if (selecting) useSelection.getState().offer(tracks);
  }, [selecting, tracks]);
  const prepare = (track: Track) => prepareTrack(track, { fallbackArtwork, fallbackArtists, source });
  /** A click on row i: outside selection ctrl/cmd-click starts one; inside, it toggles (shift extends from the last toggled). */
  const pickRow = (i: number, e: MouseEvent) => {
    const sel = useSelection.getState();
    const track = prepare(tracks[i]!);
    if (!sel.selecting) {
      if (e.ctrlKey || e.metaKey) sel.enter(track);
      return;
    }
    if (e.shiftKey && sel.anchor) {
      const from = tracks.findIndex((t) => t.videoId === sel.anchor);
      if (from >= 0) {
        const [lo, hi] = from < i ? [from, i] : [i, from];
        sel.selectAll(tracks.slice(lo, hi + 1).map(prepare));
        return;
      }
    }
    sel.toggle(track);
  };
  const toggleAll = () => {
    const sel = useSelection.getState();
    if (allPicked) sel.deselect(tracks);
    else sel.selectAll(tracks.map(prepare));
  };
  const playRow = (i: number) => {
    const track = tracks[i]!;
    if (onPlayTrack) return onPlayTrack(track, i);
    // Rows from another catalogue that found no YouTube Music song stay out of the queue.
    if (source) {
      const playable = tracks.filter((t) => !t.unavailable);
      return playList(playable, Math.max(0, playable.indexOf(track)), { source, fallbackArtwork, fallbackArtists });
    }
    playTrack(track.artists.length || !fallbackArtists ? track : { ...track, artists: fallbackArtists }, fallbackArtwork);
  };
  const container = useRef<HTMLDivElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  useEffect(() => setScrollElement(document.getElementById('scrollable-page')), []);
  const virtual = tracks.length >= VIRTUALIZE_FROM;
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const dragFor = (i: number): RowDrag | undefined => {
    const entryId = reorder?.entryIds[i];
    if (!reorder || entryId === undefined) return undefined;
    return {
      over: over === entryId,
      onDragStart: (e) => {
        setDragging(entryId);
        e.dataTransfer.effectAllowed = 'move';
      },
      onDragOver: (e) => {
        if (dragging === null) return;
        e.preventDefault();
        setOver(entryId);
      },
      onDrop: (e) => {
        e.preventDefault();
        // By entry id, never by index: the list may have changed under a stale drag.
        if (dragging !== null && dragging !== entryId) reorder.onDrop(dragging, entryId);
        setDragging(null);
        setOver(null);
      },
      onDragEnd: () => (setDragging(null), setOver(null)),
    };
  };

  const keys = useMemo(() => rowKeys(tracks), [tracks]);
  const virtualizer = useVirtualizer({
    count: virtual ? tracks.length : 0,
    getItemKey: (i) => keys[i] ?? i,
    getScrollElement: () => scrollElement,
    estimateSize: () => ROW_HEIGHT[variant],
    overscan: 10,
    scrollMargin: container.current?.offsetTop ?? 0,
  });

  const items = virtual ? virtualizer.getVirtualItems() : [];
  const last = items[items.length - 1];
  useEffect(() => {
    if (!onNearEnd) return;
    if (virtual ? last && last.index >= tracks.length - 20 : true) onNearEnd();
  }, [last?.index, tracks.length, virtual, onNearEnd]);

  return (
    <div className="mx-(--body-gutter) type-callout text-secondary" data-variant={variant} role="table" aria-label={translateUi('pc.songs')}>
      {variant === 'playlist' && <Header reorder={!!reorder} selecting={selecting} allPicked={allPicked} onToggleAll={toggleAll} showTime={tracks.length === 0 || tracks.some((t) => t.durationSec)} />}
      <div ref={container}>
        {virtual ? (
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {items.map((item) => (
              <div
                key={item.key}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  transform: `translate3d(0, ${item.start - virtualizer.options.scrollMargin}px, 0)`,
                }}
              >
                <Row
                  track={tracks[item.index]!}
                  variant={variant}
                  position={item.index + 1}
                  fallbackArtwork={fallbackArtwork}
                  fallbackArtists={fallbackArtists}
                  source={source}
                  onPlayRow={() => playRow(item.index)}
                  drag={dragFor(item.index)}
                  actions={rowActions?.(item.index)}
                  onPick={(e) => pickRow(item.index, e)}
                />
              </div>
            ))}
          </div>
        ) : (
          tracks.map((track, i) => (
            <Row
              key={keys[i]}
              track={track}
              variant={variant}
              position={i + 1}
              fallbackArtwork={fallbackArtwork}
              fallbackArtists={fallbackArtists}
              source={source}
              onPlayRow={() => playRow(i)}
              drag={dragFor(i)}
              actions={rowActions?.(i)}
              onPick={(e) => pickRow(i, e)}
            />
          ))
        )}
      </div>
    </div>
  );
}
