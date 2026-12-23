import type { CSSProperties, ReactNode } from 'react';
import { MdIosShare } from '@/components/icons/mobile';
import { locale as appLocale, t as translateUi } from '@/auden/backup/ui/i18n';
import { Artwork } from '@/components/music/Artwork';
import { albumRows, artistRows, formatDay, formatListening, formatMinutes, genreRows, grouped, songRows, storyHeadline, type ReplayRow, type ReplayStoryPage } from '../../rows';
import type { ReplaySummary } from '../../summary';
import { Appear } from '../year/ReplayYearParts';
import { hourText, listeningText } from '../text';
import { headlineRuns, leadStats, minutesLine, sr, type StoryRun } from './storyText';

/**
 * A card is a fixed 360 x 640 dp canvas on the phone. Here it is as wide as its frame, so every size is the phone's dp
 * as a share of the frame's width (`cqw`, the frame being the container): the card is the same at any window size.
 */
export const u = (dp: number): string => `${+(dp / 3.6).toFixed(3)}cqw`;

/** The rows a chart card shows: the lead and four more. */
const STORY_ROWS = 5;

const ACCENT_RED = '#FA2D48';

function Headline({ runs }: { runs: StoryRun[] }) {
  return (
    <Appear at={120} dur={800} y={18} className="w-full">
      <p className="m-0 font-display" style={{ fontSize: u(30), lineHeight: u(37), letterSpacing: '-0.01em' }}>
        {runs.map((run, i) => (
          <span key={i} style={{ fontWeight: run.bold ? 800 : 600, color: run.bold ? '#fff' : 'rgba(255,255,255,.62)' }}>{run.text}</span>
        ))}
      </p>
    </Appear>
  );
}

function Spacer() {
  return <div className="min-h-0 flex-1" />;
}

/** A cover or a face; a missing one is the waveform placeholder, never a letter. */
function Cover({ url, size, round, lift = false, width }: { url: string | null; size: number; round: boolean; lift?: boolean; width: number }) {
  return (
    <div className="flex-none" style={{ width: u(size), height: u(size), boxShadow: lift ? '0 8px 24px rgba(0,0,0,.45)' : undefined, borderRadius: round ? '50%' : u(10) }}>
      <Artwork src={url} displayWidth={width} radius={round ? '50%' : u(10)} />
    </div>
  );
}

function RankBadge({ rank }: { rank: number }) {
  return (
    <span className="mr-[3.3cqw] grid flex-none place-items-center rounded-full font-bold text-white" style={{ width: u(22), height: u(22), fontSize: u(12), background: ACCENT_RED }}>
      {rank}
    </span>
  );
}

/**
 * The scatter of covers and faces the opening cards are built around: hand-placed, overlapping and tilted so it
 * reads as a pile of records, with offsets as fractions of the box. Artists are circles and releases squares.
 */
function Collage({ summary }: { summary: ReplaySummary }) {
  const covers = [...new Set(summary.songs.map((s) => s.song.thumbnailUrl).filter((v): v is string => !!v))].slice(0, 3);
  const faces = [...new Set(summary.artists.map((a) => a.artworkUrl).filter((v): v is string => !!v))].filter((v) => !covers.includes(v)).slice(0, 3);
  // Nothing with art at all: three empty squares keep the pile, each the waveform placeholder.
  const squares: (string | null)[] = covers.length === 0 && faces.length === 0 ? [null, null, null] : covers;
  const SQUARES = [{ x: 0.26, y: 0.34, size: 168, angle: -3 }, { x: 0.05, y: 0.1, size: 88, angle: -9 }, { x: 0.62, y: 0.04, size: 72, angle: 7 }];
  const CIRCLES = [{ x: 0.02, y: 0.62, size: 62 }, { x: 0.7, y: 0.34, size: 76 }, { x: 0.44, y: 0.78, size: 66 }];
  return (
    <div className="relative w-full flex-none" style={{ height: u(300) }}>
      {squares.map((url, i) => {
        const at = SQUARES[i]!;
        return (
          <Appear key={`s${i}`} at={300 + i * 140} dur={850} y={22} scale={0.94} className="pointer-events-none absolute inset-0">
            <div className="absolute" style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, transform: `rotate(${at.angle}deg)` }}>
              <Cover url={url} size={at.size} round={false} lift width={200} />
            </div>
          </Appear>
        );
      })}
      {faces.map((url, i) => {
        const at = CIRCLES[i]!;
        return (
          <Appear key={`c${i}`} at={620 + i * 140} dur={850} y={22} scale={0.94} className="pointer-events-none absolute inset-0">
            <div className="absolute" style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}>
              <Cover url={url} size={at.size} round lift width={100} />
            </div>
          </Appear>
        );
      })}
    </div>
  );
}

