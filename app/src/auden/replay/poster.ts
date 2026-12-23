// The Replay as one picture (ReplayPoster.kt of the phone): minutes, five songs and artists, three albums and the genres,
// over the lead cover's colours, 1080x1920. The plan (every word already in the listener's language) is separate from the drawing.
import { t as translateUi, locale as appLocale } from '@/auden/backup/ui/i18n';
import { albumRows, artistRows, formatDay, formatHour, formatListening, formatMinutes, genreRows, grouped, songRows, storyArtwork, storyHeadline, type ReplayRow, type ReplayStoryPage } from './rows';
import type { ReplaySummary } from './summary';
import { headlineRuns, type StoryRun } from './ui/stories/storyText';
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
  /** The line under the title (an artist), cut first when the room is short; the minutes after it never are. */
  sub: string | null;
  /** The listening time, always shown whole. */
  stat: string;
  artworkUrl: string | null;
}

export interface PosterPlan {
  /** The story card this poster is of; absent for the summary. */
  page?: ReplayStoryPage;
  headline: StoryRun[];
  /** The card's own content (a chart, or label/value pairs), for a card poster. */
  chart: PosterRow[];
  facts: [string, string][];
  collage: { squares: string[]; faces: string[] };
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
  sub: withSubtitle ? row.subtitle : null,
  stat: listeningText(formatListening(row.ms)),
  artworkUrl: row.artworkUrl,
});

/** A card's content, as the phone's drawCard: a chart, or label/value pairs, or the collage of covers. */
function cardOf(summary: ReplaySummary, page: ReplayStoryPage, l: string): Pick<PosterPlan, 'chart' | 'facts' | 'collage'> {
  const none = { chart: [], facts: [], collage: { squares: [], faces: [] } } satisfies Pick<PosterPlan, 'chart' | 'facts' | 'collage'>;
  switch (page) {
    case 'INTRO':
    case 'MINUTES': {
      const squares = [...new Set(summary.songs.map((s) => s.song.thumbnailUrl).filter((u): u is string => !!u))].slice(0, 3);
      const faces = [...new Set(summary.artists.map((a) => a.artworkUrl).filter((u): u is string => !!u))].filter((u) => !squares.includes(u)).slice(0, 3);
      return { ...none, collage: { squares, faces } };
    }
    case 'SONGS': return { ...none, chart: songRows(summary, 5).map((r) => rowOf(r, true)) };
    case 'ARTISTS': return { ...none, chart: artistRows(summary, 5).map((r) => rowOf(r, false)) };
    case 'ALBUMS': return { ...none, chart: albumRows(summary, 5).map((r) => rowOf(r, true)) };
    case 'GENRES': return { ...none, chart: genreRows(summary, 5).map((r) => rowOf(r, false)) };
    case 'HABITS': {
      const facts: [string, string][] = [];
      if (summary.distinctAlbums > 0) facts.push([grouped(summary.distinctAlbums, l), translateUi('replay.share_different_albums')]);
      if (summary.busiestDay) facts.push([formatDay(summary.busiestDay, l), translateUi('replay.your_biggest_day', { value: listeningText(formatListening(summary.busiestDayMs)) })]);
      if (summary.peakHour !== null) facts.push([formatHour(summary.peakHour, l), translateUi('replay.when_you_listen_the_most')]);
      return { ...none, facts };
    }
    case 'SUMMARY': {
      const facts: [string, string][] = [[translateUi('replay.share_minutes'), formatMinutes(summary.totalMs, l)]];
      if (summary.songs[0]) facts.push([translateUi('replay.top_song'), summary.songs[0].song.title]);
      if (summary.artists[0]) facts.push([translateUi('replay.top_artist'), summary.artists[0].title]);
      if (summary.albums[0]) facts.push([translateUi('replay.top_album'), summary.albums[0].title]);
      if (summary.genres[0]) facts.push([translateUi('replay.share_top_genre'), summary.genres[0].title]);
      return { ...none, facts };
    }
  }
}

/** What the poster says, from a summary. Pure: no canvas, so it can be tested. */
export function posterPlan(summary: ReplaySummary, l = appLocale, page?: ReplayStoryPage): PosterPlan {
  const label = labelText(summary, l);
  const songs = songRows(summary, POSTER_ROWS);
  return {
    page,
    headline: page ? headlineRuns(summary, storyHeadline(summary, page, l)) : [],
    ...(page ? cardOf(summary, page, l) : { chart: [], facts: [], collage: { squares: [], faces: [] } }),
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
    lead: (page ? storyArtwork(summary, page) : null) ?? songs[0]?.artworkUrl ?? null,
  };
}

