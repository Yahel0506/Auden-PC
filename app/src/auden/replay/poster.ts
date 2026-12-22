// The Replay as one picture (ReplayPoster.kt of the phone): minutes, five songs and artists, three albums and the genres,
// over the lead cover's colours, 1080x1920. The plan (every word already in the listener's language) is separate from the drawing.
import { t as translateUi, locale as appLocale } from '@/auden/backup/ui/i18n';
import { albumRows, artistRows, formatListening, formatMinutes, genreRows, songRows, type ReplayRow } from './rows';
import type { ReplaySummary } from './summary';
import { labelText, listeningText, playsText } from './ui/text';

export const POSTER_W = 1080;
export const POSTER_H = 1920;
const MARGIN = 72;
const COLUMN_GAP = 36;
const ROW_HEIGHT = 116;
const ART = 84;
const ACCENT = '#FA2D48';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const POSTER_ROWS = 5;
export const POSTER_ALBUMS = 3;
export const POSTER_GENRES = 4;

export interface PosterRow {
  rank: number;
  title: string;
  detail: string;
  artworkUrl: string | null;
}

export interface PosterPlan {
  title: string;
  minutes: string;
  minutesLabel: string;
  counts: string;
  songs: PosterRow[];
  artists: PosterRow[];
  albums: PosterRow[];
  genres: string[];
  headings: { songs: string; artists: string; albums: string };
  footer: string;
  /** The cover whose colours light the poster. */
  lead: string | null;
}

const rowOf = (row: ReplayRow, withSubtitle: boolean): PosterRow => ({
  rank: row.rank,
  title: row.title,
  detail: [withSubtitle ? row.subtitle : null, listeningText(formatListening(row.ms))].filter(Boolean).join(' · '),
  artworkUrl: row.artworkUrl,
});

/** What the poster says, from a summary. Pure: no canvas, so it can be tested. */
export function posterPlan(summary: ReplaySummary, l = appLocale): PosterPlan {
  const label = labelText(summary, l);
  const songs = songRows(summary, POSTER_ROWS);
  return {
    title: /^\d{4}$/.test(label) ? `Replay ${label.slice(2)}` : `Replay · ${label}`,
    minutes: formatMinutes(summary.totalMs, l),
    minutesLabel: translateUi('replay.minutes_listened'),
    counts: [
      playsText(summary.totalPlays),
      translateUi('replay.share_song_count', { count: summary.distinctSongs }),
      translateUi('replay.share_artist_count', { count: summary.distinctArtists }),
    ].join(' · '),
    songs: songs.map((r) => rowOf(r, true)),
    artists: artistRows(summary, POSTER_ROWS).map((r) => rowOf(r, false)),
    albums: albumRows(summary, POSTER_ALBUMS).map((r) => rowOf(r, true)),
    genres: genreRows(summary, POSTER_GENRES).map((r) => r.title),
    headings: {
      songs: translateUi('replay.share_top_songs'),
      artists: translateUi('replay.share_top_artists'),
      albums: translateUi('replay.share_top_albums'),
    },
    footer: translateUi('replay.share_footer'),
    lead: songs[0]?.artworkUrl ?? null,
  };
}

/** Every cover the plan draws, once. */
export const posterCovers = (plan: PosterPlan): string[] => [
  ...new Set([...plan.songs, ...plan.artists, ...plan.albums].map((r) => r.artworkUrl).filter((u): u is string => !!u)),
];

type Cover = ImageBitmap | null | undefined;
const FALLBACK = ['#3A1C71', '#D76D77', '#2B5876', '#FFAF7B'];

function hsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, lum = (max + min) / 2;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * lum - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, sat, lum];
}

/** The four colours of a cover, most common first, as the phone's Palette: saturated up, lightness held mid. */
export function paletteOf(pixels: Uint8ClampedArray | null): string[] {
  if (!pixels) return FALLBACK;
  const buckets = new Map<number, number>();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3]! < 128) continue;
    const key = ((pixels[i]! >> 5) << 6) | ((pixels[i + 1]! >> 5) << 3) | (pixels[i + 2]! >> 5);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  const swatches = [...buckets.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => `rgb(${((k >> 6) << 5) + 16}, ${(((k >> 3) & 7) << 5) + 16}, ${((k & 7) << 5) + 16})`);
  const out: [number, number, number][] = [];
  for (const s of swatches) {
    const [r, g, b] = s.match(/\d+/g)!.map(Number) as [number, number, number];
    const [h, sat, lum] = hsl(`#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`);
    if (out.every(([oh]) => Math.min(Math.abs(oh - h), 360 - Math.abs(oh - h)) > 24)) out.push([h, Math.min(sat * 1.35, 1), Math.min(Math.max(lum, 0.28), 0.58)]);
    if (out.length === 4) break;
  }
  const filled = out.map(([h, s, l]) => `hsl(${h} ${s * 100}% ${l * 100}%)`);
  return [...filled, ...FALLBACK].slice(0, 4);
}

