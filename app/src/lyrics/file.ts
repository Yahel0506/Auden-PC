import { line, withInstrumentalGaps, type LyricLine } from './model';
import { parseProvider, type Parsed } from './parse';

/**
 * A file with a song's words, whatever wrote it: TTML, LRC (plain, with word stamps, QQ's and NetEase's), SRT, WebVTT or
 * bare text. What it is is told from what it holds: a `.txt` with stamps is an LRC all the same.
 */

/** What the file dialog offers. */
export const LYRICS_ACCEPT = '.ttml,.lrc,.elrc,.srt,.vtt,.txt,.xml,.qrc,.yrc,.json,text/plain';
/** Far over any song's words: a file this big is something else. */
export const MAX_LYRICS_BYTES = 2_000_000;

/** The text of a file: by its mark, else UTF-8, else what Windows wrote before it. */
export function decodeText(bytes: ArrayBuffer): string {
  const b = new Uint8Array(bytes);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('windows-1252').decode(b);
  }
}

const CUE = /^\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const ms = (h: string | undefined, m: string, s: string, f: string): number => Number(h ?? 0) * 3_600_000 + Number(m) * 60_000 + Number(s) * 1000 + Number(f.padEnd(3, '0'));

/** SRT and WebVTT: each cue is a line, sung until it ends. */
function parseCues(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const block of text.split(/\r?\n\s*\r?\n/)) {
    const rows = block.split(/\r?\n/);
    const at = rows.findIndex((r) => CUE.test(r));
    if (at < 0) continue;
    const m = CUE.exec(rows[at]!)!;
    const words = rows.slice(at + 1).map((r) => r.replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim()).filter(Boolean).join(' ');
    if (words) out.push(line(ms(m[1], m[2]!, m[3]!, m[4]!), words, { sungUntilMs: ms(m[5], m[6]!, m[7]!, m[8]!) }));
  }
  return withInstrumentalGaps(out.sort((a, b) => a.timeMs - b.timeMs));
}

const HEADER = /^\s*\[(?:ti|ar|al|au|by|re|ve|length|offset|la|id|tool|#)\s*:[^\]]*\]\s*$/i;

/** The lines moved by [by] ms, none before the start. */
function moved(lines: LyricLine[], by: number): LyricLine[] {
  const to = (t: number) => Math.max(0, t + by);
  return lines.map((l) => ({
    ...l,
    timeMs: to(l.timeMs),
    sungUntilMs: l.sungUntilMs === null ? null : to(l.sungUntilMs),
    words: l.words.map((w) => ({ ...w, startMs: to(w.startMs), endMs: to(w.endMs), syllables: w.syllables.map((y) => ({ ...y, startMs: to(y.startMs), endMs: to(y.endMs) })) })),
    background: l.background ? moved([l.background], by)[0]! : l.background,
  }));
}

/** Null when there are no words in it. */
export function parseLyricsFile(raw: string): Parsed | null {
  const text = raw.replace(/^\uFEFF/, '');
  if (!text.trim() || text.includes('\0')) return null;
  if (CUE.test(text.split(/\r?\n/).find((r) => r.includes('-->')) ?? '')) {
    const lines = parseCues(text);
    return lines.length ? { lines, ttml: null } : null;
  }
  // "[01:02]" and "[1:02.5]": stamps with less in them than the usual ones.
  const stamped = text.replace(/\[(\d{1,3}):(\d{2})(?:[.:](\d))?\]/g, (_, m: string, s: string, tenth?: string) => `[${m.padStart(2, '0')}:${s}.${tenth ?? '0'}0]`);
  if (/^\s*[<{]/.test(stamped) || /\[\d{2,3}:\d{2}[.:]\d{2,3}\]/.test(stamped) || /^\[\d+,\d+\]/m.test(stamped)) {
    const parsed = parseProvider(stamped);
    if (parsed) {
      // The file's own shift: a positive one makes the words come sooner.
      const offset = Number(/^\s*\[offset\s*:\s*([+-]?\d+)\s*\]/im.exec(text)?.[1] ?? 0);
      return offset && !parsed.ttml ? { lines: moved(parsed.lines, -offset), ttml: null } : parsed;
    }
    if (/^\s*</.test(stamped)) return null;
  }
  const lines = text.split(/\r?\n/).filter((r) => !HEADER.test(r)).map((r) => r.trim()).filter(Boolean).map((r) => line(0, r));
  return lines.length ? { lines, ttml: null } : null;
}
