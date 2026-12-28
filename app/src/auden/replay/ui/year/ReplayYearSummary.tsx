import { albumRows, artistRows, grouped, songRows, type ReplayRow } from '../../rows';
import type { ReplayYear } from '../../year';
import { Appear, Cover, DISPLAY_CLASS, Stage, tr } from './ReplayYearParts';

/** The rows the summary shows, and how many of each. */
const SHOWN = 3;

/** The card's words and figures, as data: what the card draws. */
export interface SummaryModel {
  year: number;
  minutes: string;
  genre: string | null;
  artists: ReplayRow[];
  songs: ReplayRow[];
  albums: ReplayRow[];
}

export function summaryModelOf(year: ReplayYear): SummaryModel {
  const summary = year.data.summary;
  return {
    year: year.year,
    minutes: grouped(summary.minutes),
    genre: summary.genres[0]?.title.replace(/^./, (c) => c.toUpperCase()) ?? null,
    artists: artistRows(summary, SHOWN),
    songs: songRows(summary, SHOWN),
    albums: albumRows(summary, SHOWN),
  };
}

/** The SUMMARY card: the year's figures, with a button that makes a picture of them. */
export function SummaryCard({ year, accent, onShare }: { year: ReplayYear; accent: string; onShare: () => void }) {
  const model = summaryModelOf(year);
  return (
    <Stage>
      <Appear at={150} className={`${DISPLAY_CLASS} text-[34px]`}>
        {tr('summary_title', { v1: model.year })}
      </Appear>
      <div className="h-6" />
      <Appear at={450} className="flex w-full flex-col items-center">
        <span className={`${DISPLAY_CLASS} text-[64px] leading-none tabular-nums`} style={{ color: accent }}>
          {model.minutes}
        </span>
        <span className="mt-1 text-[16px] font-semibold text-white/75">{tr('summary_minutes')}</span>
      </Appear>
      {model.genre && (
        <Appear at={700} className="mt-3 text-[17px] font-semibold text-white/85">
          {tr('top_genre')}: {model.genre}
        </Appear>
      )}
      <div className="h-6" />
      <SummaryList title={tr('summary_artists')} rows={model.artists} round="rounded-full" at={950} accent={accent} />
      <div className="h-4" />
      <SummaryList title={tr('summary_songs')} rows={model.songs} round="rounded-[6px]" at={1200} accent={accent} />
      <div className="h-6" />
      <Appear at={1500}>
        <button type="button" onClick={onShare} className="rounded-pill bg-white px-6 py-2.5 text-[15px] font-bold text-black transition-opacity hover:opacity-90">
          {tr('share')}
        </button>
      </Appear>
    </Stage>
  );
}

function SummaryList({ title, rows, round, at, accent }: { title: string; rows: ReplayRow[]; round: string; at: number; accent: string }) {
  if (rows.length === 0) return null;
  return (
    <Appear at={at} className="w-full">
      <div className="mb-1.5 text-left text-[13px] font-bold uppercase tracking-wide text-white/60">{title}</div>
      {rows.map((row) => (
        <div key={row.key} className="flex w-full items-center gap-3 py-1">
          <span className="w-6 text-left text-[15px] font-bold" style={{ color: row.rank === 1 ? accent : 'rgba(255,255,255,0.6)' }}>
            {row.rank}
          </span>
          <Cover url={row.artworkUrl} label={row.title} size={40} round={round} />
          <span className="min-w-0 flex-1 truncate text-left text-[16px] font-semibold text-white">{row.title}</span>
        </div>
      ))}
    </Appear>
  );
}
