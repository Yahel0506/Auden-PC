// The lyrics card (LyricsShare.kt and LyricsShareCard.kt of the phone): the picked lines over the song's sleeve, as a PNG.

/** How much picked text one card holds; past it the line is not added. */
export const SHARE_CARD_CHAR_BUDGET = 250;
export const fitsOnCard = (taken: number, text: string): boolean => taken + text.length <= SHARE_CARD_CHAR_BUDGET;

/** The picked lines in song order, with a gap marker (null) where lines were skipped. */
export function passage(lines: string[], picked: ReadonlySet<number>): (string | null)[] {
  const out: (string | null)[] = [];
  let last = -1;
  for (const i of [...picked].sort((a, b) => a - b)) {
    if (last >= 0 && lines.slice(last + 1, i).some((l) => l.trim())) out.push(null);
    out.push(lines[i]!);
    last = i;
  }
  return out;
}

export const CARD_W = 1080;
const MAX_H = 1920;
const MARGIN = 72;
const BODY_W = CARD_W - MARGIN * 2;
const HEADER = 190;
const THUMB = 160;
const FOOTER_PAD = 96;
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
/** Type sizes, largest first; the first whose passage fits the tallest card wins. */
const LADDER = [76, 68, 60, 52, 46, 40];

/** Words onto rows no wider than the body; a word longer than a row is broken. */
export function wrap(text: string, width: (s: string) => number, max: number): string[] {
  const rows: string[] = [];
  let row = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    const joined = row ? `${row} ${word}` : word;
    if (width(joined) <= max) {
      row = joined;
      continue;
    }
    if (row) rows.push(row);
    while (word.length > 1 && width(word) > max) {
      let cut = word.length - 1;
      while (cut > 1 && width(word.slice(0, cut)) > max) cut--;
      rows.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    row = word;
  }
  if (row) rows.push(row);
  return rows;
}

function ellipsised(c: CanvasRenderingContext2D, text: string, max: number): string {
  if (c.measureText(text).width <= max) return text;
  let end = text.length;
  while (end > 0 && c.measureText(`${text.slice(0, end)}…`).width > max) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/** The dark veil over the blurred sleeve: strong enough that white type reads even over a white sleeve (about 5:1 at worst). */
export const VEIL = 0.58;
export function drawVeil(c: CanvasRenderingContext2D, width: number, height: number): void {
  c.fillStyle = `rgba(0,0,0,${VEIL})`;
  c.fillRect(0, 0, width, height);
}

export interface ShareCard {
  lines: (string | null)[];
  title: string;
  artist: string;
  /** The sleeve, already loaded without tainting the canvas; null draws a plain square. */
  art: CanvasImageSource | null;
  /** In the story video, the passage entry being sung: the others are dimmed. */
  lit?: number;
}

export function drawCard(canvas: HTMLCanvasElement, card: ShareCard): void {
  const c = canvas.getContext('2d');
  if (!c) return;
  let size = LADDER[0]!;
  let rows: (string | null)[] = [];
  let owners: number[] = [];
  let lead = 0;
  let body = 0;
  for (size of LADDER) {
    c.font = `700 ${size}px ${FONT}`;
    lead = size * 1.22;
    rows = [];
    owners = [];
    card.lines.forEach((l, i) => {
      const own = [...(i ? [''] : []), ...(l === null ? [null] : wrap(l, (s) => c.measureText(s).width, BODY_W))];
      rows.push(...own);
      owners.push(...own.map(() => i));
    });
    body = rows.reduce((h, r) => h + (r === '' ? size * 0.35 : lead), 0);
    if (HEADER + body + 40 + THUMB + FOOTER_PAD <= MAX_H) break;
  }
  const height = Math.round(HEADER + body + 40 + THUMB + FOOTER_PAD);
  canvas.width = CARD_W;
  canvas.height = height;

  // The backdrop: the sleeve blurred far past recognition and darkened, so white type reads on any of them.
  c.fillStyle = '#17171a';
  c.fillRect(0, 0, CARD_W, height);
  if (card.art) {
    const side = Math.max(CARD_W, height) * 1.3;
    c.filter = 'blur(90px) saturate(1.6)';
    c.drawImage(card.art, (CARD_W - side) / 2, (height - side) / 2, side, side);
    c.filter = 'none';
    drawVeil(c, CARD_W, height);
  }

  c.textBaseline = 'alphabetic';
  c.textAlign = 'right';
  c.font = `700 46px ${FONT}`;
  c.fillStyle = 'rgba(255,255,255,0.9)';
  c.fillText('Auden', CARD_W - MARGIN, 132);
  c.textAlign = 'left';

  c.font = `700 ${size}px ${FONT}`;
  let y = HEADER;
  for (const [at, row] of rows.entries()) {
    if (row === '') {
      y += size * 0.35;
      continue;
    }
    if (row === null) {
      // The skipped lines, as the phone marks them: a small, dim "(...)", not a lyric.
      c.font = `400 ${size * 0.65}px ${FONT}`;
      c.fillStyle = 'rgba(255,255,255,0.4)';
      c.fillText('(...)', MARGIN, y + size);
      c.font = `700 ${size}px ${FONT}`;
    } else {
      c.fillStyle = card.lit === undefined || owners[at] === card.lit ? '#fff' : 'rgba(255,255,255,0.35)';
      c.fillText(row, MARGIN, y + size);
    }
    y += lead;
  }

  const top = height - FOOTER_PAD - THUMB;
  c.save();
  c.beginPath();
  c.roundRect(MARGIN, top, THUMB, THUMB, 24);
  c.clip();
  if (card.art) c.drawImage(card.art, MARGIN, top, THUMB, THUMB);
  else {
    c.fillStyle = 'rgba(255,255,255,0.14)';
    c.fillRect(MARGIN, top, THUMB, THUMB);
  }
  c.restore();
  const x = MARGIN + THUMB + 34;
  const room = CARD_W - MARGIN - x;
  c.fillStyle = '#fff';
  c.font = `700 50px ${FONT}`;
  c.fillText(ellipsised(c, card.title, room), x, top + 74);
  c.fillStyle = 'rgba(255,255,255,0.78)';
  c.font = `400 42px ${FONT}`;
  c.fillText(ellipsised(c, card.artist, room), x, top + 132);
}

/** The sleeve as an image the canvas may still be read after; null when the host will not allow that. */
export async function loadArt(url: string): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(url);
    return res.ok ? await createImageBitmap(await res.blob()) : null;
  } catch {
    return null;
  }
}
