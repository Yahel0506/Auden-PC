import { useState } from 'react';
import { albumRows, artistRows, grouped, songRows, type ReplayRow } from '../../rows';
import type { ReplayYear } from '../../year';
import { Appear, Cover, DISPLAY_CLASS, Stage, tr } from './ReplayYearParts';
import type { Rgb } from '@/lib/meshPalette';

/** The picture's size: a 9:16 story, drawn once on demand. */
const PIC_W = 900;
const PIC_H = 1600;
const PIC_FONT = '"BitChord_SF_Pro_Display", system-ui, sans-serif';

/** The rows the summary shows, and how many of each. */
const SHOWN = 3;

/** The card's words and figures, as data: what the picture and the card both draw. */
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

/** The SUMMARY card: the year's figures on one picture, with a button that saves it as a PNG. */
export function SummaryCard({ year, glows, accent }: { year: ReplayYear; glows: readonly [Rgb, Rgb]; accent: string }) {
  const model = summaryModelOf(year);
  const [busy, setBusy] = useState(false);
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
      <SummaryList title={tr('summary_songs')} rows={model.songs} round="squircle-[6px]" at={1200} accent={accent} />
      <div className="h-6" />
      <Appear at={1500}>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void saveSummaryPng(model, glows).finally(() => setBusy(false));
          }}
          className="rounded-pill bg-white px-6 py-2.5 text-[15px] font-bold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {tr('save')}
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

// ── The picture ─────────────────────────────────────────────────────────────

function css(c: Rgb, alpha = 1): string {
  return `rgba(${c.join(',')},${alpha})`;
}

/** An image for the picture, with CORS so the canvas is not tainted; null when it will not load. */
function loadArt(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Draws the summary as a 9:16 PNG on a canvas, in the card's two colours. Null where a canvas cannot be had. */
export async function drawSummaryPng(model: SummaryModel, glows: readonly [Rgb, Rgb], labels: { title: string; minutes: string; artists: string; songs: string; albums: string; genre: string }): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = PIC_W;
  canvas.height = PIC_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const [a, b] = glows;
  const sky = ctx.createLinearGradient(0, 0, 0, PIC_H);
  sky.addColorStop(0, css(a, 0.6));
  sky.addColorStop(0.5, '#0a0a0d');
  sky.addColorStop(1, css(b, 0.55));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, PIC_W, PIC_H);

  const images = new Map<string, HTMLImageElement | null>();
  const rows = [...model.artists, ...model.songs, ...model.albums];
  const loaded = await Promise.all(rows.map((row) => loadArt(row.artworkUrl)));
  rows.forEach((row, i) => images.set(row.key, loaded[i] ?? null));

  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.font = `700 96px ${PIC_FONT}`;
  ctx.fillText(labels.title, PIC_W / 2, 170);
  ctx.font = `700 150px ${PIC_FONT}`;
  ctx.fillText(model.minutes, PIC_W / 2, 400);
  ctx.font = `600 34px ${PIC_FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(labels.minutes, PIC_W / 2, 455);
  if (model.genre) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`${labels.genre}: ${model.genre}`, PIC_W / 2, 520);
  }

  let y = 610;
  const section = (title: string, list: ReplayRow[]) => {
    if (list.length === 0) return;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = `700 28px ${PIC_FONT}`;
    ctx.fillText(title.toUpperCase(), 90, y);
    y += 30;
    for (const row of list) {
      const art = images.get(row.key);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(90, y, 96, 96);
      if (art) ctx.drawImage(art, 90, y, 96, 96);
      ctx.fillStyle = '#fff';
      ctx.font = `600 36px ${PIC_FONT}`;
      ctx.fillText(row.title.slice(0, 40), 215, y + 42);
      if (row.subtitle) {
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.font = `500 26px ${PIC_FONT}`;
        ctx.fillText(row.subtitle.slice(0, 48), 215, y + 78);
      }
      y += 120;
    }
    y += 40;
  };
  section(labels.artists, model.artists);
  section(labels.songs, model.songs);
  section(labels.albums, model.albums);

  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/** Draws the picture and downloads it: a user's own click on Save. */
export async function saveSummaryPng(model: SummaryModel, glows: readonly [Rgb, Rgb]): Promise<void> {
  const blob = await drawSummaryPng(model, glows, {
    title: tr('summary_title', { v1: model.year }),
    minutes: tr('summary_minutes'),
    artists: tr('summary_artists'),
    songs: tr('summary_songs'),
    albums: tr('top_albums'),
    genre: tr('top_genre'),
  });
  if (!blob || typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `auden-replay-${model.year}.png`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