function lead(cover: Cover): Uint8ClampedArray | null {
  if (!cover) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return null;
  x.drawImage(cover, 0, 0, 32, 32);
  return x.getImageData(0, 0, 32, 32).data;
}

function backdrop(c: CanvasRenderingContext2D, cover: Cover) {
  const colors = paletteOf(lead(cover));
  c.fillStyle = 'hsl(0 0% 6%)';
  c.fillRect(0, 0, POSTER_W, POSTER_H);
  const anchors: [number, number][] = [[0.2, 0.16], [0.84, 0.22], [0.76, 0.66], [0.18, 0.78]];
  colors.forEach((color, i) => {
    const [fx, fy] = anchors[i]!;
    const cx = POSTER_W * fx, cy = POSTER_H * fy, r = POSTER_W * 0.95;
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalAlpha = 0.82;
    c.fillStyle = g;
    c.fillRect(0, 0, POSTER_W, POSTER_H);
  });
  c.globalAlpha = 1;
  const v = c.createLinearGradient(0, 0, 0, POSTER_H);
  v.addColorStop(0, 'rgba(0,0,0,0.55)');
  v.addColorStop(0.42, 'rgba(0,0,0,0.35)');
  v.addColorStop(1, 'rgba(0,0,0,0.8)');
  c.fillStyle = v;
  c.fillRect(0, 0, POSTER_W, POSTER_H);
}

function ellipsised(c: CanvasRenderingContext2D, text: string, width: number): string {
  if (c.measureText(text).width <= width) return text;
  let end = text.length;
  while (end > 1 && c.measureText(`${text.slice(0, end)}…`).width > width) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/** A cover cropped square into a rounded (or round) frame; with none, the waveform placeholder, never a letter. */
export function drawArtwork(c: CanvasRenderingContext2D, cover: Cover, x: number, y: number, size: number, circular: boolean) {
  const radius = circular ? size / 2 : size * 0.1;
  c.save();
  c.beginPath();
  c.roundRect(x, y, size, size, radius);
  c.clip();
  if (cover) {
    const s = Math.min(cover.width, cover.height);
    c.drawImage(cover, (cover.width - s) / 2, (cover.height - s) / 2, s, s, x, y, size, size);
  } else {
    const g = c.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0.08)');
    c.fillStyle = 'hsl(0 0% 14%)';
    c.fillRect(x, y, size, size);
    c.fillStyle = g;
    c.fillRect(x, y, size, size);
    // The AudioLines glyph: six bars of different heights, centred.
    const heights = [0.26, 0.5, 0.78, 0.5, 0.34, 0.14];
    const glyph = size * 0.36, bar = glyph / 11;
    c.fillStyle = 'rgba(255,255,255,0.5)';
    heights.forEach((h, i) => {
      const bh = glyph * h;
      c.beginPath();
      c.roundRect(x + size / 2 - glyph / 2 + i * bar * 2, y + size / 2 - bh / 2, bar, bh, bar / 2);
      c.fill();
    });
  }
  c.restore();
}

function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, tracking: number) {
  c.font = `600 ${size}px ${FONT}`;
  c.fillStyle = color;
  c.letterSpacing = `${size * tracking}px`;
  c.fillText(text.toLocaleUpperCase(appLocale), x, y);
  c.letterSpacing = '0px';
}

function row(c: CanvasRenderingContext2D, r: PosterRow, covers: Map<string, Cover>, x: number, y: number, width: number, circular: boolean) {
  c.font = `800 34px ${FONT}`;
  c.fillStyle = r.rank === 1 ? ACCENT : 'rgba(255,255,255,0.45)';
  c.fillText(String(r.rank), x, y + ART * 0.68);
  const artX = x + 44;
  drawArtwork(c, r.artworkUrl ? covers.get(r.artworkUrl) : null, artX, y, ART, circular);
  const textX = artX + ART + 20;
  const room = width - (textX - x);
  c.font = `600 30px ${FONT}`;
  c.fillStyle = '#fff';
  c.fillText(ellipsised(c, r.title, room), textX, y + 36);
  c.font = `400 25px ${FONT}`;
  c.fillStyle = 'rgba(255,255,255,0.6)';
  c.fillText(ellipsised(c, r.detail, room), textX, y + 72);
}

