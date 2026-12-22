// The lyrics card as a video for a story (LyricsShareVideo.kt of the phone): the card over the blurred sleeve, each line lit
// as it is sung, over the song's own stretches; silent, as the phone's is, when the audio cannot be had. Recorded as it plays.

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
  /** Where this stretch starts in the song's audio. */
  atMs: number;
}

/** When each picked line is lit, the sung stretches laid end to end. Null when the lyrics carry no timing. */
export function shareTimeline(starts: number[], picked: ReadonlySet<number>, ends: (number | null)[] = [], offsetMs = 0): { windows: Window[]; durationMs: number } | null {
  if (!starts.some((t) => t > 0)) return null;
  const windows: Window[] = [];
  let cursor = 0;
  for (const line of [...picked].sort((a, b) => a - b)) {
    const start = starts[line]!;
    const end = ends[line] ?? starts[line + 1] ?? start + LAST_LINE_MS;
    const length = Math.min(end - start, MAX_MS - cursor);
    if (length < MIN_LINE_MS) continue;
    // The listener's lyrics timing: a line at t is heard at t + offset.
    windows.push({ line, fromMs: cursor, toMs: cursor + length, atMs: Math.max(0, start + offsetMs) });
    cursor += length;
  }
  return windows.length ? { windows, durationMs: cursor } : null;
}

export const videoType = (supported: (type: string) => boolean, sound = false): string | null =>
  (sound ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'] : ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']).find(supported) ?? null;

/** The picked stretches of [bytes] as a track to record. It goes only into the recording, never to the speakers. */
async function soundtrack(bytes: ArrayBuffer, windows: Window[]) {
  const context = new AudioContext();
  try {
    const buffer = await context.decodeAudioData(bytes);
    const out = context.createMediaStreamDestination();
    await context.resume();
    return {
      tracks: out.stream.getAudioTracks(),
      play: () => {
        const from = context.currentTime;
        for (const w of windows) {
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.connect(out);
          source.start(from + w.fromMs / 1000, w.atMs / 1000, (w.toMs - w.fromMs) / 1000);
        }
      },
      close: () => void context.close(),
    };
  } catch {
    void context.close();
    return null;
  }
}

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
  audio: ArrayBuffer | null = null,
): Promise<{ blob: Blob; extension: 'mp4' | 'webm'; sound: boolean } | null> {
  const sound = audio && timeline ? await soundtrack(audio, timeline.windows) : null;
  const type = typeof MediaRecorder === 'undefined' ? null : videoType((t) => MediaRecorder.isTypeSupported(t), !!sound);
  const stage = document.createElement('canvas');
  stage.width = STORY_W;
  stage.height = STORY_H;
  const frame = stage.getContext('2d');
  if (!type || !frame) {
    sound?.close();
    return null;
  }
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
  sound?.tracks.forEach((t) => stream.addTrack(t));
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((done) => (recorder.onstop = () => done()));
  recorder.start(1000);
  sound?.play();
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
  sound?.close();
  if (signal.aborted || !chunks.length) return null;
  return { blob: new Blob(chunks, { type }), extension: type.startsWith('video/mp4') ? 'mp4' : 'webm', sound: !!sound };
}
