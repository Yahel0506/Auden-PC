// The lyrics card (LyricsShare.kt and LyricsShareCard.kt of the phone): the picked lines and their song over the song's own colours, as a
// card cut to its words or as a 9:16 story, still or at any moment of the song.
import type { LyricLine } from '@/lyrics/model';
import {
  INK, INK_SOFT, SHARE_CENTER, SHARE_H, SHARE_MARGIN, SHARE_W, drawLiquidBackdrop, glass, line as write, mark, measure, shareType, signature, sleeve, use, type Cover, type Ink, type ShareType,
} from '@/auden/share/art';

/** How much picked text one card holds; past it the line is not added. */
export const SHARE_CARD_CHAR_BUDGET = 250;
export const fitsOnCard = (taken: number, text: string): boolean => taken + text.length <= SHARE_CARD_CHAR_BUDGET;

/** The picked lines' places in the song, in order, with a gap marker (null) where sung lines were skipped. */
export function passage(lines: readonly string[], picked: ReadonlySet<number>): (number | null)[] {
  const out: (number | null)[] = [];
  let last = -1;
  for (const i of [...picked].sort((a, b) => a - b)) {
    if (last >= 0 && lines.slice(last + 1, i).some((l) => l.trim())) out.push(null);
    out.push(i);
    last = i;
  }
  return out;
}

