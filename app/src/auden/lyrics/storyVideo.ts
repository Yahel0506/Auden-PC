// The lyrics card as a video for a story (LyricsShareVideo.kt of the phone): the card over the blurred sleeve, each line lit
// as it is sung. Silent, as the phone's is when the song's audio cannot be had; recorded as it plays, so it takes its length.

import { drawCard, type ShareCard } from './share';

export const STORY_W = 1080;
export const STORY_H = 1920;
const MIN_LENGTH_MS = 10_000;
const MAX_MS = 180_000;
const MIN_LINE_MS = 300;
/** A last line with no line after it is held this long. */
const LAST_LINE_MS = 4_000;

export interface Window {
  /** The line's place in the song. */
  line: number;
  fromMs: number;
  toMs: number;
}

/** When each picked line is lit, the sung stretches laid end to end. Null when the lyrics carry no timing. */
export function shareTimeline(starts: number[], picked: ReadonlySet<number>, ends: (number | null)[] = []): { windows: Window[]; durationMs: number } | null {
  if (!starts.some((t) => t > 0)) return null;
  const windows: Window[] = [];
  let cursor = 0;
  for (const line of [...picked].sort((a, b) => a - b)) {
    const start = starts[line]!;
    const end = ends[line] ?? starts[line + 1] ?? start + LAST_LINE_MS;
    const length = Math.min(end - start, MAX_MS - cursor);
    if (length < MIN_LINE_MS) continue;
    windows.push({ line, fromMs: cursor, toMs: cursor + length });
    cursor += length;
  }
  return windows.length ? { windows, durationMs: cursor } : null;
}

export const videoType = (supported: (type: string) => boolean): string | null =>
  ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(supported) ?? null;

function drawFrame(frame: CanvasRenderingContext2D, card: HTMLCanvasElement, art: CanvasImageSource | null, drift: number): void {
  frame.fillStyle = '#17171a';
  frame.fillRect(0, 0, STORY_W, STORY_H);
  if (art) {
    // The sleeve, far past recognition and slowly drifting, as the player's backdrop.
    const side = STORY_H * (1.3 + 0.12 * drift);
    frame.filter = 'blur(90px) saturate(1.6)';
    frame.drawImage(art, (STORY_W - side) / 2, (STORY_H - side) / 2, side, side);
    frame.filter = 'none';
    frame.fillStyle = 'rgba(0,0,0,0.35)';
    frame.fillRect(0, 0, STORY_W, STORY_H);
  }
  const scale = Math.min((STORY_W - 80) / card.width, (STORY_H - 160) / card.height);
  const w = card.width * scale;
  const h = card.height * scale;
  frame.save();
  frame.beginPath();
  frame.roundRect((STORY_W - w) / 2, (STORY_H - h) / 2, w, h, 40);
  frame.clip();
  frame.drawImage(card, (STORY_W - w) / 2, (STORY_H - h) / 2, w, h);
  frame.restore();
}

/** Records the story; [lineAt] maps a song line to its place in the card's passage. */
export async function recordStory(
  card: ShareCard,
  timeline: ReturnType<typeof shareTimeline>,
  lineAt: (line: number) => number,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<{ blob: Blob; extension: 'mp4' | 'webm' } | null> {
  const type = typeof MediaRecorder === 'undefined' ? null : videoType((t) => MediaRecorder.isTypeSupported(t));
  const stage = document.createElement('canvas');
  stage.width = STORY_W;
  stage.height = STORY_H;
  const frame = stage.getContext('2d');
  if (!type || !frame) return null;
  const inner = document.createElement('canvas');
  const length = timeline?.durationMs ?? MIN_LENGTH_MS;
  let lit: number | undefined;
  const paint = (at: number) => {
    const sung = timeline?.windows.find((w) => at >= w.fromMs && at < w.toMs);
    const next = sung ? lineAt(sung.line) : lit;
    if (next !== lit || !inner.width) {
      lit = next;
      drawCard(inner, { ...card, lit });
    }
    drawFrame(frame, inner, card.art, at / length);
  };
  paint(0);
  const chunks: Blob[] = [];
  const stream = stage.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((done) => (recorder.onstop = () => done()));
  recorder.start(1000);
  const from = performance.now();
  // A timer, not animation frames: those stop when the window is hidden and the video would freeze with them.
  await new Promise<void>((done) => {
    const tick = setInterval(() => {
      const at = performance.now() - from;
      if (at >= length || signal.aborted) {
        clearInterval(tick);
        done();
        return;
      }
      paint(at);
      onProgress(at / length);
    }, 1000 / 30);
  });
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  if (signal.aborted || !chunks.length) return null;
  return { blob: new Blob(chunks, { type }), extension: type.startsWith('video/mp4') ? 'mp4' : 'webm' };
}