/** Draws the poster at 1080x1920. [covers] maps a cover's URL to its decoded image (absent or null: the placeholder). */
export function drawPoster(canvas: HTMLCanvasElement, plan: PosterPlan, covers: Map<string, Cover>): void {
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  const c = canvas.getContext('2d');
  if (!c) return;
  c.textBaseline = 'alphabetic';
  backdrop(c, plan.lead ? covers.get(plan.lead) : null);

  // Header: the title left, the brand right.
  c.font = `800 46px ${FONT}`;
  c.fillStyle = '#fff';
  c.fillText(plan.title, MARGIN, 132);
  c.textAlign = 'right';
  c.fillStyle = 'rgba(255,255,255,0.9)';
  c.fillText('Auden', POSTER_W - MARGIN, 132);
  c.textAlign = 'left';

  // Totals.
  let y = 300;
  c.font = `800 148px ${FONT}`;
  c.fillStyle = '#fff';
  c.fillText(plan.minutes, MARGIN, y + 120);
  label(c, plan.minutesLabel, MARGIN, y + 176, 30, 'rgba(255,255,255,0.7)', 0.14);
  c.font = `400 30px ${FONT}`;
  c.fillStyle = 'rgba(255,255,255,0.6)';
  c.fillText(ellipsised(c, plan.counts, POSTER_W - MARGIN * 2), MARGIN, y + 232);
  y += 320;

  // Songs and artists, side by side.
  const colW = (POSTER_W - MARGIN * 2 - COLUMN_GAP) / 2;
  const right = MARGIN + colW + COLUMN_GAP;
  label(c, plan.headings.songs, MARGIN, y, 28, 'rgba(255,255,255,0.7)', 0.16);
  label(c, plan.headings.artists, right, y, 28, 'rgba(255,255,255,0.7)', 0.16);
  y += 54;
  const rows = Math.max(plan.songs.length, plan.artists.length);
  for (let i = 0; i < rows; i++) {
    if (plan.songs[i]) row(c, plan.songs[i]!, covers, MARGIN, y, colW, false);
    if (plan.artists[i]) row(c, plan.artists[i]!, covers, right, y, colW, true);
    y += ROW_HEIGHT;
  }
  y += 40;

  // Albums.
  if (plan.albums.length) {
    label(c, plan.headings.albums, MARGIN, y, 28, 'rgba(255,255,255,0.7)', 0.16);
    const size = 200;
    const gap = (POSTER_W - MARGIN * 2 - size * POSTER_ALBUMS) / (POSTER_ALBUMS - 1);
    const top = y + 40;
    plan.albums.forEach((a, i) => {
      const x = MARGIN + i * (size + gap);
      drawArtwork(c, a.artworkUrl ? covers.get(a.artworkUrl) : null, x, top, size, false);
      c.font = `600 25px ${FONT}`;
      c.fillStyle = '#fff';
      c.fillText(ellipsised(c, a.title, size), x, top + size + 38);
      c.font = `400 22px ${FONT}`;
      c.fillStyle = 'rgba(255,255,255,0.55)';
      c.fillText(ellipsised(c, a.detail, size), x, top + size + 70);
    });
    y = top + size + 130;
  }

  // Genres as chips, while they fit.
  if (plan.genres.length) {
    c.font = `600 32px ${FONT}`;
    let x = MARGIN;
    for (const g of plan.genres) {
      const w = c.measureText(g).width + 44;
      if (x + w > POSTER_W - MARGIN) break;
      c.fillStyle = 'rgba(255,255,255,0.15)';
      c.beginPath();
      c.roundRect(x, y + 44, w, 62, 31);
      c.fill();
      c.fillStyle = '#fff';
      c.fillText(g, x + 22, y + 44 + 42);
      x += w + 14;
    }
  }

  label(c, plan.footer, MARGIN, POSTER_H - 64, 24, 'rgba(255,255,255,0.45)', 0.08);
}