/** Text onto rows no wider than [max], breaking wherever a line has to: Japanese, Chinese and Korean carry no spaces at all. */
export function wrap(text: string, width: (s: string) => number, max: number): string[] {
  const rows: string[] = [];
  let rest = text.trim();
  while (rest) {
    const letters = [...rest];
    let fit = letters.length;
    if (width(rest) > max) {
      fit = 1;
      while (fit < letters.length && width(letters.slice(0, fit + 1).join('')) <= max) fit++;
    }
    if (fit === letters.length) {
      rows.push(rest);
      break;
    }
    // Back to the last space inside the fit, where there is one.
    const taken = letters.slice(0, fit).join('');
    const space = rest[taken.length] === ' ' ? taken.length : taken.lastIndexOf(' ');
    const cut = space > 0 ? space : taken.length;
    rows.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  return rows;
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
/** Scripts whose letters join: nothing may be set between them. */
const JOINED = /[\u0590-\u1bff\u1cd0-\u1cff\ua8e0-\ua8ff\u200c-\u200d\ufb50-\ufdff\ufe70-\ufeff]/;

// ── Geometry ────────────────────────────────────────────────────────────────

const CARD_W = SHARE_W - SHARE_MARGIN * 2;
const CARD_THUMB = 136;
/** Air between the song and its words, and under the last of them. */
const CARD_GAP = 48;
const CARD_FOOT = 72;
/** Type sizes, largest first; the first whose passage fits wins, and the last is a floor. */
const CARD_LADDER = [96, 88, 80, 72, 64, 56, 50, 44, 38, 32];
const STORY_PANEL_W = 880;
const STORY_PANEL_MAX_H = 1340;
const STORY_PAD = 56;
const STORY_RADIUS = 60;
const STORY_THUMB = 124;
const STORY_GAP = 40;
const STORY_FOOT = 56;
const STORY_LADDER = [68, 64, 60, 56, 52, 48, 44, 40, 36, 32];
/** The lyrics panel's own tracking and line advance, against its headline. */
const TRACKING = -0.7 / 34;
const LEAD = 41 / 34;
/** Inter's own, above and below the baseline. */
const ASCENT = 0.96875;
const DESCENT = 0.2412;

// ── The panel's animation, as ratios of the type size ───────────────────────

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
const smooth = (t: number) => t * t * (3 - 2 * t);

const UNSUNG = 0.45;
/** Lines further from the one being sung. */
const FALLOFF = [1, 0.7, 0.52, 0.4, 0.32];
const CROSSFADE_MS = 450;
const FEATHER = 30 / 34;
const RISE = 2 / 34;
const GLOW = 6 / 34;
const RISE_MS = 700;
const RISE_MIN_MS = 250;
/** A quick word lifts a quarter of the way, one held for most of a second all of it. */
const LIFT_FLOOR = 0.25;
const liftHeight = (ms: number) => LIFT_FLOOR + (1 - LIFT_FLOOR) * smooth(clamp01((ms - 150) / 750));

function smoother(t: number): number {
  const p = clamp01(t);
  return p * p * p * (p * (p * 6 - 15) + 10);
}
function falloffAt(distance: number): number {
  const d = Math.min(Math.max(distance, 0), FALLOFF.length - 1);
  const i = Math.trunc(d);
  return FALLOFF[i]! + ((FALLOFF[i + 1] ?? FALLOFF[i]!) - FALLOFF[i]!) * smooth(d - i);
}

/** When a word of the line is sung, and which of its letters it is. */
interface Sung {
  from: number;
  to: number;
  startMs: number;
  endMs: number;
}

export function wordsOf(line: LyricLine): Sung[] {
  let offset = 0;
  return line.words.map((word) => {
    const text = word.text.trim();
    const found = line.text.indexOf(text, offset);
    const from = found < 0 ? offset : found;
    offset = from + text.length;
    return { from, to: offset, startMs: word.startMs, endMs: word.endMs };
  });
}

/** How many of the line's letters are lit at [at]: across each word as it is sung, and over the pause to the next. */
export function revealed(words: readonly Sung[], at: number): number {
  let lit = 0;
  for (const [i, w] of words.entries()) {
    if (at < w.startMs) return lit;
    if (at < w.endMs) return w.from + ((w.to - w.from) * (at - w.startMs)) / Math.max(w.endMs - w.startMs, 1);
    const next = words[i + 1];
    lit = next && at < next.startMs ? w.to + (next.from - w.to) * ((at - w.endMs) / Math.max(next.startMs - w.endMs, 1)) : (next?.from ?? w.to);
  }
  return lit;
}

export interface SharePicture {
  lines: readonly LyricLine[];
  picked: ReadonlySet<number>;
  title: string;
  artist: string;
  /** The sleeve, loaded without tainting the canvas; null draws the app's mark on a plain tile. */
  art: Cover;
  /** The whole 9:16 frame, rather than the card cut to its words. */
  story: boolean;
  logo: boolean;
}

interface Row {
  text: string;
  ink: Ink;
  /** The entry of the passage it belongs to, and where it starts in that line. */
  entry: number;
  start: number;
  gap: boolean;
  rtl: boolean;
  x: number;
  baseline: number;
}

type Ctx = CanvasRenderingContext2D;

/** Which song this is: its sleeve, and its title and artist beside it. */
function song(c: Ctx, type: ShareType, picture: SharePicture, left: number, top: number, right: number, size: number): void {
  sleeve(c, picture.art, left, top, size, size * 0.17);
  const x = left + size * 1.22;
  const middle = top + size / 2;
  write(c, picture.title, type.title(size * 0.33), x, middle - size * 0.05, right - x);
  write(c, picture.artist, type.text(size * 0.29, INK_SOFT), x, middle + size * 0.33, right - x);
}

/** A card, laid out once and drawn at any moment of the song, the way the lyrics panel draws the same lines at that moment. */
export class LyricsCard {
  readonly width = SHARE_W;
  readonly height: number;
  private readonly base: HTMLCanvasElement;
  private readonly rows: Row[] = [];
  private readonly entries: (LyricLine | null)[];
  private readonly words: Sung[][];
  /** Each entry's place among the sung lines, and when each of those starts. */
  private readonly rank: number[] = [];
  private readonly starts: number[] = [];

  constructor(picture: SharePicture) {
    this.entries = passage(picture.lines.map((l) => l.text), picture.picked).map((i) => (i === null ? null : picture.lines[i]!));
    this.words = this.entries.map((entry) => (entry ? wordsOf(entry) : []));
    for (const entry of this.entries) {
      this.rank.push(entry ? this.starts.length : -1);
      if (entry) this.starts.push(entry.timeMs);
    }
    this.base = document.createElement('canvas');
    const c = this.base.getContext('2d')!;
    const type = shareType();
    const { story } = picture;
    const thumb = story ? STORY_THUMB : CARD_THUMB;
    const head = story ? STORY_PAD + STORY_THUMB + STORY_GAP : SHARE_MARGIN + CARD_THUMB + CARD_GAP;
    const foot = story ? STORY_FOOT : CARD_FOOT;
    const ladder = story ? STORY_LADDER : CARD_LADDER;
    const width = story ? STORY_PANEL_W - STORY_PAD * 2 : CARD_W;
    const room = (story ? STORY_PANEL_MAX_H : SHARE_H) - head - foot;
    let content = 0;
    for (const size of ladder) {
      content = this.set(c, type, size, width);
      if (content <= room) break;
    }
    const cut = Math.round(head + content + foot);
    this.height = story ? SHARE_H : cut;
    // A canvas forgets everything when it is sized, so this comes after the measuring.
    this.base.width = SHARE_W;
    this.base.height = this.height;
    drawLiquidBackdrop(c, picture.art, SHARE_W, this.height);
    const left = story ? (SHARE_W - STORY_PANEL_W) / 2 : 0;
    const top = story ? (SHARE_H - cut) / 2 : 0;
    const pad = story ? STORY_PAD : SHARE_MARGIN;
    let right = SHARE_W - left - pad;
    if (story) {
      glass(c, left, top, STORY_PANEL_W, cut, STORY_RADIUS);
      if (picture.logo) signature(c, type, SHARE_CENTER);
    } else if (picture.logo) {
      right -= 60;
      mark(c, right, SHARE_MARGIN + (CARD_THUMB - 60) / 2, 60);
      right -= 36;
    }
    song(c, type, picture, left + pad, top + pad, right, thumb);
    for (const row of this.rows) {
      row.x += left + pad;
      row.baseline += top + head;
    }
  }

  /** The rows at one size, from the origin. Returns how tall they are. */
  private set(c: Ctx, type: ShareType, size: number, width: number): number {
    this.rows.length = 0;
    const rtlCard = this.entries.some((entry) => entry && RTL.test(entry.text));
    let y = 0;
    this.entries.forEach((entry, i) => {
      if (!entry) {
        // The skipped lines, as "(...)", the usual mark of an omission.
        const ink = type.text(size * 0.65, 'rgba(255,255,255,0.4)');
        const x = rtlCard ? width - measure(c, '(...)', ink) : 0;
        this.rows.push({ text: '(...)', ink, entry: i, start: 0, gap: true, rtl: rtlCard, x, baseline: y + ink.size * (ASCENT + 0.18) });
        y += ink.size * (ASCENT + DESCENT);
        return;
      }
      if (i) y += size * 0.55;
      const joined = JOINED.test(entry.text);
      const rtl = RTL.test(entry.text);
      const ink: Ink = { ...type.display(size), tracking: joined ? 0 : TRACKING };
      use(c, ink);
      let cursor = 0;
      for (const text of wrap(entry.text, (s) => c.measureText(s).width, width)) {
        const start = Math.max(entry.text.indexOf(text, cursor), cursor);
        cursor = start + text.length;
        this.rows.push({ text, ink, entry: i, start, gap: false, rtl, x: rtl ? width - c.measureText(text).width : 0, baseline: y + size * ASCENT });
        y += size * (joined ? 1.3 : LEAD);
      }
    });
    return y;
  }

  /** Draws the card at [at] in the song (null: the still card, every line lit). */
  draw(c: Ctx, at: number | null): void {
    c.drawImage(this.base, 0, 0);
    const active = at === null ? -1 : this.activeRank(at);
    for (const row of this.rows) {
      if (at !== null && row.gap) this.dots(c, row, at);
      else if (at === null || row.gap) {
        use(c, row.ink);
        c.fillText(row.text, row.x, row.baseline);
      } else this.sung(c, row, at, active);
    }
    c.globalAlpha = 1;
  }

  /** The line being sung, sliding from one to the next a little ahead of the voice. */
  private activeRank(at: number): number {
    const { starts } = this;
    for (let i = 1; i < starts.length; i++) {
      const handover = Math.max(Math.min(CROSSFADE_MS * 1.5, Math.max(starts[i]! - starts[i - 1]!, 1) * 0.5), 1);
      const from = starts[i]! - handover * 0.75;
      if (at < from) return i - 1;
      if (at <= from + handover) return i - 1 + smoother((at - from) / handover);
    }
    return starts.length - 1;
  }

  private endOf(entry: number): number {
    const line = this.entries[entry]!;
    return line.words.at(-1)?.endMs ?? line.sungUntilMs ?? this.entries.slice(entry + 1).find((l) => l)?.timeMs ?? line.timeMs + CROSSFADE_MS * 4;
  }

  private sung(c: Ctx, row: Row, at: number, active: number): void {
    const line = this.entries[row.entry]!;
    const words = this.words[row.entry]!;
    const alpha = falloffAt(Math.abs(this.rank[row.entry]! - active));
    const start = words[0]?.startMs ?? line.timeMs;
    const end = this.endOf(row.entry);
    const lead = clamp01(1 - (start - at) / CROSSFADE_MS);
    const after = smoother((at - end) / CROSSFADE_MS);
    use(c, row.ink);
    if (!words.length || JOINED.test(line.text)) {
      // Nothing says when each word is sung: the line fades in as it starts and out when it ends.
      const lit = UNSUNG + (1 - UNSUNG) * (at < start ? smoother(lead) : 1 - after);
      c.globalAlpha = alpha * lit;
      if (lit > 0.6) this.glow(c, row.ink.size, lit - 0.6);
      c.fillText(row.text, row.x, row.baseline);
      c.shadowBlur = 0;
      c.shadowColor = 'transparent';
      return;
    }
    // The coming line brightens ahead of the voice.
    c.globalAlpha = alpha * (UNSUNG + (1 - UNSUNG) * 0.45 * smoother(at < start ? lead : 1));
    this.pieces(c, row, words, at);
    const letters = Math.min(Math.max(revealed(words, at) - row.start, 0), row.text.length);
    if (letters <= 0 || after >= 0.999) return;
    c.globalAlpha = alpha * (1 - after);
    const whole = Math.trunc(letters);
    const to = c.measureText(row.text.slice(0, whole)).width;
    const next = c.measureText(row.text.slice(0, Math.min(whole + 1, row.text.length))).width;
    const lit = to + (next - to) * (letters - whole);
    const edge = row.x + lit;
    const light = c.createLinearGradient(edge, 0, edge + Math.max(Math.min(row.ink.size * FEATHER, lit), 0.5), 0);
    light.addColorStop(0, INK);
    light.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = light;
    this.pieces(c, row, words, at);
  }

  private glow(c: Ctx, size: number, strength: number): void {
    c.shadowColor = `rgba(255,255,255,${strength})`;
    c.shadowBlur = size * GLOW * 1.2;
  }

  /** The row's text, each word at the height it has while it is sung. */
  private pieces(c: Ctx, row: Row, words: readonly Sung[], at: number): void {
    const lifts = words.map((w) => {
      const rising = clamp01((at - w.startMs) / Math.min(Math.max(w.endMs - w.startMs, RISE_MIN_MS), RISE_MS));
      return liftHeight(w.endMs - w.startMs) * smooth(Math.min(rising, clamp01(1 - (at - w.endMs) / RISE_MS)));
    });
    if (lifts.every((lift) => lift < 0.001)) {
      c.fillText(row.text, row.x, row.baseline);
      return;
    }
    const put = (from: number, to: number, lift: number) => {
      if (to > from) c.fillText(row.text.slice(from, to), row.x + c.measureText(row.text.slice(0, from)).width, row.baseline - lift * row.ink.size * RISE);
    };
    let cursor = 0;
    words.forEach((w, i) => {
      const from = Math.max(w.from - row.start, 0);
      const to = Math.min(w.to - row.start, row.text.length);
      if (to <= from || lifts[i]! < 0.001) return;
      put(cursor, from, 0);
      put(from, to, lifts[i]!);
      cursor = to;
    });
    put(cursor, row.text.length, 0);
  }

  /** Three dots lighting in turn over the lines that were skipped. */
  private dots(c: Ctx, row: Row, at: number): void {
    const start = this.entries[row.entry - 1] ? this.endOf(row.entry - 1) : 0;
    const end = this.entries[row.entry + 1]?.timeMs ?? start;
    const through = end > start ? clamp01((at - start) / (end - start)) : 0;
    const { size } = row.ink;
    const radius = (size * 0.38) / 2;
    c.fillStyle = INK;
    for (let dot = 0; dot < 3; dot++) {
      const lit = clamp01(through * 3 - (row.rtl ? 2 - dot : dot)) * (at >= end ? 1 - smoother((at - end) / CROSSFADE_MS) : 1);
      c.globalAlpha = 0.25 + 0.75 * lit;
      c.beginPath();
      c.arc(row.x + radius + dot * size * 0.54, row.baseline - size * 0.195, radius * (0.88 + 0.12 * lit), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  }
}
