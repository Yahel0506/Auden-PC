// Auden Stats as pictures to send (ReplayPoster.kt of the phone, number for number): all of it, or one story card, 1080x1920.
import { t as translateUi, locale as appLocale } from '@/auden/backup/ui/i18n';
import {
  INK, INK_FAINT, INK_SOFT, SHARE_BOTTOM, SHARE_CENTER, SHARE_CONTENT_W, SHARE_H, SHARE_MARGIN, SHARE_RIGHT, SHARE_TOP, SHARE_W, balanced, drawLiquidBackdrop, fitted, glass,
  line, measure, rounded, shareType, signature, sleeve, wrapped, type Cover, type ShareType,
} from '@/auden/share/art';
import { albumRows, artistRows, formatDay, formatHour, formatListening, formatMinutes, genreRows, grouped, songRows, storyArtwork, storyHeadline, type ReplayRow, type ReplayStoryPage } from './rows';
import type { ReplaySummary } from './summary';
import { headlineRuns } from './ui/stories/storyText';
import { labelText, listeningText, playsText } from './ui/text';

/** What the listening figures are called, the year's story included, in every language. */
/** The statistics are Auden Stats; Auden Rewind is only the year's recap (yearPoster.ts). */
export const AUDEN_STATS = 'Auden Stats';
export const AUDEN_REWIND = 'Auden Rewind';

export const POSTER_ROWS = 5;
const GAP = 40;
const HALF_W = (SHARE_CONTENT_W - GAP) / 2;
const ROW = 128;
const GENRE_ROW = 176;
const HEADER = 180;

/** Every cover the poster draws, once. */
export function posterCovers(summary: ReplaySummary, page?: ReplayStoryPage): string[] {
  const rows = [...songRows(summary, POSTER_ROWS), ...artistRows(summary, POSTER_ROWS), ...albumRows(summary, POSTER_ROWS)].map((r) => r.artworkUrl);
  return [...new Set([...rows, page ? storyArtwork(summary, page) : null].filter((u): u is string => !!u))];
}

const time = (ms: number) => listeningText(formatListening(ms));

/** The cards' pieces, and the cards themselves; the year's are built from the same ones. */
export class ReplayPoster {
  /** The name every card is headed by. */
  protected readonly product: string = AUDEN_STATS;

  constructor(
    protected readonly c: CanvasRenderingContext2D,
    readonly type: ShareType,
    protected readonly summary: ReplaySummary,
    /** Whose it is, in the header's corner. */
    protected readonly holder: string,
    protected readonly covers: ReadonlyMap<string, Cover>,
  ) {}

  protected art(url: string | null): Cover {
    return url ? this.covers.get(url) : null;
  }

  /** What the picture is of, and of when; whose it is, on the other side. */
  protected header(title: string): void {
    const { c, type, holder } = this;
    const period = labelText(this.summary);
    // Under the name of the thing itself only the period; under any other title, which thing it belongs to.
    const under = title === this.product ? period : `${this.product} · ${period}`;
    const name = type.text(38, INK_SOFT);
    const nameW = holder.trim() ? Math.min(measure(c, holder, name), SHARE_CONTENT_W * 0.36) : 0;
    if (nameW) line(c, holder, name, SHARE_RIGHT, HEADER, nameW + 1, 'right');
    const room = SHARE_CONTENT_W - (nameW ? nameW + 40 : 0);
    line(c, title, fitted(c, title, type.display(64), room, 46), SHARE_MARGIN, HEADER, room);
    line(c, under, type.text(38, INK_SOFT), SHARE_MARGIN, HEADER + 58, SHARE_CONTENT_W);
  }

  // ── The whole of it ─────────────────────────────────────────────────────