/** Every cover the plan draws, once. */
export const posterCovers = (plan: PosterPlan): string[] => [
  ...new Set(
    [...(plan.page ? plan.chart : [...plan.songs, ...plan.artists, ...plan.albums]).map((r) => r.artworkUrl), ...plan.collage.squares, ...plan.collage.faces, plan.lead].filter(
      (u): u is string => !!u,
    ),
  ),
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

/** A cover's pixels at 32x32, or null when none or the host will not let them be read. */
export function coverPixels(cover: Cover): Uint8ClampedArray | null {
  if (!cover) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return null;
  x.drawImage(cover, 0, 0, 32, 32);
  try {
    return x.getImageData(0, 0, 32, 32).data;
  } catch {
    return null;
  }
}

function backdrop(c: CanvasRenderingContext2D, cover: Cover) {
  const colors = paletteOf(coverPixels(cover));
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
  detail(c, r, textX, y + 72, room, 25);
}

/** "Artist · 27 min": the artist gives way to the room, the minutes are always whole. */
function detail(c: CanvasRenderingContext2D, r: PosterRow, x: number, y: number, room: number, size: number) {
  c.font = `400 ${size}px ${FONT}`;
  c.fillStyle = 'rgba(255,255,255,0.6)';
  const tail = r.sub ? ` · ${r.stat}` : r.stat;
  const left = Math.max(room - c.measureText(tail).width, 0);
  c.fillText(r.sub ? `${ellipsised(c, r.sub, left)}${tail}` : tail, x, y);
}

/** The headline's runs wrapped word by word: the emphasised ones white and heavy, the rest dimmer. Returns the bottom. */
export function headline(c: CanvasRenderingContext2D, runs: StoryRun[], top: number): number {
  const size = 88, leading = 108, max = POSTER_W - MARGIN * 2;
  let x = MARGIN, y = top + size, space = 0;
  for (const run of runs) {
    c.font = `${run.bold ? 800 : 600} ${size}px ${FONT}`;
    c.fillStyle = run.bold ? '#fff' : 'rgba(255,255,255,0.62)';
    for (const word of run.text.split(/\s+/).filter(Boolean)) {
      const w = c.measureText(`${word} `).width;
      // A full stop or comma that opens a run belongs to the word before it.
      if (/^[.,;:!?…]+$/.test(word)) x -= space;
      else if (x + w - MARGIN > max && x > MARGIN) {
        x = MARGIN;
        y += leading;
      }
      c.fillText(word, x, y);
      x += w;
      space = w - c.measureText(word).width;
    }
  }
  return y + 24;
}

/** A story card's body, under its sentence: the phone's drawCard. */
function card(c: CanvasRenderingContext2D, plan: PosterPlan, covers: Map<string, Cover>) {
  const top = headline(c, plan.headline, 300) + 56;
  const art = (u: string | null) => (u ? covers.get(u) : null);
  switch (plan.page) {
    case 'INTRO':
    case 'MINUTES': {
      const squareAt = [[0.22, 0.3, 500], [0.02, 0.06, 260], [0.66, 0, 215]] as const;
      const faceAt = [[0, 0.62, 185], [0.72, 0.32, 225], [0.46, 0.76, 200]] as const;
      const w = POSTER_W - MARGIN * 2;
      plan.collage.squares.forEach((u, i) => drawArtwork(c, art(u), MARGIN + w * squareAt[i]![0], top + 900 * squareAt[i]![1], squareAt[i]![2], false));
      plan.collage.faces.forEach((u, i) => drawArtwork(c, art(u), MARGIN + w * faceAt[i]![0], top + 900 * faceAt[i]![1], faceAt[i]![2], true));
      return;
    }
    case 'SONGS':
    case 'ARTISTS':
    case 'ALBUMS': {
      const lead = plan.chart[0];
      if (!lead) return;
      const circular = plan.page === 'ARTISTS';
      const hero = 348;
      drawArtwork(c, art(lead.artworkUrl), MARGIN, top, hero, circular);
      const textX = MARGIN + hero + 48, room = POSTER_W - MARGIN - textX;
      c.font = `800 78px ${FONT}`;
      c.fillStyle = '#fff';
      c.fillText(ellipsised(c, lead.title, room), textX, top + 86);
      c.font = `400 50px ${FONT}`;
      c.fillStyle = 'rgba(255,255,255,0.7)';
      let y = top + 86;
      if (lead.sub) {
        y += 62;
        c.fillText(ellipsised(c, lead.sub, room), textX, y);
      }
      c.font = `400 44px ${FONT}`;
      c.fillStyle = 'rgba(255,255,255,0.55)';
      c.fillText(lead.stat, textX, y + 62);
      let rowY = top + hero + 90;
      for (const r of plan.chart.slice(1)) {
        c.font = `800 44px ${FONT}`;
        c.fillStyle = 'rgba(255,255,255,0.45)';
        c.fillText(String(r.rank), MARGIN, rowY + 72);
        const artX = MARGIN + 62;
        drawArtwork(c, art(r.artworkUrl), artX, rowY, 108, circular);
        c.font = `600 38px ${FONT}`;
        const statW = c.measureText(r.stat).width;
        c.font = `600 48px ${FONT}`;
        c.fillStyle = '#fff';
        const nameX = artX + 108 + 28;
        c.fillText(ellipsised(c, r.title, POSTER_W - MARGIN - nameX - statW - 32), nameX, rowY + 72);
        c.font = `400 38px ${FONT}`;
        c.fillStyle = 'rgba(255,255,255,0.5)';
        c.textAlign = 'right';
        c.fillText(r.stat, POSTER_W - MARGIN, rowY + 72);
        c.textAlign = 'left';
        rowY += 148;
      }
      return;
    }
    case 'GENRES': {
      const lead = plan.chart[0];
      if (!lead) return;
      c.font = `800 150px ${FONT}`;
      c.fillStyle = '#fff';
      c.fillText(ellipsised(c, lead.title, POSTER_W - MARGIN * 2), MARGIN, top + 120);
      c.font = `400 46px ${FONT}`;
      c.fillStyle = 'rgba(255,255,255,0.6)';
      c.fillText(lead.stat, MARGIN, top + 186);
      let y = top + 300;
      for (const r of plan.chart.slice(1)) {
        c.font = `800 48px ${FONT}`;
        c.fillStyle = 'rgba(255,255,255,0.45)';
        c.fillText(String(r.rank), MARGIN, y);
        c.font = `600 52px ${FONT}`;
        c.fillStyle = '#fff';
        c.fillText(r.title, MARGIN + 80, y);
        c.font = `400 38px ${FONT}`;
        c.fillStyle = 'rgba(255,255,255,0.5)';
        c.textAlign = 'right';
        c.fillText(r.stat, POSTER_W - MARGIN, y);
        c.textAlign = 'left';
        y += 106;
      }
      return;
    }
    case 'HABITS': {
      let y = top + 40;
      for (const [value, text] of plan.facts) {
        c.font = `800 84px ${FONT}`;
        c.fillStyle = '#fff';
        c.fillText(ellipsised(c, value, POSTER_W - MARGIN * 2), MARGIN, y);
        c.font = `400 42px ${FONT}`;
        c.fillStyle = 'rgba(255,255,255,0.6)';
        c.fillText(ellipsised(c, text, POSTER_W - MARGIN * 2), MARGIN, y + 56);
        y += 176;
      }
      return;
    }
    case 'SUMMARY': {
      let y = top + 40;
      for (const [name, value] of plan.facts) {
        c.font = `400 42px ${FONT}`;
        c.fillStyle = 'rgba(255,255,255,0.5)';
        c.fillText(ellipsised(c, name, 300), MARGIN, y);
        c.font = `600 52px ${FONT}`;
        c.fillStyle = '#fff';
        c.fillText(ellipsised(c, value, POSTER_W - MARGIN * 2 - 320), MARGIN + 320, y);
        y += 96;
      }
      return;
    }
    default:
  }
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

  if (plan.page) {
    card(c, plan, covers);
    label(c, plan.footer, MARGIN, POSTER_H - 64, 24, 'rgba(255,255,255,0.45)', 0.08);
    return;
  }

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
      detail(c, a, x, top + size + 70, size, 22);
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