function Small({ children, alpha, size = 14 }: { children: ReactNode; alpha: number; size?: number }) {
  return <p className="m-0" style={{ fontSize: u(size), lineHeight: 1.35, color: `rgba(255,255,255,${alpha})` }}>{children}</p>;
}

function Intro({ summary, runs }: { summary: ReplaySummary; runs: StoryRun[] }) {
  return (
    <>
      <Headline runs={runs} />
      <Spacer />
      <Collage summary={summary} />
      <Spacer />
      <Appear at={900} dur={700} y={10}><Small alpha={0.5}>{sr('private_counting')}</Small></Appear>
    </>
  );
}

function Minutes({ summary, runs }: { summary: ReplaySummary; runs: StoryRun[] }) {
  return (
    <>
      <Headline runs={runs} />
      <Spacer />
      <Collage summary={summary} />
      <Spacer />
      <Appear at={900} dur={700} y={10}><Small alpha={0.62} size={16}>{minutesLine(summary)}</Small></Appear>
    </>
  );
}

/** A number one with its runners-up: the hero is the answer, the list the evidence. */
function Leaderboard({ runs, rows, round }: { runs: StoryRun[]; rows: ReplayRow[]; round: boolean }) {
  const lead = rows[0];
  if (!lead) return null;
  return (
    <>
      <Headline runs={runs} />
      <div style={{ height: u(18) }} />
      <Appear at={420} dur={800} y={16} className="flex items-center" >
        <Cover url={lead.artworkUrl} size={116} round={round} lift width={160} />
        <div className="min-w-0 flex-1" style={{ marginLeft: u(16) }}>
          <p className="m-0 line-clamp-3 break-words font-display text-white" style={{ fontSize: u(26), lineHeight: u(30), fontWeight: 800 }}>{lead.title}</p>
          {lead.subtitle && <p className="m-0 truncate" style={{ fontSize: u(16), color: 'rgba(255,255,255,.7)', lineHeight: 1.4 }}>{lead.subtitle}</p>}
          <p className="m-0" style={{ marginTop: u(4), fontSize: u(14), lineHeight: 1.35, color: 'rgba(255,255,255,.55)' }}>{leadStats(lead.ms, lead.plays)}</p>
        </div>
      </Appear>
      <Spacer />
      {rows.slice(1).map((row, i) => (
        <Appear key={row.key} at={700 + i * 110} dur={650} y={12} className="flex items-center" >
          <div className="flex w-full items-center" style={{ paddingBlock: u(6) }}>
            <RankBadge rank={row.rank} />
            <Cover url={row.artworkUrl} size={36} round={round} width={72} />
            <p className="m-0 min-w-0 flex-1 truncate font-semibold" style={{ marginLeft: u(12), fontSize: u(16), color: 'rgba(255,255,255,.92)', lineHeight: 1.4 }}>{row.title}</p>
            <span className="flex-none tabular-nums" style={{ marginLeft: u(8), fontSize: u(12), color: 'rgba(255,255,255,.5)' }}>{listeningText(formatListening(row.ms))}</span>
          </div>
        </Appear>
      ))}
    </>
  );
}

function Genres({ summary, runs }: { summary: ReplaySummary; runs: StoryRun[] }) {
  const rows = genreRows(summary, STORY_ROWS);
  const lead = rows[0];
  if (!lead) return null;
  // 60 dp as the phone sets it, smaller when one word would not fit the 320 dp line and break mid-word.
  const longest = Math.max(...lead.title.split(/\s+/).map((w) => w.length));
  const size = Math.max(32, Math.min(60, Math.floor(318 / (longest * 0.62))));
  return (
    <>
      <Headline runs={runs} />
      <Spacer />
      <Appear at={420} dur={800} y={16}>
        <p className="m-0 line-clamp-2 font-display text-white" style={{ fontSize: u(size), lineHeight: u(size + 2), fontWeight: 800, letterSpacing: '-0.02em' }}>{lead.title}</p>
        <p className="m-0" style={{ fontSize: u(16), lineHeight: 1.35, fontWeight: 600, color: 'rgba(255,255,255,.6)' }}>{listeningText(formatListening(lead.ms))}</p>
      </Appear>
      <div style={{ height: u(22) }} />
      {rows.slice(1).map((row, i) => (
        <Appear key={row.key} at={700 + i * 110} dur={650} y={12}>
          <div className="flex w-full items-center" style={{ paddingBlock: u(5) }}>
            <RankBadge rank={row.rank} />
            <p className="m-0 min-w-0 flex-1 truncate font-semibold" style={{ fontSize: u(16), color: 'rgba(255,255,255,.85)', lineHeight: 1.4 }}>{row.title}</p>
            <span className="flex-none tabular-nums" style={{ marginLeft: u(8), fontSize: u(12), color: 'rgba(255,255,255,.45)' }}>{listeningText(formatListening(row.ms))}</span>
          </div>
        </Appear>
      ))}
      <div style={{ height: u(8) }} />
    </>
  );
}