  everything(): void {
    const { c, type, summary } = this;
    this.header(this.product);
    const minutes = formatMinutes(summary.totalMs);
    line(c, minutes, fitted(c, minutes, type.display(212), SHARE_CONTENT_W), SHARE_MARGIN - 8, 480, SHARE_CONTENT_W + 16);
    line(c, translateUi('replay.minutes_listened'), type.title(46), SHARE_MARGIN, 570, SHARE_CONTENT_W);

    const charts = [
      { label: translateUi('replay.share_top_songs'), rows: songRows(summary, POSTER_ROWS), circular: false },
      { label: translateUi('replay.share_top_artists'), rows: artistRows(summary, POSTER_ROWS), circular: true },
    ].filter((chart) => chart.rows.length > 0);
    const top = 650;
    charts.forEach((chart, i) => this.chart(chart.label, chart.rows, SHARE_MARGIN + i * (HALF_W + GAP), top, chart.circular));

    const y = top + HALF_W + 84 + Math.max(0, ...charts.map((chart) => chart.rows.length)) * 60 + 92;
    const [album, genre] = [albumRows(summary, 1)[0], genreRows(summary, 1)[0]];
    [
      ...(album ? [[translateUi('replay.top_album'), album.title] as const] : []),
      ...(genre ? [[translateUi('replay.share_top_genre'), genre.title] as const] : []),
    ].forEach(([label, title], i) => {
      const x = SHARE_MARGIN + i * (HALF_W + GAP);
      line(c, label, type.text(30, INK_SOFT), x, y, HALF_W);
      line(c, title, type.title(42), x, y + 54, HALF_W);
    });
  }

  /** A chart as a column: the winner's picture, and the five names under it. */
  private chart(label: string, rows: ReplayRow[], x: number, top: number, circular: boolean): void {
    const { c, type } = this;
    sleeve(c, this.art(rows[0]!.artworkUrl), x, top, HALF_W, circular ? HALF_W / 2 : 40, true);
    let y = top + HALF_W + 72;
    line(c, label, type.text(30, INK_SOFT), x, y, HALF_W);
    for (const row of rows) {
      y += 60;
      line(c, String(row.rank), type.title(36, INK_FAINT), x, y, 40);
      line(c, row.title, type.title(36), x + 42, y, HALF_W - 42);
    }
  }

  // ── One card of it ──────────────────────────────────────────────────────

  /** The first of a chart, given the picture; the rest under it. */
  ranking(title: string, rows: ReplayRow[], circular: boolean): void {
    const { c, type } = this;
    this.header(title);
    const [lead, ...rest] = rows;
    if (!lead) return;
    const hero = rest.length > 2 ? 560 : 720;
    const used = hero + (lead.subtitle ? 232 : 172) + (rest.length ? 56 + rest.length * ROW : 0);
    let y = SHARE_TOP + (SHARE_BOTTOM - SHARE_TOP - used) / 2;

    sleeve(c, this.art(lead.artworkUrl), (SHARE_W - hero) / 2, y, hero, circular ? hero / 2 : 44, true);
    y += hero + 106;
    line(c, lead.title, fitted(c, lead.title, type.display(76), SHARE_CONTENT_W, 56), SHARE_CENTER, y, SHARE_CONTENT_W, 'center');
    if (lead.subtitle) {
      y += 60;
      line(c, lead.subtitle, type.text(44), SHARE_CENTER, y, SHARE_CONTENT_W, 'center');
    }
    y += 60;
    line(c, `${time(lead.ms)} · ${playsText(lead.plays)}`, type.text(36, INK_FAINT), SHARE_CENTER, y, SHARE_CONTENT_W, 'center');
    y += 56;
    for (const row of rest) {
      this.row(row, y, circular);
      y += ROW;
    }
  }

  private row(row: ReplayRow, top: number, circular: boolean): void {
    const { c, type } = this;
    const middle = top + ROW / 2;
    line(c, String(row.rank), type.title(38, INK_FAINT), SHARE_MARGIN, middle + 13, 40);
    const size = 88;
    const artX = SHARE_MARGIN + 52;
    sleeve(c, this.art(row.artworkUrl), artX, middle - size / 2, size, circular ? size / 2 : 16);
    const heard = time(row.ms);
    const stat = type.text(32, INK_SOFT);
    const x = artX + size + 26;
    const room = SHARE_RIGHT - measure(c, heard, stat) - 28 - x;
    line(c, heard, stat, SHARE_RIGHT, middle + 12, SHARE_CONTENT_W, 'right');
    if (row.subtitle) {
      line(c, row.title, type.title(38), x, middle - 6, room);
      line(c, row.subtitle, type.text(31, INK_SOFT), x, middle + 36, room);
    } else line(c, row.title, type.title(40), x, middle + 14, room);
  }

