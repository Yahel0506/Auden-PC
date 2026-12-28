import type { CSSProperties, ReactNode } from 'react';
import { locale, t as translateUi } from '@/auden/backup/ui/i18n';
import { sizedArtwork } from '@/lib/artwork';
import { formatHour, artistRows, albumRows, songRows, grouped, type ReplayRow } from '../../rows';
import { replayYearRange, revealAtMs, type ReplayYear, type YearSlide, type ListeningPersonality } from '../../year';
import { Appear, Cover, CountUp, DISPLAY_CLASS, Detail, Kicker, Stage, Words, tr, useCard, type CardCtx } from './ReplayYearParts';
import { SummaryCard } from './ReplayYearSummary';

/** The eight personalities' words and their small lines, as the phone names them. */
const PERSONALITY: Record<ListeningPersonality, [string, string]> = {
  NIGHT_OWL: ['night_owl', 'night_owl_detail'],
  EARLY_BIRD: ['early_bird', 'early_bird_detail'],
  GOLDEN_HOUR: ['golden_hour', 'golden_hour_detail'],
  DAYTIME: ['daytime', 'daytime_detail'],
  ALL_DAY: ['all_day', 'all_day_detail'],
};

/** A card's big line, at the display type's size, arriving at [at]. */
function Big({ at, size, children, color, dur, scale, y = 22 }: {
  at: number;
  size: number;
  children: ReactNode;
  color?: string;
  dur?: number;
  scale?: number;
  y?: number;
}) {
  return (
    <Appear at={at} dur={dur} y={y} scale={scale} className={`${DISPLAY_CLASS} max-w-full text-center`}>
      <span className="block break-words" style={{ fontSize: size, lineHeight: 1.04, color }}>
        {children}
      </span>
    </Appear>
  );
}

/** The fully-formed card for [slide], from the phone's layouts. */
export function YearCardBody({ slide }: { slide: YearSlide }) {
  const ctx = useCard();
  const { year, accent, onShare } = ctx;
  const reveal = revealAtMs(slide);
  switch (slide) {
    case 'OPENER':
      return <Opener year={year} />;
    case 'MINUTES_TEASE':
      return <Tease title={tr('minutes_tease_title')} detail={tr('minutes_tease_detail')} color={accent} at={reveal} />;
    case 'MINUTES':
      return <Minutes ctx={ctx} reveal={reveal} />;
    case 'BUSIEST_DAY':
      return <BusiestDay ctx={ctx} reveal={reveal} />;
    case 'BUSIEST_SONG':
      return <BusiestSong ctx={ctx} reveal={reveal} />;
    case 'CLOCK':
      return <Clock ctx={ctx} reveal={reveal} />;
    case 'PERSONALITY':
      return <Personality ctx={ctx} reveal={reveal} />;
    case 'GENRES':
      return <Genres ctx={ctx} reveal={reveal} />;
    case 'ARTIST_TEASE':
      return <Tease title={tr('artist_start')} detail={tr('artist_tease_detail')} color="#fff" at={reveal} />;
    case 'ALBUM_TEASE':
      return <Tease title={tr('albums')} detail={tr('artist_tease_detail')} color="#fff" at={reveal} />;
    case 'SONG_TEASE':
      return <SongTease ctx={ctx} reveal={reveal} />;
    case 'ARTIST_THIRD':
    case 'ARTIST_SECOND':
    case 'ARTIST_REVEAL':
      return <ArtistPlace ctx={ctx} slide={slide} />;
    case 'TOP_ARTISTS':
      return <Ranking title={tr('top_artists')} rows={artistRows(year.data.summary, 5)} circular accent={accent} />;
    case 'ALBUM_THIRD':
    case 'ALBUM_SECOND':
    case 'ALBUM_REVEAL':
      return <AlbumPlace ctx={ctx} slide={slide} />;
    case 'ALBUMS':
      return <Ranking title={tr('albums')} rows={albumRows(year.data.summary, 5)} accent={accent} />;
    case 'SONG_THIRD':
    case 'SONG_SECOND':
    case 'SONG_REVEAL':
      return <SongPlace ctx={ctx} slide={slide} />;
    case 'TOP_SONGS':
      return <Ranking title={tr('top_songs')} rows={songRows(year.data.summary, 5)} accent={accent} />;
    case 'MONTHS':
      return <Months ctx={ctx} reveal={reveal} />;
    case 'DISCOVERY':
      return <Discovery ctx={ctx} reveal={reveal} />;
    case 'SUMMARY':
      return <SummaryCard year={year} accent={accent} onShare={onShare} />;
    default:
      return null;
  }
}

