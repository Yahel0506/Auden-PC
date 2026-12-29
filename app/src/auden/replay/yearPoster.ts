// One card of the year's story as a picture to send (ReplayYearPoster.kt of the phone): over the card's own liquid, laid out as the
// rest of the app's pictures are.
import { t as translateUi, locale as appLocale } from '@/auden/backup/ui/i18n';
import { SHARE_BOTTOM, SHARE_CENTER, SHARE_CONTENT_W, SHARE_H, SHARE_MARGIN, SHARE_TOP, SHARE_W, INK_SOFT, balanced, fitted, line, measure, shareType, signature, sleeve, type Cover, type Ink } from '@/auden/share/art';
import { AUDEN_REWIND, POSTER_ROWS, ReplayPoster } from './poster';
import { albumRows, artistRows, formatHour, grouped, songRows, type ReplayRow } from './rows';
import { playsText } from './ui/text';
import type { ListeningPersonality, ReplayYear, YearSlide } from './year';

const tr = (key: string, values?: Record<string, string | number>) => translateUi(`replay_year.${key}`, values);

/** How much of a letter's size stands above its baseline. */
const CAP = 0.73;
const FAN_TOP = 330;
const UNDER_FAN = 990;
const BASE = 'rgb(8,8,11)';

const PERSONALITIES: Record<ListeningPersonality, string> = { NIGHT_OWL: 'night_owl', EARLY_BIRD: 'early_bird', GOLDEN_HOUR: 'golden_hour', DAYTIME: 'daytime', ALL_DAY: 'all_day' };

/** A place in one of the countdowns: which chart, and who holds it. */
interface Place {
  chart: 'songs' | 'artists' | 'albums';
  row: ReplayRow;
}

function placeOf(year: ReplayYear, slide: YearSlide): Place | null {
  const [thing, place] = slide.split('_');
  const at = ['REVEAL', 'SECOND', 'THIRD'].indexOf(place ?? '');
  if (at < 0) return null;
  const { summary } = year.data;
  const chart = thing === 'SONG' ? 'songs' : thing === 'ARTIST' ? 'artists' : 'albums';
  const row = { songs: songRows, artists: artistRows, albums: albumRows }[chart](summary, 3)[at];
  return row ? { chart, row } : null;
}

/** The pictures [slide] is drawn with, and no others: a year has many. */
export function yearPosterCovers(year: ReplayYear, slide: YearSlide): string[] {
  const { summary, busiestDaySong, monthTops } = year.data;
  const urls = (() => {
    switch (slide) {
      case 'OPENER':
      case 'MINUTES': return [...new Set(summary.songs.map((s) => s.song.thumbnailUrl).filter(Boolean))].slice(0, 3);
      case 'BUSIEST_SONG': return [busiestDaySong?.thumbnailUrl];
      case 'TOP_ARTISTS': return artistRows(summary, POSTER_ROWS).map((r) => r.artworkUrl);
      case 'TOP_SONGS': return songRows(summary, POSTER_ROWS).map((r) => r.artworkUrl);
      case 'ALBUMS': return albumRows(summary, POSTER_ROWS).map((r) => r.artworkUrl);
      case 'MONTHS': return monthTops.map((m) => m.song.song.thumbnailUrl);
      case 'SUMMARY': return [songRows(summary, 1)[0]?.artworkUrl, artistRows(summary, 1)[0]?.artworkUrl];
      default: return [placeOf(year, slide)?.row.artworkUrl];
    }
  })();
  return [...new Set(urls.filter((u): u is string => !!u))];
}

/** Lines in the middle of the card, each [lead] under the one before. */
interface Said {
  text: string;
  ink: Ink;
  lead: number;
}

const capital = (text: string) => text.charAt(0).toLocaleUpperCase(appLocale) + text.slice(1);
const dateText = (iso: string, options: Intl.DateTimeFormatOptions) => capital(new Intl.DateTimeFormat(appLocale, { ...options, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)));

class YearPoster extends ReplayPoster {
  protected override readonly product = AUDEN_REWIND;
  constructor(
    c: CanvasRenderingContext2D,
    private readonly year: ReplayYear,
    holder: string,
    covers: ReadonlyMap<string, Cover>,
  ) {
    super(c, shareType(true), year.data.summary, holder, covers);
  }

  draw(slide: YearSlide): void {
    const { summary } = this;
    switch (slide) {
      case 'OPENER': return this.opener();
      case 'MINUTES_TEASE': return this.tease(tr('minutes_tease_title'), tr('minutes_tease_detail'));
      case 'MINUTES': return this.yearMinutes();
      case 'BUSIEST_DAY': return this.busiestDay();
      case 'BUSIEST_SONG': return this.busiestSong();
      case 'CLOCK': return this.clock();
      case 'PERSONALITY': return this.personality();
      case 'GENRES': return this.genres(tr('genres_start'));
      case 'ARTIST_TEASE': return this.tease(tr('artist_start'), tr('artist_tease_detail'));
      case 'ALBUM_TEASE': return this.tease(tr('albums'), tr('artist_tease_detail'));
      case 'SONG_TEASE': return this.songTease();
      case 'TOP_ARTISTS': return this.ranking(tr('top_artists'), artistRows(summary, POSTER_ROWS), true);
      case 'TOP_SONGS': return this.ranking(tr('summary_songs'), songRows(summary, POSTER_ROWS), false);
      case 'ALBUMS': return this.ranking(tr('albums'), albumRows(summary, POSTER_ROWS), false);
      case 'MONTHS': return this.months();
      case 'DISCOVERY': return this.discovery();
      case 'SUMMARY': return this.everything();
      default: {
        const place = placeOf(this.year, slide);
        if (place) this.place(place);
      }
    }
  }