  intro(): void {
    const { c, type, summary } = this;
    this.header(this.product);
    this.fan(380);
    const said = headlineRuns(summary, storyHeadline(summary, 'INTRO', appLocale)).map((run) => run.text).join('').replace(/\s+/g, ' ').trim();
    const ink = type.display(108);
    let y = 1240;
    for (const row of balanced(c, said, ink, SHARE_CONTENT_W).slice(0, 3)) {
      line(c, row, ink, SHARE_CENTER, y, SHARE_CONTENT_W, 'center');
      y += 122;
    }
    this.counts(y - 20);
  }

  minutes(): void {
    const { c, type, summary } = this;
    this.header(this.product);
    this.fan(380);
    const minutes = formatMinutes(summary.totalMs);
    line(c, minutes, fitted(c, minutes, type.display(272), SHARE_CONTENT_W), SHARE_CENTER, 1300, SHARE_CONTENT_W + 20, 'center');
    line(c, translateUi('replay.minutes_listened'), type.title(52), SHARE_CENTER, 1412, SHARE_CONTENT_W, 'center');
    this.counts(1496);
  }

  /** How much of what, on the one piece of glass these cards have. */
  private counts(top: number): void {
    const { c, type, summary } = this;
    const said = `${translateUi('replay.share_song_count', { count: summary.distinctSongs })} · ${translateUi('replay.share_artist_count', { count: summary.distinctArtists })}`;
    const ink = type.title(38);
    const width = Math.min(measure(c, said, ink) + 88, SHARE_CONTENT_W);
    glass(c, SHARE_CENTER - width / 2, top, width, 96, 48);
    line(c, said, ink, SHARE_CENTER, top + 61, width - 60, 'center');
  }

  /** Three sleeves held like cards. */
  protected fan(top: number): void {
    const { c, summary } = this;
    const urls = [...summary.songs.map((s) => s.song.thumbnailUrl), ...summary.albums.map((a) => a.artworkUrl)].filter((u): u is string => !!u);
    const held = [...new Set(urls)].map((url) => this.covers.get(url)).filter((cover) => !!cover).slice(0, 3);
    const size = 540;
    const card = (cover: Cover, scale: number, dx: number, turn: number) => {
      const s = size * scale;
      c.save();
      c.translate(SHARE_CENTER + dx, top + 40 + size / 2 + Math.abs(dx) * 0.1);
      c.rotate((turn * Math.PI) / 180);
      sleeve(c, cover, -s / 2, -s / 2, s, 40, true);
      c.restore();
    };
    if (held[1]) card(held[1], 0.8, -236, -9);
    if (held[2]) card(held[2], 0.8, 236, 9);
    card(held[0], 1, 0, 0);
  }

  genres(title = translateUi('replay.top_genres')): void {
    const { c, type, summary } = this;
    this.header(title);
    const [lead, ...rows] = genreRows(summary, POSTER_ROWS);
    if (!lead) return;
    const used = 400 + rows.length * GENRE_ROW;
    let y = SHARE_TOP + (SHARE_BOTTOM - SHARE_TOP - used) / 2 + 210;
    line(c, lead.title, fitted(c, lead.title, type.display(190), SHARE_CONTENT_W, 84), SHARE_MARGIN - 4, y, SHARE_CONTENT_W + 8);
    y += 104;
    line(c, `${time(lead.ms)} · ${playsText(lead.plays)}`, type.text(44), SHARE_MARGIN, y, SHARE_CONTENT_W);
    y += 88;
    for (const row of rows) {
      const heard = time(row.ms);
      const stat = type.text(36);
      line(c, heard, stat, SHARE_RIGHT, y + 48, SHARE_CONTENT_W, 'right');
      line(c, row.title, type.title(48), SHARE_MARGIN, y + 48, SHARE_CONTENT_W - measure(c, heard, stat) - 32);
      // Against the first genre, which is the whole width.
      rounded(c, SHARE_MARGIN, y + 78, SHARE_CONTENT_W, 12, 6);
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fill();
      rounded(c, SHARE_MARGIN, y + 78, Math.max((SHARE_CONTENT_W * row.ms) / Math.max(lead.ms, 1), 12), 12, 6);
      c.fillStyle = INK;
      c.fill();
      y += GENRE_ROW;
    }
  }