function BigStat({ value, label, at }: { value: string; label: string; at: number }) {
  return (
    <Appear at={at} dur={700} y={14}>
      <div style={{ paddingBottom: u(22) }}>
        <p className="m-0 font-display text-white" style={{ fontSize: u(32), lineHeight: 1.15, fontWeight: 800 }}>{value}</p>
        <p className="m-0" style={{ fontSize: u(14), lineHeight: 1.35, color: 'rgba(255,255,255,.58)' }}>{label}</p>
      </div>
    </Appear>
  );
}

function Habits({ summary, runs }: { summary: ReplaySummary; runs: StoryRun[] }) {
  return (
    <>
      <Headline runs={runs} />
      <Spacer />
      {summary.distinctAlbums > 0 && <BigStat at={420} value={grouped(summary.distinctAlbums)} label={sr('different_albums')} />}
      {summary.busiestDay && (
        <BigStat at={600} value={formatDay(summary.busiestDay, appLocale)} label={tr('replay.your_biggest_day', { value: listeningText(formatListening(summary.busiestDayMs)) })} />
      )}
      {summary.peakHour !== null && <BigStat at={780} value={hourText(summary.peakHour)} label={tr('replay.when_you_listen_the_most')} />}
      <div style={{ height: u(8) }} />
    </>
  );
}

function RecapLine({ label, value, at }: { label: string; value: string; at: number }) {
  return (
    <Appear at={at} dur={650} y={12}>
      <div className="flex w-full items-center" style={{ paddingBlock: u(9) }}>
        <p className="m-0 flex-none" style={{ width: u(120), fontSize: u(14), lineHeight: 1.35, color: 'rgba(255,255,255,.5)' }}>{label}</p>
        <p className="m-0 min-w-0 flex-1 truncate font-bold text-white" style={{ fontSize: u(16), lineHeight: 1.4 }}>{value}</p>
      </div>
    </Appear>
  );
}

function Recap({ summary, runs, canShare }: { summary: ReplaySummary; runs: StoryRun[]; canShare: boolean }) {
  const lines: [string, string][] = [[sr('minutes'), formatMinutes(summary.totalMs)]];
  if (summary.songs[0]) lines.push([tr('replay.top_song'), summary.songs[0].song.title]);
  if (summary.artists[0]) lines.push([tr('replay.top_artist'), summary.artists[0].title]);
  if (summary.albums[0]) lines.push([tr('replay.top_album'), summary.albums[0].title]);
  if (summary.genres[0]) lines.push([sr('top_genre'), summary.genres[0].title]);
  return (
    <>
      <Headline runs={runs} />
      <div style={{ height: u(20) }} />
      {lines.map(([label, value], i) => <RecapLine key={label} label={label} value={value} at={420 + i * 110} />)}
      <Spacer />
      {canShare && <Appear at={1000} dur={700} y={10}><Small alpha={0.55} size={16}>{sr('tap_share')}</Small></Appear>}
    </>
  );
}

/** The share button, on every card when the story is given a way to share. */
export function ShareButton({ onClick }: { onClick: () => void }) {
  const style: CSSProperties = { width: u(44), height: u(44), background: 'rgba(255,255,255,.18)' };
  return (
    <button type="button" aria-label={sr('share')} onClick={onClick} className="grid place-items-center rounded-full text-white hover:bg-white/25" style={style}>
      <MdIosShare size={20} aria-hidden="true" />
    </button>
  );
}

function tr(key: string, values?: Record<string, string | number>): string {
  return translateUi(key, values);
}

/** The body of one card: the same three bands on every page, the sentence on top and what it is about under it. */
export function StoryCard({ page, summary, canShare }: { page: ReplayStoryPage; summary: ReplaySummary; canShare: boolean }) {
  const runs = headlineRuns(summary, storyHeadline(summary, page));
  switch (page) {
    case 'INTRO': return <Intro summary={summary} runs={runs} />;
    case 'MINUTES': return <Minutes summary={summary} runs={runs} />;
    case 'SONGS': return <Leaderboard runs={runs} rows={songRows(summary, STORY_ROWS)} round={false} />;
    case 'ARTISTS': return <Leaderboard runs={runs} rows={artistRows(summary, STORY_ROWS)} round />;
    case 'ALBUMS': return <Leaderboard runs={runs} rows={albumRows(summary, STORY_ROWS)} round={false} />;
    case 'GENRES': return <Genres summary={summary} runs={runs} />;
    case 'HABITS': return <Habits summary={summary} runs={runs} />;
    case 'SUMMARY': return <Recap summary={summary} runs={runs} canShare={canShare} />;
  }
}