  // ── Words ───────────────────────────────────────────────────────────────

  private say(lines: Said[], top = SHARE_TOP, bottom = SHARE_BOTTOM): void {
    const first = lines[0];
    if (!first) return;
    const rise = first.ink.size * CAP;
    const used = rise + lines.slice(1).reduce((sum, said) => sum + said.lead, 0);
    let y = top + (bottom - top - used) / 2 + rise;
    lines.forEach((said, i) => {
      if (i) y += said.lead;
      line(this.c, said.text, said.ink, SHARE_CENTER, y, SHARE_CONTENT_W, 'center');
    });
  }

  /** [text] over as many lines as it needs, the first of them [lead] under what comes before. */
  private lines(text: string, wanted: Ink, lead: number, most = 4): Said[] {
    // One long word is brought down to the card's width; the rest is wrapped.
    const longest = text.split(' ').reduce((a, b) => (measure(this.c, b, wanted) > measure(this.c, a, wanted) ? b : a), '');
    const ink = fitted(this.c, longest, wanted, SHARE_CONTENT_W);
    return balanced(this.c, text, ink, SHARE_CONTENT_W).slice(0, most).map((row, i) => ({ text: row, ink, lead: i ? ink.size * 1.14 : lead }));
  }

  private figure(text: string, size: number, lead: number): Said {
    return { text, ink: fitted(this.c, text, this.type.display(size), SHARE_CONTENT_W), lead };
  }

  private tease(title: string, detail: string): void {
    this.header(this.product);
    this.say([...this.lines(title, this.type.display(124), 0), ...this.lines(detail, this.type.text(48), 104)]);
  }

  // ── Cards ───────────────────────────────────────────────────────────────

  private opener(): void {
    this.header(this.product);
    this.fan(FAN_TOP);
    this.say(
      [
        { text: tr('opener_start'), ink: this.type.title(60), lead: 0 },
        this.figure(String(this.year.year), 340, 278),
        { text: tr('opener_end'), ink: this.type.title(60), lead: 100 },
      ],
      UNDER_FAN,
    );
  }