  habits(): void {
    const { c, type, summary } = this;
    this.header(translateUi('replay.when_you_listen_the_most'));
    let y = 550;
    if (summary.peakHour !== null) {
      const said = formatHour(summary.peakHour, appLocale);
      line(c, said, fitted(c, said, type.display(190), SHARE_CONTENT_W, 84), SHARE_MARGIN - 4, y, SHARE_CONTENT_W + 8);
    }
    y += 80;
    this.day(y, 640);
    y += 640 + 150;
    const facts: [string, string][] = [];
    if (summary.busiestDay) facts.push([formatDay(summary.busiestDay, appLocale), translateUi('replay.your_biggest_day', { value: time(summary.busiestDayMs) })]);
    if (summary.distinctAlbums > 0) facts.push([grouped(summary.distinctAlbums, appLocale), translateUi('replay.share_different_albums')]);
    facts.forEach(([value, label], i) => {
      const left = SHARE_MARGIN + i * (HALF_W + GAP);
      line(c, value, fitted(c, value, type.display(72), HALF_W, 40), left, y, HALF_W);
      const ink = type.text(36);
      wrapped(c, label, ink, HALF_W - 30).slice(0, 3).forEach((said, row) => line(c, said, ink, left, y + 60 + row * 46, HALF_W));
    });
  }

  /** The day in twenty-four bars, the busiest hour lit. */
  protected day(top: number, height: number): void {
    const { c, type, summary } = this;
    const hours = summary.hourOfDay;
    if (!hours.length) return;
    const most = Math.max(...hours, 1);
    const bottom = top + height;
    const floor = bottom - 56;
    const step = SHARE_CONTENT_W / hours.length;
    hours.forEach((ms, hour) => {
      const tall = Math.max(((floor - top) * ms) / most, step * 0.6);
      rounded(c, SHARE_MARGIN + hour * step + step * 0.2, floor - tall, step * 0.6, tall, step * 0.3);
      c.fillStyle = hour === summary.peakHour ? INK : 'rgba(255,255,255,0.341)';
      c.fill();
    });
    for (const hour of [0, 6, 12, 18]) line(c, String(hour), type.text(30, INK_SOFT), SHARE_MARGIN + (hour + 0.5) * step, bottom, 80, 'center');
  }
}

/** Draws the poster: the whole summary, or the one story card [page]. [covers] maps a cover's URL to its decoded image. */
export function drawPoster(canvas: HTMLCanvasElement, summary: ReplaySummary, holder: string, covers: ReadonlyMap<string, Cover>, page?: ReplayStoryPage): void {
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const c = canvas.getContext('2d');
  if (!c) return;
  const own = page ? storyArtwork(summary, page) : null;
  drawLiquidBackdrop(c, (own && covers.get(own)) || summary.songs.map((s) => s.song.thumbnailUrl && covers.get(s.song.thumbnailUrl)).find((cover) => !!cover) || null);
  const poster = new ReplayPoster(c, shareType(), summary, holder, covers);
  switch (page) {
    case 'INTRO': poster.intro(); break;
    case 'MINUTES': poster.minutes(); break;
    case 'SONGS': poster.ranking(translateUi('replay.share_top_songs'), songRows(summary, POSTER_ROWS), false); break;
    case 'ARTISTS': poster.ranking(translateUi('replay.share_top_artists'), artistRows(summary, POSTER_ROWS), true); break;
    case 'ALBUMS': poster.ranking(translateUi('replay.share_top_albums'), albumRows(summary, POSTER_ROWS), false); break;
    case 'GENRES': poster.genres(); break;
    case 'HABITS': poster.habits(); break;
    default: poster.everything();
  }
  signature(c, poster.type);
}