// ── The opener ──────────────────────────────────────────────────────────────

/** The question alone on the dark, then the year over a wall of covers. */
function Opener({ year }: { year: ReplayYear }) {
  const summary = year.data.summary;
  const reveal = revealAtMs('OPENER');
  const covers = [...new Set([...summary.songs.map((s) => s.song.thumbnailUrl), ...summary.albums.map((a) => a.artworkUrl)])]
    .filter((u): u is string => Boolean(u))
    .slice(0, 21);
  const rows = [0, 1, 2].map((r) => covers.filter((_, i) => i % 3 === r));
  // Not clipped to the column: the wall of covers runs past its edges, as it does across the whole story.
  return (
    <div className="relative h-full w-full">
      <div className="ry-out absolute inset-0 flex items-center justify-center px-7" style={{ '--ry-at': '2600ms' } as CSSProperties}>
        <Words text={tr('ready')} at={300} stagger={160} className={`${DISPLAY_CLASS} text-[40px]`} />
      </div>
      <div className="ry-fade absolute inset-x-0 top-1/2 h-[420px] -translate-y-1/2 opacity-60" style={{ '--ry-at': '2600ms', '--ry-dur': '800ms' } as CSSProperties}>
        <div className="absolute inset-x-[-90px] top-0 flex h-full -rotate-9 flex-col justify-center gap-2.5 [mask-image:linear-gradient(transparent,#000_20%,#000_80%,transparent),linear-gradient(90deg,transparent,#000_14%,#000_86%,transparent)] [mask-composite:intersect]">
          {rows.map((row, r) => (
            <WallRow key={r} covers={row} index={r} />
          ))}
        </div>
      </div>
      <div className="absolute inset-x-0 top-1/2 h-[420px] -translate-y-1/2 bg-[radial-gradient(closest-side,rgba(0,0,0,0.72),rgba(0,0,0,0.25)_75%,transparent)]" />
      <Stage>
        <Kicker at={2850}>{tr('opener_start')}</Kicker>
        <div className="flex justify-center">
          {String(year.year)
            .split('')
            .map((digit, i) => (
              <Appear key={i} at={reveal - 600 + i * 140} y={40} scale={0.9} className={`${DISPLAY_CLASS} text-[112px] leading-none`}>
                {digit}
              </Appear>
            ))}
        </div>
        <Kicker at={reveal + 200}>{tr('opener_end')}</Kicker>
        <div className="h-6" />
        <Detail at={reveal + 900}>{tr('opener_detail')}</Detail>
      </Stage>
    </div>
  );
}

/** One row of the wall: its covers twice over, so the drift loops without a seam. */
function WallRow({ covers, index }: { covers: string[]; index: number }) {
  const shown = covers.length ? [...covers, ...covers] : [];
  return (
    <div
      className="ry-marquee-x flex w-max gap-2.5"
      style={{ '--ry-loop': `${34 + index * 7}s`, '--ry-travel': '-50%', animationDirection: index % 2 ? 'reverse' : 'normal' } as CSSProperties}
    >
      {shown.map((url, i) => (
        <Cover key={i} url={url} label="" size={96} round="rounded-[10px]" />
      ))}
    </div>
  );
}

// ── Shared pieces ───────────────────────────────────────────────────────────

function Tease({ title, detail, color, at }: { title: string; detail: string; color: string; at: number }) {
  return (
    <Stage>
      <Words text={title} at={250} color={color} className={`${DISPLAY_CLASS} text-[36px]`} />
      <div className="h-[18px]" />
      <Detail at={at + 500}>{detail}</Detail>
    </Stage>
  );
}

