import { describe, expect, it } from 'vitest';
import { MAX_DATA } from '@bitchord/shared/auden-connect';
import { linkChannel, newCode, Opener, pairChannel, seal } from './crypto';
import { qrCode } from './qr';

/** Read back by ZXing with nothing to correct. */
const QR = `
#######...#.#..##.#######
#.....#.####...#..#.....#
#.###.#...#.#.#...#.###.#
#.###.#...##...#..#.###.#
#.###.#.##.#......#.###.#
#.....#..##....##.#.....#
#######.#.#.#.#.#.#######
...........####..........
#.#.#.#....####.#...#..#.
.#..##.###...######....##
#.#.#.#...###...#...#.###
.###.#.####..#......#....
.#...###.#.####.###....##
.....#.....########.....#
#.###.#..#.##....#.#.####
.##.##..#.#.####.##.#....
#.#.#.####.#..#.#####...#
........####...##...#.###
#######......#..#.#.#..##
#.....#..#.#....#...##...
#.###.#.###.#...######.##
#.###.#..#####..#..####..
#.###.#.##.##.##....#...#
#.....#..#..#######.##.#.
#######.#.##..#.##.#...##`;

describe('the QR', () => {
  it('is the one a reader reads', () => {
    expect('\n' + qrCode('auden://link/ABCD2345').map((r) => r.map((d) => (d ? '#' : '.')).join('')).join('\n')).toBe(QR);
  });
});

describe('what two linked devices say', () => {
  it('is found with the code alone, and nothing of the code is in the room', async () => {
    const code = newCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
    const [a, b] = [await pairChannel(code), await pairChannel(code)];
    expect(a.room).toBe(b.room);
    expect(a.room).toMatch(/^[0-9a-f]{32}$/);
    const [frame] = await seal({ k: 'pair', x: 'ñ♪' }, a.key);
    expect(await new Opener(b.key).take(frame!)).toEqual({ k: 'pair', x: 'ñ♪' });
  });

  it('keeps to the fixed derivations the phone has to match', async () => {
    expect((await linkChannel('ab'.repeat(32))).room).toMatchInlineSnapshot(`"a197b7445da658dd995c80578507d595"`);
    expect((await pairChannel('ABCD2345')).room).toMatchInlineSnapshot(`"e2b59bf8023cc9e5d8b1f7029dc1ba20"`);
  });

  it('goes in parts that fit, and comes back whole after a broken one', async () => {
    const { key } = await linkChannel('cd'.repeat(32));
    const big = { k: 'setup', file: Array.from({ length: 9000 }, () => crypto.randomUUID()) };
    const frames = await seal(big, key);
    expect(frames.length).toBeGreaterThan(2);
    expect(Math.max(...frames.map((f) => f.length))).toBeLessThanOrEqual(MAX_DATA);
    const seen: number[] = [];
    const opener = new Opener(key, (f) => seen.push(f));
    await opener.take(frames[0]!);
    let out = null;
    for (const f of frames) out = await opener.take(f);
    expect(out).toEqual(big);
    expect(seen.at(-1)).toBe(1);
    const other = new Opener((await linkChannel('ef'.repeat(32))).key);
    for (const f of frames) expect(await other.take(f)).toBeNull();
  });
});