  private yearMinutes(): void {
    this.header(this.product);
    this.fan(FAN_TOP);
    const { minutes, hours } = this.summary;
    const days = minutes / 1_440;
    const amount = days >= 1 ? tr('minutes_days_value', { v1: days.toLocaleString(appLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) : tr('minutes_hours_value', { v1: grouped(hours) });
    this.say(
      [
        { text: tr('minutes_start'), ink: this.type.text(46), lead: 0 },
        this.figure(grouped(minutes), 272, 238),
        { text: tr('minutes_word', { count: minutes }), ink: this.type.title(60), lead: 96 },
        ...this.lines(`${tr('minutes_days_start')} ${amount} ${tr('minutes_days_end')}`, this.type.text(46), 116, 2),
      ],
      UNDER_FAN,
    );
  }

  private busiestDay(): void {
    this.header(this.product);
    const { busiestDay, busiestDayMs } = this.summary;
    if (!busiestDay) return;
    const minutes = Math.trunc(busiestDayMs / 60_000);
    this.say([
      ...this.lines(tr('busiest_start'), this.type.text(48), 0),
      { text: dateText(busiestDay, { weekday: 'long' }), ink: this.type.title(68), lead: 118 },
      this.figure(String(Number(busiestDay.slice(8))), 540, 436),
      this.figure(dateText(busiestDay, { month: 'long' }), 116, 158),
      { text: `${grouped(minutes)} ${tr('minutes_word', { count: minutes })}`, ink: this.type.title(54), lead: 168 },
    ]);
  }

  private busiestSong(): void {
    const song = this.year.data.busiestDaySong;
    if (!song) return;
    this.header(this.product);
    this.picture(song.thumbnailUrl, false, [...this.lines(song.title, this.type.display(84), 0, 2), ...this.lines(song.artist, this.type.text(46), 72, 1)], tr('busiest_song_start'));
  }

  private clock(): void {
    this.header(this.product);
    const { peakHour } = this.summary;
    if (peakHour === null) return;
    const chart = 560;
    this.say([...this.lines(tr('clock_start'), this.type.text(48), 0), this.figure(formatHour(peakHour, appLocale), 230, 232)], SHARE_TOP + 90, SHARE_BOTTOM - chart - 180);
    this.day(SHARE_BOTTOM - 110 - chart, chart);
  }

  private personality(): void {
    this.header(this.product);
    if (!this.year.personality) return;
    const key = PERSONALITIES[this.year.personality];
    this.say([
      { text: tr('personality_start'), ink: this.type.text(48), lead: 0 },
      ...this.lines(tr(key), this.type.display(176), 208),
      ...this.lines(tr(`${key}_detail`), this.type.text(48), 112),
    ]);
  }

  private songTease(): void {
    this.header(this.product);
    const songs = this.summary.distinctSongs;
    this.say([
      { text: tr('song_tease_start'), ink: this.type.text(48), lead: 0 },
      this.figure(grouped(songs), 320, 284),
      { text: tr('songs_word', { count: songs }), ink: this.type.title(64), lead: 104 },
      ...this.lines(tr('song_tease_detail'), this.type.text(48), 150),
    ]);
  }

  private discovery(): void {
    this.header(this.product);
    const { distinctSongs, distinctArtists, distinctAlbums } = this.summary;
    this.say([
      { text: tr('discovery_start'), ink: this.type.text(48), lead: 0 },
      ...([[distinctSongs, 'songs_word'], [distinctArtists, 'artists_word'], [distinctAlbums, 'albums_word']] as const)
        .filter(([count]) => count > 0)
        .flatMap(([count, word]) => [this.figure(grouped(count), 210, 240), { text: tr(word, { count }), ink: this.type.text(48), lead: 74 }]),
    ]);
  }

  /** Each month's song, the year over the whole card. */
  private months(): void {
    const { c, type } = this;
    this.header(tr('months'));
    const tops = this.year.data.monthTops.slice(-12);
    const columns = tops.length <= 4 ? 2 : 3;
    const rows = Math.ceil(tops.length / columns);
    const side = columns === 2 ? 430 : rows === 4 ? 252 : 286;
    const step = side + 104;
    const gap = (SHARE_CONTENT_W - side * columns) / (columns - 1);
    const top = SHARE_TOP + (SHARE_BOTTOM - SHARE_TOP - (step * rows - 24)) / 2;
    tops.forEach(({ month, song: { song } }, i) => {
      const x = SHARE_MARGIN + (i % columns) * (side + gap);
      const y = top + Math.floor(i / columns) * step;
      sleeve(c, this.art(song.thumbnailUrl), x, y, side, side * 0.09, true);
      line(c, dateText(`${month}-01`, { month: 'long' }), type.text(26, INK_SOFT), x, y + side + 38, side);
      line(c, song.title, type.title(30), x, y + side + 74, side);
    });
  }

  private place({ chart, row }: Place): void {
    const { type } = this;
    this.header(tr({ songs: 'summary_songs', artists: 'top_artists', albums: 'albums' }[chart]));
    const plays = chart === 'songs' ? tr('played_times', { count: row.plays }) : `${tr('minutes_together', { v1: grouped(Math.trunc(row.ms / 60_000)) })} · ${playsText(row.plays)}`;
    this.picture(row.artworkUrl, chart === 'artists', [
      { text: tr('rank', { v1: row.rank }), ink: type.title(52, INK_SOFT), lead: 0 },
      ...this.lines(row.title, type.display(row.rank === 1 ? 104 : 88), 112, 2),
      ...(row.subtitle ? this.lines(row.subtitle, type.text(46), 72, 1) : []),
      ...this.lines(plays, type.text(40), 66, 1),
    ]);
  }

  /** One picture, large, and what it is under it. */
  private picture(url: string | null, circular: boolean, said: Said[], over?: string): void {
    const words = said[0]!.ink.size * CAP + said.slice(1).reduce((sum, s) => sum + s.lead, 0);
    const above = over ? 92 : 0;
    const side = 740;
    let y = SHARE_TOP + (SHARE_BOTTOM - SHARE_TOP - above - side - 96 - words) / 2;
    if (over) line(this.c, over, this.type.text(48), SHARE_CENTER, y + 36, SHARE_CONTENT_W, 'center');
    y += above;
    sleeve(this.c, this.art(url), SHARE_CENTER - side / 2, y, side, circular ? side / 2 : 48, true);
    y += side + 96;
    this.say(said, y, y + words);
  }
}

/** Draws one card of the year over [backdrop], the liquid it is told over. */
export function drawYearPoster(canvas: HTMLCanvasElement, year: ReplayYear, slide: YearSlide, holder: string, backdrop: HTMLCanvasElement | null, covers: ReadonlyMap<string, Cover>): void {
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const c = canvas.getContext('2d');
  if (!c) return;
  c.fillStyle = BASE;
  c.fillRect(0, 0, SHARE_W, SHARE_H);
  if (backdrop?.width && backdrop.height) {
    const scale = Math.max(SHARE_W / backdrop.width, SHARE_H / backdrop.height);
    const w = backdrop.width * scale;
    const h = backdrop.height * scale;
    c.imageSmoothingQuality = 'high';
    c.drawImage(backdrop, (SHARE_W - w) / 2, (SHARE_H - h) / 2, w, h);
    // Just off full brightness, so that the white of its lights is not the white of the type.
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(0, 0, SHARE_W, SHARE_H);
  }
  const poster = new YearPoster(c, year, holder, covers);
  poster.draw(slide);
  signature(c, poster.type);
}
