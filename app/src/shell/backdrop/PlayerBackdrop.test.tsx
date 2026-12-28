// @vitest-environment happy-dom
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const frames = { continuation: [] as { panel: number; seam: number; flow: { phase: number } | null }[], blobs: [] as { drift: number }[] };
vi.mock('./backdropRenderer', async (original) => {
  const canvas = document.createElement('canvas');
  const renderer = {
    canvas,
    flows: true,
    resize: () => {},
    continuation: (f: never) => frames.continuation.push(f),
    blobs: (f: never) => frames.blobs.push(f),
    dispose: () => {},
  };
  return { ...(await original<object>()), backdropRenderer: () => renderer };
});
const { PlayerBackdrop } = await import('./PlayerBackdrop');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  frames.continuation = [];
  frames.blobs = [];
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const artwork = createRef<HTMLDivElement>();
const show = (props: Partial<Parameters<typeof PlayerBackdrop>[0]>) =>
  act(() => root.render(<PlayerBackdrop theme="continuation" motion="animated" artworkUrl={null} trackKey="a" playing active panels={false} artwork={artwork} {...props} />));
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('Continuation', () => {
  it('flows about thirty times a second while the music plays', () => {
    show({});
    pass(300);
    frames.continuation = [];
    pass(1000);
    expect(frames.continuation.length).toBeGreaterThanOrEqual(25);
    expect(frames.continuation.length).toBeLessThanOrEqual(35);
    expect(frames.continuation.at(-1)!.flow!.phase).toBeGreaterThan(0);
  });

  it.each([{ motion: 'static' as const }, { playing: false }, { active: false }])('draws nothing more at rest: %o', (props) => {
    show(props);
    pass(300);
    frames.continuation = [];
    pass(1000);
    expect(frames.continuation).toHaveLength(0);
  });

  it('goes over to the lyrics and back', () => {
    show({ motion: 'static' });
    show({ motion: 'static', panels: true });
    pass(200);
    const mid = frames.continuation.at(-1)!.panel;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    pass(600);
    expect(frames.continuation.at(-1)).toMatchObject({ panel: 1, seam: 0 });
    show({ motion: 'static' });
    pass(800);
    expect(frames.continuation.at(-1)!.panel).toBe(0);
  });
});

describe('the classic mesh', () => {
  it('drifts when a song starts, then rests', () => {
    show({ theme: 'colors' });
    pass(9000);
    const drift = frames.blobs.at(-1)!.drift;
    expect(drift).toBeCloseTo(Math.PI * 0.45, 5);
    frames.blobs = [];
    pass(1000);
    expect(frames.blobs).toHaveLength(0);
    show({ theme: 'colors', trackKey: 'b' });
    pass(9000);
    expect(frames.blobs.at(-1)!.drift).toBeCloseTo(Math.PI * 0.9, 5);
  });
});