// ── Minutes, the day, the clock ─────────────────────────────────────────────

function Minutes({ ctx, reveal }: { ctx: CardCtx; reveal: number }) {
  const summary = ctx.year.data.summary;
  const countFor = 2_000;
  const digits = grouped(summary.minutes).length;
  const days = summary.minutes / 1_440;
  const amount = days >= 1
    ? tr('minutes_days_value', { v1: days.toFixed(1) })
    : tr('minutes_hours_value', { v1: grouped(summary.hours) });
  return (
    <Stage>
      <Kicker at={200}>{tr('minutes_start')}</Kicker>
      <div className="h-4" />
      <CountUp
        target={summary.minutes}
        start={reveal}
        duration={countFor}
        format={grouped}
        className={`${DISPLAY_CLASS} block tabular-nums`}
        style={{ fontSize: digits > 7 ? 70 : 92, color: ctx.accent }}
      />
      <Appear at={reveal + 300} className={`${DISPLAY_CLASS} text-[34px]`}>
        {translateUi('replay_year.minutes_word', { count: summary.minutes })}
      </Appear>
      <div className="h-[30px]" />
      <Words
        text={`${tr('minutes_days_start')} ${amount} ${tr('minutes_days_end')}`}
        at={reveal + countFor + 300}
        stagger={60}
        className="text-[21px] font-semibold leading-[25px] text-white/90"
      />
    </Stage>
  );
}

