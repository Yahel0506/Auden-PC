// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';
import { drawMixScene, mixColour, mixCoverPeriodMs, mixEyebrow } from './mixCovers';
import { GENERATED_KINDS, GeneratedKind, topPickImages, type TopPick } from './topPicks';

/** A 2D context that takes every call and measures text at half its size a letter. */
function context(): CanvasRenderingContext2D {
  const gradient = { addColorStop: vi.fn() };
  const state: Record<string, unknown> = { font: '' };
  return new Proxy(state, {
    get: (own, key: string) => {
      if (key in own) return own[key];
      if (key === 'measureText') return (words: string) => ({ width: words.length * 0.5 * Number(/(\d+(\.\d+)?)px/.exec(String(own.font))?.[1]) });
      if (/^create\w+Gradient$/.test(key)) return () => gradient;
      return () => undefined;
    },
    set: (own, key: string, value) => ((own[key] = value), true),
  }) as unknown as CanvasRenderingContext2D;
}

const images = Array.from({ length: 12 }, (_, i) => `art${i}`);
const lensOf = (kind: GeneratedKind, phase: number, page = false, label = 'Name', pics = images) =>
  drawMixScene(context(), 720, page ? 720 : 960, { kind, images: pics, label, page }, new Map(), phase, 'sans-serif');

describe('the covers', () => {
  it('last as long as the phone films them, and only the year holds still', () => {
    expect(GENERATED_KINDS.map((k) => mixCoverPeriodMs(k))).toEqual([40_000, 70_000, 12_600, 30_000, 30_000, 22_000, 30_000, 0]);
  });

  it('close their loop: the glass ends where it began', () => {
    for (const kind of GENERATED_KINDS) {
      const start = lensOf(kind, 0);
      const end = lensOf(kind, 1 - 1e-9);
      for (const side of ['x', 'y', 'w', 'h'] as const) expect(end[side], `${kind} ${side}`).toBeCloseTo(start[side], 2);
    }
  });

  it('keep the likes frame on the ninth sleeve at the start and on the first once it has landed', () => {
    const side = Math.min(720 * 0.8, 960 * 0.57);
    const tile = (side - side * 0.05) / 3;
    const left = (720 - side) / 2;
    const start = lensOf(GeneratedKind.LIKES_MIX, 0);
    expect(start.x + start.w / 2).toBeCloseTo(left + side - tile / 2, 3);
    const landed = lensOf(GeneratedKind.LIKES_MIX, 0.9 / 9);
    expect(landed.x + landed.w / 2).toBeCloseTo(left + tile / 2, 3);
    expect(landed.w).toBeCloseTo(tile * 1.16, 3);
  });

  it('fit a long name inside the glass', () => {
    const lens = lensOf(GeneratedKind.DEEP_CUTS, 0, false, 'A very long name for an artist indeed');
    expect(lens.w).toBeLessThanOrEqual(720 * (370 / 400) + 0.01);
  });

  it('fall back to the magnifier when a because list has too few sleeves', () => {
    expect(lensOf(GeneratedKind.BECAUSE_YOU_LIKE, 0, false, '', ['a', 'b'])).toEqual(lensOf(GeneratedKind.REDISCOVER, 0, false, '', ['a', 'b']));
  });
});

describe('colours', () => {
  it('mix in Oklab and keep the ends', () => {
    expect(mixColour(0x123456, 0xffffff, 0)).toBe(0x123456);
    expect(mixColour(0x123456, 0xffffff, 1)).toBe(0xffffff);
  });
  it('give each list its own eyebrow, and a genre its mood', () => {
    expect(new Set(GENERATED_KINDS.map((k) => mixEyebrow(k, 'Rock'))).size).toBe(GENERATED_KINDS.length);
    expect(mixEyebrow(GeneratedKind.GENRE_MIX, 'Indie Rock')).not.toBe(mixEyebrow(GeneratedKind.GENRE_MIX, 'Jazz'));
  });
});

describe('topPickImages', () => {
  const songs = Array.from({ length: 15 }, (_, i) => ({ videoId: `v${i}`, thumbnail: `https://i.ytimg.com/${i}.jpg` }) as Track);
  const pick = (kind: GeneratedKind, lead?: string[]): TopPick => ({ kind, day: '2026-12-23', title: '', subtitle: '', songs, ...(lead ? { lead } : {}) });
  it('takes as many as the phone gives each kind, the cover\'s own first', () => {
    expect(topPickImages(pick(GeneratedKind.LIKES_MIX))).toHaveLength(12);
    expect(topPickImages(pick(GeneratedKind.IN_LOOP))).toHaveLength(4);
    expect(topPickImages(pick(GeneratedKind.BECAUSE_YOU_LIKE, ['seed']))).toHaveLength(7);
    expect(topPickImages(pick(GeneratedKind.GENRE_MIX, ['a', 'b', 'c']))).toEqual(['a', 'b', 'c', 'https://i.ytimg.com/0.jpg']);
    expect(topPickImages(pick(GeneratedKind.DEEP_CUTS, ['face']))[0]).toBe('face');
  });
  it('asks YouTube for the sleeve at the cover\'s size', () => {
    const small = { ...pick(GeneratedKind.IN_LOOP), songs: [{ videoId: 'x', thumbnail: 'https://lh3.googleusercontent.com/abc=w60-h60-l90-rj' } as Track] };
    expect(topPickImages(small)).toEqual(['https://lh3.googleusercontent.com/abc=w544-h544-l90-rj']);
  });
});
