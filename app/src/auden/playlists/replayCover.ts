import type { Rgb } from '@/lib/meshPalette';
import { artUrlForKey, fetchBitmap, mosaicHash } from './covers';
import { REPLAY_TAG, playlistArtKey, writePlaylistArt } from './store';

/**
 * The cover of the playlist a Replay is kept as (Android GeneratedCovers.kt, Layout.REPLAY): the banner it is kept from,
 * square — the warm gradient tinted by the top artist's photograph, "Auden Stats", the year (or ∞) huge, and the period and
 * the top artists under it. Drawn once, as a picture, and stored as the playlist's own cover.
 */
export interface ReplayCover {
  /** "Auden Stats", in the listener's language. */
  word: string;
  /** The year, or ∞ for all time. */
  big: string;
  /** The stretch, when it is not the year itself. */
  period: string | null;
  artists: string;
  /** The top artist's photograph. */
  photo: string | null;
}

const SIDE = 900;
const BASE: readonly Rgb[] = [[0xff, 0xc1, 0x07], [0xff, 0xa0, 0x00], [0xff, 0x3d, 0x2e], [0xb0, 0x4a, 0x12]];
const STOPS = [0, 0.4, 0.62, 1] as const;
const TINT = 0.65;

/** The gradient's four colours: the phone's own, taken most of the way to the photograph's when there is one. */
export const replayGradient = (tones: readonly Rgb[] | null): Rgb[] =>
  BASE.map((base, i) => (tones ? (base.map((v, c) => Math.trunc(v + (tones[i]![c]! - v) * TINT)) as Rgb) : base));

/** The artists in one line, or in two cut at the first comma from the middle on, when [fits] says one is too long. */
export function artistLines(artists: string, fits: (line: string) => boolean): string[] {
  if (fits(artists)) return [artists];
  const middle = artists.indexOf(', ', Math.floor(artists.length / 2));
  const cut = middle > 0 ? middle : artists.lastIndexOf(', ');
  return cut > 0 ? [artists.slice(0, cut + 1), artists.slice(cut + 2)] : [artists];
}

/** The photograph's colour at the middle of each quarter: what the phone's 2x2 reduction of it reads. */
function tonesOf(photo: ImageBitmap): Rgb[] | null {
  const canvas = new OffscreenCanvas(photo.width, photo.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(photo, 0, 0);
  return [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([x, y]) => {
    const { data } = ctx.getImageData(Math.floor(photo.width * x!), Math.floor(photo.height * y!), 1, 1);
    return [data[0]!, data[1]!, data[2]!];
  });
}

export async function drawReplayCover(cover: ReplayCover): Promise<{ bytes: ArrayBuffer; mime: string } | null> {
  const photo = cover.photo ? await fetchBitmap(cover.photo).catch(() => null) : null;
  const canvas = new OffscreenCanvas(SIDE, SIDE);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const s = SIDE;
  const colours = replayGradient(photo && tonesOf(photo));
  photo?.close();
  const fill = ctx.createLinearGradient(0, 0, 0, s);
  colours.forEach((c, i) => fill.addColorStop(STOPS[i]!, `rgb(${c.join(',')})`));
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, s, s);

  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const font = (size: number, weight: number) => (ctx.font = `${weight} ${size}px ${family}`);
  await document.fonts?.load(`800 40px ${family}`, cover.big).catch(() => undefined);
  ctx.fillStyle = '#fff';
  const text = (line: string, x: number, baseline: number, size: number, weight: number, fit: number | null, align: CanvasTextAlign) => {
    font(size, weight);
    const width = ctx.measureText(line).width;
    if (fit !== null && width > fit) font((size * fit) / width, weight);
    ctx.textAlign = align;
    ctx.fillText(line, x, baseline);
  };
  text(cover.word, s * 0.075, s * 0.16, s * 0.115, 800, null, 'left');
  text(cover.big, s / 2, s * 0.6, s * 0.33, 800, s * 0.88, 'center');
  font(s * 0.046, 400);
  const lines = artistLines(cover.artists, (line) => ctx.measureText(line).width <= s * 0.86);
  let y = s * 0.93 - (lines.length - 1) * s * 0.058;
  if (cover.period) text(cover.period, s / 2, y - s * 0.075, s * 0.05, 700, s * 0.86, 'center');
  for (const line of lines) {
    text(line, s / 2, y, s * 0.046, 400, s * 0.86, 'center');
    y += s * 0.058;
  }
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  return { bytes: await blob.arrayBuffer(), mime: 'image/jpeg' };
}

/** Gives the playlist its Replay cover; false when it could not be drawn or the listener has put their own. */
export async function wearReplayCover(playlistId: string, cover: ReplayCover, draw: typeof drawReplayCover = drawReplayCover): Promise<boolean> {
  const image = await draw(cover);
  if (!image) return false;
  const key = playlistArtKey(playlistId, `${REPLAY_TAG}${mosaicHash([cover.big, cover.period ?? '', cover.artists, cover.photo ?? ''])}`);
  return writePlaylistArt(playlistId, artUrlForKey(key), { key, ...image });
}
