/**
 * A recording stand-in for a canvas, its 2D context and Path2D, for the tests of the cover's drawings. Every method call
 * and property write is logged as text, so a drawing can be checked for what it does, and save/restore are counted, so
 * it can be checked for leaving the context as it found it. Not used by the app.
 */
import type { Ctx2D } from './surface';

const fmt = (a: unknown): string => {
  if (typeof a === 'number') return Number.isInteger(a) ? String(a) : a.toFixed(2);
  if (typeof a === 'object' && a !== null) return 'obj';
  return String(a);
};

/** A context that records into [log]; reading a property it has not been given returns a function, as any method would. */
function recordingCtx(log: string[]): Ctx2D {
  const props = new Map<string, unknown>();
  const gradient = () => ({
    addColorStop: (offset: number, color: string) => log.push(`stop(${offset.toFixed(2)},${color})`),
  });
  const handler: ProxyHandler<object> = {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      if (props.has(prop)) return props.get(prop);
      if (prop === 'measureText') {
        return (s: string) => {
          log.push(`measure(${s})`);
          return { width: s.length * 10 };
        };
      }
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return (...args: number[]) => {
          log.push(`${prop}(${args.map(fmt).join(',')})`);
          return gradient();
        };
      }
      return (...args: unknown[]) => {
        log.push(`${prop}(${args.map(fmt).join(',')})`);
        return undefined;
      };
    },
    set(_target, prop, value) {
      log.push(`${String(prop)}=${fmt(value)}`);
      props.set(String(prop), value);
      return true;
    },
  };
  return new Proxy({}, handler) as unknown as Ctx2D;
}

/** A surface whose context records into the log it was made with. */
export class RecordingCanvas {
  readonly ctx: Ctx2D;

  constructor(readonly width: number, readonly height: number, log: string[]) {
    log.push(`surface ${width}x${height}`);
    this.ctx = recordingCtx(log);
  }

  getContext(): Ctx2D {
    return this.ctx;
  }
}

/** Path2D that takes its calls and records nothing: a path's shape is not what the tests check. */
export function InertPath2D(this: unknown): object {
  return new Proxy({}, { get: () => () => undefined });
}

/**
 * Installs the recording globals (OffscreenCanvas and Path2D) and returns the log they write into. Call [restore] when
 * done.
 */
export function installRecording(): { log: string[]; canvas: (w: number, h: number) => RecordingCanvas; restore: () => void } {
  const log: string[] = [];
  const g = globalThis as unknown as Record<string, unknown>;
  const saved = { OffscreenCanvas: g.OffscreenCanvas, Path2D: g.Path2D };
  g.OffscreenCanvas = class {
    readonly ctx: RecordingCanvas;
    constructor(w: number, h: number) {
      this.ctx = new RecordingCanvas(w, h, log);
    }
    getContext() {
      return this.ctx.getContext();
    }
    get width() {
      return this.ctx.width;
    }
    get height() {
      return this.ctx.height;
    }
  };
  g.Path2D = InertPath2D;
  return {
    log,
    canvas: (w, h) => new RecordingCanvas(w, h, log),
    restore: () => {
      g.OffscreenCanvas = saved.OffscreenCanvas;
      g.Path2D = saved.Path2D;
    },
  };
}

/** The painting calls in [log] (fills, strokes and text). */
export const paints = (log: readonly string[]): string[] => log.filter((l) => /^(fill|stroke|fillText|strokeText)\(/.test(l));

/** Whether every save in [log] has its restore, and none is restored before it is saved. */
export function balanced(log: readonly string[]): boolean {
  let depth = 0;
  for (const line of log) {
    if (line === 'save()') depth++;
    else if (line === 'restore()') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}