function parseDay(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function BusiestDay({ ctx, reveal }: { ctx: CardCtx; reveal: number }) {
  const summary = ctx.year.data.summary;
  const day = summary.busiestDay ? parseDay(summary.busiestDay) : null;
  if (!day) return null;
  const date = new Date(Date.UTC(day.y, day.m - 1, day.d));
  const weekday = date.toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' });
  const month = date.toLocaleDateString(locale, { month: 'long', timeZone: 'UTC' });
  const minutes = Math.trunc(summary.busiestDayMs / 60_000);
  return (
    <Stage>
      <Kicker at={200}>{tr('busiest_start')}</Kicker>
      <div className="h-[22px]" />
      <Kicker at={reveal - 200} color={ctx.accent}>
        {weekday.charAt(0).toUpperCase() + weekday.slice(1)}
      </Kicker>
      <Appear at={reveal} dur={900} y={30} scale={0.85} className={`${DISPLAY_CLASS} text-[150px] leading-[0.92]`}>
        <span style={{ color: ctx.accent }}>{day.d}</span>
      </Appear>
      <Big at={reveal + 250} size={40}>
        {month.charAt(0).toUpperCase() + month.slice(1)}
      </Big>
      <div className="h-[34px]" />
      <CountUp target={minutes} start={reveal + 900} duration={1_400} format={grouped} className={`${DISPLAY_CLASS} block`} style={{ fontSize: 54 }} />
      <Appear at={reveal + 1_100} className={`${DISPLAY_CLASS} text-[22px] text-white/80`}>
        {translateUi('replay_year.minutes_word', { count: minutes })}
      </Appear>
    </Stage>
  );
}

function BusiestSong({ ctx, reveal }: { ctx: CardCtx; reveal: number }) {
  const song = ctx.year.data.busiestDaySong;
  if (!song) return null;
  return (
    <Stage>
      <Kicker at={200}>{tr('busiest_song_start')}</Kicker>
      <div className="h-6" />
      <Appear at={reveal - 400} dur={900} y={0} scale={1.1}>
        <Cover url={song.thumbnailUrl} label={song.title} size={280} round="rounded-[16px]" alt={song.title} />
      </Appear>
      <div className="h-6" />
      <Big at={reveal + 300} size={30}>
        {song.title}
      </Big>
      <div className="h-1" />
      <Detail at={reveal + 600}>
        <span style={{ color: ctx.accent }}>{song.artist}</span>
      </Detail>
    </Stage>
  );
}

function Clock({ ctx, reveal }: { ctx: CardCtx; reveal: number }) {
  const summary = ctx.year.data.summary;
  const peak = summary.peakHour;
  if (peak === null) return null;
  const hours = summary.hourOfDay;
  const max = Math.max(1, ...hours);
  return (
    <Stage>
      <Kicker at={200}>{tr('clock_start')}</Kicker>
      <div className="h-2" />
      <Big at={reveal} size={80} color={ctx.accent}>
        {formatHour(peak)}
      </Big>
      <div className="h-[34px]" />
      <div className="flex h-[120px] w-full items-end gap-[3px]">
        {Array.from({ length: 24 }, (_, h) => {
          const share = (hours[h] ?? 0) / max;
          return (
            <div
              key={h}
              className="ry-bar flex-1 rounded-pill"
              style={{
                height: `${Math.round((0.05 + 0.95 * share) * 100)}%`,
                background: h === peak ? ctx.accent : 'rgba(255,255,255,0.32)',
                '--ry-at': `${reveal - 500 + h * 35}ms`,
                '--ry-dur': '700ms',
              } as CSSProperties}
            />
          );
        })}
      </div>
    </Stage>
  );
}

function Personality({ ctx, reveal }: { ctx: CardCtx; reveal: number }) {
  const personality = ctx.year.personality;
  if (!personality) return null;
  const [title, detail] = PERSONALITY[personality];
  return (
    <Stage>
      <Kicker at={200}>{tr('personality_start')}</Kicker>
      <div className="h-3.5" />
      <Words text={tr(title)} at={reveal} stagger={110} color={ctx.accent} className={`${DISPLAY_CLASS} text-[50px]`} />
      <div className="h-[18px]" />
      <Detail at={reveal + 800}>{tr(detail)}</Detail>
    </Stage>
  );
}

function Genres({ ctx, reveal }: { ctx: CardCtx; reveal: number }) {
  const genres = ctx.year.data.summary.genres.slice(0, 5);
  return (
    <Stage>
      <Big at={200} size={32}>
        {tr('genres_start')}
      </Big>
      <div className="h-[26px]" />
      <div className="w-full">
        {genres.map((genre, i) => {
          const name = genre.title.replace(/^./, (c) => c.toUpperCase());
          return (
            <Appear key={genre.title} at={reveal + i * 180} y={20} className="w-full">
              <div className="flex items-center gap-3 py-2.5">
                <span className="w-8 text-left text-[20px] font-bold" style={{ color: i === 0 ? ctx.accent : 'rgba(255,255,255,0.6)' }}>
                  {i + 1}
                </span>
                <span
                  className={`${DISPLAY_CLASS} truncate text-left`}
                  style={{ fontSize: i === 0 ? 32 : 27, color: i === 0 ? ctx.accent : '#fff' }}
                >
                  {name}
                </span>
              </div>
              {i < genres.length - 1 && <div className="h-px w-full bg-white/14" />}
            </Appear>
          );
        })}
      </div>
    </Stage>
  );
}

// ── The countdowns ──────────────────────────────────────────────────────────

function SongTease({ ctx, reveal }: { ctx: CardCtx; reveal: number }) {
  const distinct = ctx.year.data.summary.distinctSongs;
  return (
    <Stage>
      <Kicker at={150}>{tr('song_tease_start')}</Kicker>
      <div className="h-2.5" />
      <CountUp target={distinct} start={reveal} duration={1_500} format={grouped} className={`${DISPLAY_CLASS} block`} style={{ fontSize: 88, color: ctx.accent }} />
      <Appear at={reveal + 250} className={`${DISPLAY_CLASS} text-[32px]`}>
        {translateUi('replay_year.songs_word', { count: distinct })}
      </Appear>
      <div className="h-[30px]" />
      <Detail at={reveal + 1_900}>{tr('song_tease_detail')}</Detail>
    </Stage>
  );
}

/**
 * A full-screen picture of a place. The phone's fills the screen; here it is wider than the story's column and melts
 * into the liquid at both sides. As wide as the column or narrower (a small window), it has no sides to melt.
 */
function PictureStage({ children }: { children: ReactNode }) {
  return <div className="ry-picture absolute inset-y-0 left-1/2 -translate-x-1/2 overflow-hidden">{children}</div>;
}

/** One place of the artists: the photograph in grey and shadow, a spot of colour finding it, then the colour. */
function ArtistPlace({ ctx, slide }: { ctx: CardCtx; slide: YearSlide }) {
  const place = slide === 'ARTIST_THIRD' ? 3 : slide === 'ARTIST_SECOND' ? 2 : 1;
  const row = artistRows(ctx.year.data.summary, 3)[place - 1];
  const reveal = revealAtMs(slide);
  if (!row) return null;
  return (
    <div className="absolute inset-0">
      <PictureStage>
      <img src={row.artworkUrl ? sizedArtwork(row.artworkUrl, 720) : undefined} alt="" className="absolute inset-0 h-full w-full object-cover grayscale opacity-55" />
      <div className="absolute inset-0 bg-black/60" />
      <div className="ry-spot absolute inset-0" style={{ '--ry-at': `${reveal - 300}ms`, '--ry-dur': '1300ms', WebkitMaskImage: 'radial-gradient(circle at 50% 42%, #000 var(--ry-r), transparent calc(var(--ry-r) + 18%))', maskImage: 'radial-gradient(circle at 50% 42%, #000 var(--ry-r), transparent calc(var(--ry-r) + 18%))' } as CSSProperties}>
        {row.artworkUrl && <img src={sizedArtwork(row.artworkUrl, 720)} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black/88 via-black/40 to-transparent" />
      </PictureStage>
      <PlaceCaption place={place} row={row} detail={tr('minutes_together', { v1: grouped(Math.trunc(row.ms / 60_000)) })} accent={ctx.accent} reveal={reveal} />
    </div>
  );
}

function AlbumPlace({ ctx, slide }: { ctx: CardCtx; slide: YearSlide }) {
  const place = slide === 'ALBUM_THIRD' ? 3 : slide === 'ALBUM_SECOND' ? 2 : 1;
  const row = albumRows(ctx.year.data.summary, 3)[place - 1];
  const reveal = revealAtMs(slide);
  if (!row) return null;
  const side = place === 1 ? 250 : 220;
  const open = reveal - 750;
  return (
    <Stage>
      <div className="relative" style={{ width: side, height: side }}>
        <div className="ry-record-out absolute inset-0" style={{ '--ry-at': `${open + 500}ms`, '--ry-dur': '1000ms', '--ry-slide': place === 1 ? '55%' : '42%' } as CSSProperties}>
          <Vinyl label={row.artworkUrl} size={side * 0.96} />
        </div>
        <div className="ry-cover-in absolute inset-0" style={{ '--ry-at': `${open}ms`, '--ry-dur': '700ms' } as CSSProperties}>
          <Cover url={row.artworkUrl} label={row.title} size={side} round="rounded-[4px]" className="shadow-[0_18px_50px_rgba(0,0,0,0.55)]" />
        </div>
      </div>
      <div className="h-[26px]" />
      <PlaceCaption place={place} row={row} detail={tr('minutes_together', { v1: grouped(Math.trunc(row.ms / 60_000)) })} accent={ctx.accent} reveal={reveal} />
    </Stage>
  );
}

/** A record: black, with its grooves, and the album's cover as its label. */
function Vinyl({ label, size }: { label: string | null; size: number }) {
  return (
    <div className="relative flex items-center justify-center rounded-full bg-[#0e0e10] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]" style={{ width: size, height: size, background: 'repeating-radial-gradient(circle, #0e0e10 0 2px, #17171b 3px 4px)' }}>
      <Cover url={label} label="" size={size * 0.36} round="rounded-full" />
      <div className="absolute rounded-full bg-[#0e0e10]" style={{ width: size * 0.04, height: size * 0.04 }} />
    </div>
  );
}

function SongPlace({ ctx, slide }: { ctx: CardCtx; slide: YearSlide }) {
  const place = slide === 'SONG_THIRD' ? 3 : slide === 'SONG_SECOND' ? 2 : 1;
  const songs = ctx.year.data.summary.songs;
  const entry = songRows(ctx.year.data.summary, 3)[place - 1];
  const reveal = revealAtMs(slide);
  if (!entry) return null;
  // The search, simplified: three columns of the year's covers drifting past, then the chosen one in the middle.
  const art = [...new Set(songs.map((s) => s.song.thumbnailUrl).filter((u): u is string => Boolean(u)))];
  const columns = [0, 1, 2].map((c) => art.filter((_, i) => i % 3 === c));
  return (
    <div className="absolute inset-0">
      <PictureStage>
      <div className="absolute inset-y-0 left-1/2 flex w-full max-w-[460px] -translate-x-1/2 justify-center gap-2 opacity-45">
        {columns.map((col, c) => (
          <div key={c} className="ry-marquee-y flex w-[32%] flex-col gap-2" style={{ '--ry-loop': `${18 + c * 5}s`, '--ry-travel': '-50%', animationDirection: c % 2 ? 'reverse' : 'normal' } as CSSProperties}>
            {[...col, ...col].map((url, i) => (
              <Cover key={i} url={url} label="" size={130} round="rounded-[6px]" />
            ))}
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bg-black/55" />
      <div className="ry-cover-in absolute inset-0" style={{ '--ry-at': `${reveal - 350}ms`, '--ry-dur': '900ms' } as CSSProperties}>
        {entry.artworkUrl && <img src={sizedArtwork(entry.artworkUrl, 720)} alt="" className="h-full w-full object-cover" />}
        <div className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black/88 via-black/40 to-transparent" />
      </div>
      </PictureStage>
      <PlaceCaption place={place} row={entry} detail={tr('played_times', { count: entry.plays })} accent={ctx.accent} reveal={reveal} />
    </div>
  );
}

/** The caption at the foot of a full-picture place: its number, the name, who it is by and what it came to. */
function PlaceCaption({ place, row, detail, accent, reveal }: { place: number; row: ReplayRow; detail: string; accent: string; reveal: number }) {
  const first = place === 1;
  return (
    <div className="absolute inset-x-0 bottom-0 flex flex-col items-center px-7 pb-[80px] text-center">
      <Appear at={reveal} dur={first ? 800 : 650} scale={first ? 1.7 : 1.25} y={0} className={`${DISPLAY_CLASS} leading-[0.9]`}>
        <span style={{ color: accent, fontSize: first ? 96 : 72 }}>{tr('rank', { v1: place })}</span>
      </Appear>
      <div className="h-1" />
      <Big at={reveal + 300} size={first ? 40 : 34} y={0}>
        {row.title}
      </Big>
      {row.subtitle && (
        <Appear at={reveal + 550} className="mt-0.5 text-[17px] font-medium" >
          <span style={{ color: accent }}>{row.subtitle}</span>
        </Appear>
      )}
      <div className="h-1" />
      <Detail at={reveal + 800}>{detail}</Detail>
    </div>
  );
}

// ── Rankings, months, discovery ─────────────────────────────────────────────

function Ranking({ title, rows, circular = false, accent }: { title: string; rows: ReplayRow[]; circular?: boolean; accent: string }) {
  return (
    <Stage className="justify-center">
      <div className="w-full">
        <Big at={150} size={32} y={16}>
          {title}
        </Big>
        <div className="h-6" />
        {rows.map((row, index) => {
          const lead = index === 0;
          const art = lead ? 76 : 54;
          return (
            <Appear key={row.key} at={700 + index * 160} y={22} className="flex w-full items-center py-1.5 text-left">
              <span className="w-9 text-[20px] font-bold" style={{ color: lead ? accent : 'rgba(255,255,255,0.6)' }}>
                {row.rank}
              </span>
              <Cover url={row.artworkUrl} label={row.title} size={art} round={circular ? 'rounded-full' : 'rounded-[8px]'} />
              <div className="ml-3.5 min-w-0 flex-1">
                {/* The lead row is larger than its line: a taller line keeps the descenders inside the truncating box. */}
                <div className="truncate text-[18px] font-extrabold leading-[1.3]" style={{ color: lead ? accent : '#fff', fontSize: lead ? 22 : 18 }}>
                  {row.title}
                </div>
                {row.subtitle && <div className="truncate text-[14px] font-medium text-white/65">{row.subtitle}</div>}
              </div>
            </Appear>
          );
        })}
      </div>
    </Stage>
  );
}

/** The year's minutes by month, in the Replay's own order: twelve bars from the first month to the last. */
function monthlyMinutes(year: ReplayYear): { key: string; ms: number }[] {
  const { start } = replayYearRange(year.year);
  const first = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1;
  const totals = new Map<string, number>();
  for (const [day, ms] of Object.entries(year.data.dayMs)) {
    const key = day.slice(0, 7);
    totals.set(key, (totals.get(key) ?? 0) + ms);
  }
  return Array.from({ length: 12 }, (_, i) => {
    const y = Math.floor((first + i) / 12);
    const m = ((first + i) % 12) + 1;
    const key = `${y}-${String(m).padStart(2, '0')}`;
    return { key, ms: totals.get(key) ?? 0 };
  });
}

function Months({ ctx, reveal }: { ctx: CardCtx; reveal: number }) {
  const series = monthlyMinutes(ctx.year);
  const max = Math.max(1, ...series.map((m) => m.ms));
  const peakIndex = series.reduce((best, m, i) => (m.ms > (series[best]?.ms ?? -1) ? i : best), 0);
  const peak = series[peakIndex];
  const peakTop = ctx.year.data.monthTops.find((top) => top.month === peak?.key);
  return (
    <Stage>
      <Big at={150} size={32} y={16}>
        {tr('months')}
      </Big>
      <div className="h-7" />
      <div className="flex h-[210px] w-full items-end gap-[6px]">
        {series.map((m, i) => {
          const share = m.ms / max;
          const month = new Date(Date.UTC(Number(m.key.slice(0, 4)), Number(m.key.slice(5, 7)) - 1, 1)).toLocaleDateString(locale, { month: 'short', timeZone: 'UTC' });
          return (
            <div key={m.key} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
              <div
                className="ry-bar w-full rounded-t-md"
                style={{
                  height: `${Math.max(3, Math.round(share * 100))}%`,
                  background: i === peakIndex ? ctx.accent : 'rgba(255,255,255,0.4)',
                  '--ry-at': `${reveal + i * 60}ms`,
                  '--ry-dur': '700ms',
                } as CSSProperties}
              />
              <span className="text-[11px] font-bold uppercase text-white/70">{month.slice(0, 3)}</span>
            </div>
          );
        })}
      </div>
      <div className="h-6" />
      {peakTop && (
        <Detail at={reveal + 900}>
          <span style={{ color: ctx.accent }}>{peakTop.song.song.title}</span>
        </Detail>
      )}
    </Stage>
  );
}

function Discovery({ ctx, reveal }: { ctx: CardCtx; reveal: number }) {
  const summary = ctx.year.data.summary;
  const stats: [number, string][] = [
    [summary.distinctSongs, 'songs_word'],
    [summary.distinctArtists, 'artists_word'],
    [summary.distinctAlbums, 'albums_word'],
  ];
  return (
    <Stage>
      <Kicker at={150}>{tr('discovery_start')}</Kicker>
      <div className="h-[22px]" />
      {stats
        .filter(([count]) => count > 0)
        .map(([count, word], index) => {
          const start = reveal + index * 650;
          return (
            <div key={word} className="flex flex-col items-center">
              <CountUp target={count} start={start} duration={1_300} format={grouped} className={`${DISPLAY_CLASS} block`} style={{ fontSize: 66, color: index === 0 ? ctx.accent : '#fff' }} />
              <Appear at={start + 150} className={`${DISPLAY_CLASS} text-[24px] text-white/85`}>
                {translateUi(`replay_year.${word}`, { count })}
              </Appear>
              {index < stats.length - 1 && <div className="h-5" />}
            </div>
          );
        })}
    </Stage>
  );
}

