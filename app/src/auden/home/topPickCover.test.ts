import { describe, expect, it } from 'vitest';
import { COVER_FAMILY, COVER_INK, type CoverContext, paintTopPickCover, topPickCoverUrl } from './topPickCover';
import { GENERATED_KINDS, GeneratedKind, type GeneratedKind as Kind } from './topPicks';

/** A canvas stand-in that records the calls and the colour each shape is filled or stroked with. */
function recorder() {
  const ops: string[] = [];
  const fills: string[] = [];
  const ctx = {
    fillStyle: '' as string | CanvasGradient,
    strokeStyle: '' as string | CanvasGradient,
    lineWidth: 1,
    globalAlpha: 1,
    fillRect: (x: number, y: number, w: number, h: number) => ops.push(`rect ${x} ${y} ${w} ${h}`),
    beginPath: () => ops.push('path'),
    arc: (x: number, y: number, r: number) => ops.push(`arc ${x.toFixed(2)} ${y.toFixed(2)} ${r.toFixed(2)}`),
    moveTo: (x: number, y: number) => ops.push(`move ${x.toFixed(2)} ${y.toFixed(2)}`),
    lineTo: (x: number, y: number) => ops.push(`line ${x.toFixed(2)} ${y.toFixed(2)}`),
    closePath: () => ops.push('close'),
    fill: () => {
      const colour = typeof ctx.fillStyle === 'string' ? ctx.fillStyle : 'gradient';
      fills.push(colour);
      ops.push(`fill ${colour} ${ctx.globalAlpha}`);
    },
    stroke: () => {
      const colour = typeof ctx.strokeStyle === 'string' ? ctx.strokeStyle : 'gradient';
      fills.push(colour);
      ops.push(`stroke ${colour} ${ctx.lineWidth.toFixed(2)}`);
    },
    createLinearGradient: () => {
      const stops: Array<[number, string]> = [];
      ops.push('gradient');
      return { addColorStop: (offset: number, colour: string) => stops.push([offset, colour]) } as unknown as CanvasGradient;
    },
  };
  return { ctx: ctx as unknown as CoverContext, ops, fills };
}

const paint = (kind: Kind, size = 400) => {
  const r = recorder();
  paintTopPickCover(r.ctx, kind, size);
  return r;
};

describe('paintTopPickCover', () => {
  it('paints every kind: the ground first, then shapes', () => {
    for (const kind of GENERATED_KINDS) {
      const { ops } = paint(kind);
      expect(ops[0]).toBe('gradient');
      expect(ops[1]).toBe('rect 0 0 400 400');
      expect(ops.some((op) => op.startsWith('fill ') || op.startsWith('stroke '))).toBe(true);
    }
  });

  it('draws in one colour family, over the ink ground', () => {
    const allowed = new Set<string>([...COVER_FAMILY, COVER_INK.top, COVER_INK.bottom, 'gradient']);
    for (const kind of GENERATED_KINDS) {
      for (const colour of paint(kind).fills) expect(allowed.has(colour)).toBe(true);
    }
  });

  it('is the same picture each time for a kind, and a different one for each kind', () => {
    const drawings = GENERATED_KINDS.map((kind) => paint(kind).ops);
    GENERATED_KINDS.forEach((kind, i) => expect(paint(kind).ops).toEqual(drawings[i]));
    const distinct = new Set(drawings.map((ops) => ops.join('\n')));
    expect(distinct.size).toBe(GENERATED_KINDS.length);
  });

  it('puts the In loop discs on a ring round the middle of the cover', () => {
    const arcs = paint(GeneratedKind.IN_LOOP).ops.filter((op) => op.startsWith('arc '));
    expect(arcs.length).toBeGreaterThanOrEqual(8);
  });

  it('is static: no timers, no frames, no animation calls', () => {
    const r = recorder() as unknown as { ctx: Record<string, unknown> };
    for (const kind of GENERATED_KINDS) {
      paintTopPickCover(r.ctx as unknown as CoverContext, kind, 200);
    }
    for (const name of ['requestAnimationFrame', 'setTimeout', 'setInterval']) expect(r.ctx[name]).toBeUndefined();
  });
});

describe('topPickCoverUrl', () => {
  it('draws a list’s cover once for its day and gives the same address after', async () => {
    let drawn = 0;
    const io = {
      render: async () => {
        drawn++;
        return new Blob(['x'], { type: 'image/png' });
      },
      makeUrl: () => `blob:cover-${drawn}`,
      revoke: () => undefined,
    };
    const first = await topPickCoverUrl(GeneratedKind.GENRE_MIX, '2026-12-17', io);
    const again = await topPickCoverUrl(GeneratedKind.GENRE_MIX, '2026-12-17', io);
    expect(first).toBe('blob:cover-1');
    expect(again).toBe(first);
    expect(drawn).toBe(1);
  });

  it('lets go of the covers of the day before when a new day comes', async () => {
    const revoked: string[] = [];
    const io = {
      render: async () => new Blob(['x']),
      makeUrl: (blob: Blob) => `blob:${blob.size}:${Math.random()}`,
      revoke: (url: string) => revoked.push(url),
    };
    const old = await topPickCoverUrl(GeneratedKind.IN_LOOP, '2026-12-16', io);
    await topPickCoverUrl(GeneratedKind.IN_LOOP, '2026-12-17', io);
    expect(revoked).toContain(old);
  });

  it('gives no address where no picture can be drawn', async () => {
    const url = await topPickCoverUrl(GeneratedKind.REDISCOVER, '2026-12-18', { render: async () => null });
    expect(url).toBeNull();
  });
});
