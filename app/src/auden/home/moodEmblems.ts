/**
 * The phone's mood emblems (TopPicksShelf.kt: drawEmblem), drawn once at rest: the pose each emblem holds at the
 * phone's `stillPhase` (0, but 0.55 for Fitness and 0.6 for Work), computed with the same formulas. Path data in a
 * 100 x 100 box; the strokes are 2 px with round caps and joins, in the mood's own colour, on its flat background.
 */
export interface EmblemPart {
  d: string;
  /** The stroke's alpha, where the phone fades it. */
  opacity?: number;
  /** Filled (with [opacity]) instead of stroked. */
  fill?: boolean;
  /** A solid dot: filled at full colour and stroked not at all. */
  dot?: boolean;
  dash?: readonly [number, number];
  /** Drawn only inside this circle (cx, cy, r). */
  clipCircle?: readonly [number, number, number];
  transform?: string;
}

const TAU = Math.PI * 2;
const n = (v: number) => Math.round(v * 1000) / 1000;
const pt = (x: number, y: number) => `${n(x)} ${n(y)}`;
const wave = (phase: number, offset: number) => Math.sin(TAU * (phase + offset));
const edgeFade = (share: number) => Math.min(1, Math.max(0, share > 0.85 ? (1 - share) / 0.15 : share < 0.15 ? share / 0.15 : 1));
const poly = (points: readonly (readonly [number, number])[], close = false) =>
  points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${pt(x, y)}`).join(' ') + (close ? ' Z' : '');
const line = (x1: number, y1: number, x2: number, y2: number, opacity?: number): EmblemPart => ({
  d: `M ${pt(x1, y1)} L ${pt(x2, y2)}`,
  ...(opacity === undefined ? {} : { opacity }),
});
const circle = (cx: number, cy: number, r: number, opacity?: number): EmblemPart => ({
  d: `M ${pt(cx - r, cy)} A ${n(r)} ${n(r)} 0 1 0 ${pt(cx + r, cy)} A ${n(r)} ${n(r)} 0 1 0 ${pt(cx - r, cy)} Z`,
  ...(opacity === undefined ? {} : { opacity }),
});
const ellipse = (cx: number, cy: number, rx: number, ry: number, opacity?: number, transform?: string): EmblemPart => ({
  d: `M ${pt(cx - rx, cy)} A ${n(rx)} ${n(ry)} 0 1 0 ${pt(cx + rx, cy)} A ${n(rx)} ${n(ry)} 0 1 0 ${pt(cx - rx, cy)} Z`,
  ...(opacity === undefined ? {} : { opacity }),
  ...(transform ? { transform } : {}),
});
const rect = (x: number, y: number, w: number, h: number, rx = 0): EmblemPart => ({
  d: rx
    ? `M ${pt(x + rx, y)} L ${pt(x + w - rx, y)} Q ${pt(x + w, y)} ${pt(x + w, y + rx)} L ${pt(x + w, y + h - rx)} Q ${pt(x + w, y + h)} ${pt(x + w - rx, y + h)} L ${pt(x + rx, y + h)} Q ${pt(x, y + h)} ${pt(x, y + h - rx)} L ${pt(x, y + rx)} Q ${pt(x, y)} ${pt(x + rx, y)} Z`
    : `M ${pt(x, y)} L ${pt(x + w, y)} L ${pt(x + w, y + h)} L ${pt(x, y + h)} Z`,
});
/** An elliptical arc from [from] degrees, sweeping [by] degrees clockwise on screen, about (cx, cy). */
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, by: number): string => {
  const a = (from * Math.PI) / 180;
  const b = ((from + by) * Math.PI) / 180;
  return `M ${pt(cx + rx * Math.cos(a), cy + ry * Math.sin(a))} A ${n(rx)} ${n(ry)} 0 ${by > 180 ? 1 : 0} 1 ${pt(cx + rx * Math.cos(b), cy + ry * Math.sin(b))}`;
};
const fivePointStar = (cx: number, cy: number, r: number) =>
  poly(Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)] as const;
  }), true);
const sparkle = (cx: number, cy: number, r: number) =>
  `M ${pt(cx, cy - r)} Q ${pt(cx + r * 0.12, cy - r * 0.12)} ${pt(cx + r, cy)} Q ${pt(cx + r * 0.12, cy + r * 0.12)} ${pt(cx, cy + r)} Q ${pt(cx - r * 0.12, cy + r * 0.12)} ${pt(cx - r, cy)} Q ${pt(cx - r * 0.12, cy - r * 0.12)} ${pt(cx, cy - r)} Z`;
const HEART =
  'M 50 92 L 11.03 46.97 A 24 24 0 1 1 48.78 18 L 51.22 18 A 24 24 0 1 1 88.97 46.97 Z';

/** A disc with a bite out of its upper right, as the phone's crescent (disc minus bite, from the two circles' crossings). */
function crescent(cx: number, cy: number, r: number): string {
  const [bx, by, br] = [(cx + r * 0.5) * 100, (cy - r * 0.3) * 100, r * 0.88 * 100];
  const [dx, dy, dr] = [cx * 100, cy * 100, r * 100];
  const dist = Math.hypot(bx - dx, by - dy);
  const along = (dr * dr - br * br + dist * dist) / (2 * dist);
  const half = Math.acos(along / dr);
  const toward = Math.atan2(by - dy, bx - dx);
  const p1 = [dx + dr * Math.cos(toward + half), dy + dr * Math.sin(toward + half)] as const;
  const p2 = [dx + dr * Math.cos(toward - half), dy + dr * Math.sin(toward - half)] as const;
  return `M ${pt(...p1)} A ${n(dr)} ${n(dr)} 0 1 1 ${pt(...p2)} A ${n(br)} ${n(br)} 0 0 0 ${pt(...p1)} Z`;
}

/** The parts of a polyline between two distances along it (PathMeasure.getSegment). */
function polySegment(points: readonly (readonly [number, number])[], from: number, to: number): string {
  const out: (readonly [number, number])[] = [];
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!;
    const [x1, y1] = points[i]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const a = Math.max(from, walked);
    const b = Math.min(to, walked + len);
    if (b > a) {
      const at = (d: number) => [x0 + ((x1 - x0) * (d - walked)) / len, y0 + ((y1 - y0) * (d - walked)) / len] as const;
      if (!out.length) out.push(at(a));
      out.push(at(b));
    }
    walked += len;
  }
  return poly(out);
}

const BOLT = [[48.6, 12.3], [88.6, 12.3], [53.2, 50.9], [87.7, 50.9], [11.4, 89.5], [40.9, 61.4], [10.5, 61.4]] as const;
const FITNESS_TRACE = [[0, 55], [28, 55], [36, 42], [44, 76], [52, 18], [60, 84], [67, 55], [100, 55]] as const;

export function emblemPaths(mood: string): EmblemPart[] {
  switch (mood) {
    case 'energy':
      return [{ d: poly(BOLT, true) }];
    case 'relax':
      return [[17, 44, 18], [38, 68, 28], [66, 84, 36]].map(([cy, w, h], i) => {
        const sway = wave(0, i * 0.22);
        const cx = 50 + 1.5 * sway;
        return ellipse(cx, cy!, w! / 2, h! / 2, undefined, `rotate(${n(4 * sway)} ${n(cx)} ${cy})`);
      });
    case 'feeling_blue': {
      const points = Array.from({ length: 321 }, (_, k) => {
        const t = k / 320;
        const angle = Math.PI + t * 5.5 * TAU;
        return [50 + 38 * (1 - 0.72 * t) * Math.cos(angle), 10 + 78 * t + 7.5 * (1 - 0.55 * t) * Math.sin(angle)] as const;
      });
      return [{ d: poly(points) }];
    }
    case 'feel_good':
      return [{ d: 'M 50 6 Q 56 44 94 50 Q 56 56 50 94 Q 44 56 6 50 Q 44 44 50 6 Z' }];
    case 'focus':
      return [1, 2, 3, 4].map((i) => ({ share: i / 4 })).filter(({ share }) => edgeFade(share) > 0).map(({ share }) => circle(50, 50, 50 * share, edgeFade(share)));
    case 'heartbreak':
      return [{ d: HEART, dash: [7.5, 5.5] }];
    case 'love':
      return [{ d: HEART }];
    case 'after_hours':
      return [
        { d: crescent(0.42, 0.52, 0.34) },
        ...[[80, 22, 7], [86, 58, 5], [68, 82, 4]].map(([x, y, r], i) => ({
          d: sparkle(x!, y!, r!),
          opacity: n(0.25 + 0.75 * (0.5 + 0.5 * wave(0, i / 3))),
        })),
      ];
    case 'alone_time':
      return [1, 2, 3].map((i) => i / 4).map((share) => ellipse(50, 55, 50 * share, 50 * share * 0.42, edgeFade(share)));
    case 'chill':
      return [0.32, 0.5, 0.68].map((y, row) => ({
        d: poly(Array.from({ length: 81 }, (_, k) => {
          const u = k / 80;
          return [u * 100, (y + 0.05 * Math.sin(TAU * (u / 0.33 - row * 0.15))) * 100] as const;
        })),
      }));
    case 'commuting':
      return [
        line(6, 95, 44, 14),
        line(94, 95, 56, 14),
        line(15, 14, 85, 14),
        ...[1, 2, 3, 4].map((k) => {
          const u = k / 5;
          const y0 = 0.18 + 0.77 * u * u;
          const y1 = Math.min(y0 + 0.02 + 0.08 * u, 0.95);
          return line(50, y0 * 100, 50, y1 * 100, edgeFade(u));
        }),
      ];
    case 'eating_cooking':
      return [
        { d: 'M 88 60 A 38 35 0 0 1 12 60' },
        line(5, 60, 95, 60),
        ...[0.36, 0.5, 0.64].flatMap((x, i) => {
          const rise = (i / 3) % 1;
          const alpha = Math.sin(Math.PI * rise);
          if (alpha <= 0.0001) return [];
          const points = Array.from({ length: 31 }, (_, k) => {
            const u = k / 30;
            return [(x + 0.035 * Math.sin(TAU * (u * 1.2 + rise))) * 100, (0.5 - 0.3 * u - 0.1 * rise) * 100] as const;
          });
          return [{ d: poly(points), opacity: n(alpha) }];
        }),
      ];
    case 'evening':
      return [
        { d: `M ${pt(50 + Math.sqrt(26 * 26 - 4), 62)} A 26 26 0 1 0 ${pt(50 - Math.sqrt(26 * 26 - 4), 62)}` },
        line(4, 62, 96, 62),
        line(20, 73, 80, 73),
        line(36, 84, 64, 84),
      ];
    case 'fitness': {
      const total = FITNESS_TRACE.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - FITNESS_TRACE[i - 1]![0], p[1] - FITNESS_TRACE[i - 1]![1]) : 0), 0);
      const head = 0.55 * 1.4 * total;
      return [{ d: poly(FITNESS_TRACE), opacity: 0.3 }, { d: polySegment(FITNESS_TRACE, Math.max(head - 0.45 * total, 0), Math.min(head, total)) }];
    }
    case 'gaming':
      return [0.9, 0.62, 0.34].map((size) => rect(50 - (size * 100) / 2, 50 - (size * 100) / 2, size * 100, size * 100));
    case 'home':
      return [
        { d: poly([[50, 10], [94, 50], [82, 50], [82, 92], [18, 92], [18, 50], [6, 50]], true) },
        rect(41, 66, 18, 26),
        { ...rect(27, 56, 10, 10), fill: true, opacity: n(0.15 + 0.45 * (0.5 + 0.5 * wave(0, 0))) },
        rect(27, 56, 10, 10),
      ];
    case 'morning': {
      const sun = [50, (0.72 - 0.03 - 0.05 * (0.5 + 0.5 * wave(0, 0))) * 100] as const;
      const chord = Math.sqrt(20 * 20 - (72 - sun[1]) ** 2);
      return [
        { d: `M ${pt(sun[0] + chord, 72)} A 20 20 0 1 0 ${pt(sun[0] - chord, 72)}` },
        ...Array.from({ length: 9 }, (_, k) => {
          const angle = Math.PI + ((k + 0.5) * Math.PI) / 9;
          return line(sun[0] + 28 * Math.cos(angle), sun[1] + 28 * Math.sin(angle), sun[0] + 38 * Math.cos(angle), sun[1] + 38 * Math.sin(angle));
        }),
        line(4, 72, 96, 72),
      ];
    }
    case 'motivation':
      return [1, 2].map((k) => {
        const u = k / 3;
        const y = (0.82 - 0.66 * u) * 100;
        return { d: poly([[22, y + 17], [50, y], [78, y + 17]]), opacity: n(Math.sin(Math.PI * u)) };
      });
    case 'outdoors':
      return [
        { d: poly([[2, 86], [36, 36], [55, 62], [70, 44], [98, 86]]) },
        line(2, 86, 98, 86),
        circle(78 + 2 * wave(0, 0.25), 20 + 2 * wave(0, 0), 9),
      ];
    case 'party':
      return [[24, 24, 14], [72, 18, 11], [52, 50, 17], [20, 72, 10], [80, 66, 13], [56, 88, 8]].map(([x, y, r], i) => ({
        d: fivePointStar(x!, y!, r! * (0.85 + 0.15 * wave(0, i / 6))),
      }));
    case 'sleep': {
      const lashes = Array.from({ length: 5 }, (_, k) => {
        const angle = ((30 + k * 30) * Math.PI) / 180;
        const bx = 50 + 38 * Math.cos(angle);
        const by = 43 + 23 * Math.sin(angle);
        return line(bx, by, bx + 8 * Math.cos(angle), by + 10 * Math.sin(angle));
      });
      return [{ d: arc(50, 43, 38, 23, 10, 160) }, ...lashes];
    }
    case 'social':
      return [circle(38, 50, 27), circle(62, 50, 27)];
    case 'sports':
      return [circle(50, 50, 44), { ...circle(-5, 50, 41.8), clipCircle: [50, 50, 44] as const }, { ...circle(105, 50, 41.8), clipCircle: [50, 50, 44] as const }];
    case 'summertime':
      return [
        circle(50, 50, 22),
        ...Array.from({ length: 12 }, (_, k) => {
          const angle = (k * TAU) / 12;
          return line(50 + 31 * Math.cos(angle), 50 + 31 * Math.sin(angle), 50 + 46 * Math.cos(angle), 50 + 46 * Math.sin(angle));
        }),
      ];
    case 'holiday':
      return Array.from({ length: 6 }, (_, k) => {
        const angle = (k * TAU) / 6;
        const at = (d: number) => [50 + 100 * d * Math.cos(angle), 50 + 100 * d * Math.sin(angle)] as const;
        const parts = [`M 50 50 L ${pt(...at(0.46))}`];
        for (const d of [0.22, 0.34]) {
          const base = at(d);
          for (const turn of [-0.785, 0.785]) {
            const a = angle + turn;
            parts.push(`M ${pt(...base)} L ${pt(base[0] + 10 * Math.cos(a), base[1] + 10 * Math.sin(a))}`);
          }
        }
        return { d: parts.join(' ') };
      });
    case 'weekend':
      return [
        circle(50, 50, 46),
        circle(50, 50, 16),
        { ...circle(50, 50, 2.5), dot: true },
        ...[36, 27].flatMap((r) => [{ d: arc(50, 50, r, r, 200, 70) }, { d: arc(50, 50, r, r, 20, 70) }]),
      ];
    case 'wellbeing': {
      const open = 0.85 + 0.15 * wave(0, 0);
      return [-62, -31, 0, 31, 62].map((angle) => ({
        d: `M 50 84 Q 66 52 50 ${n(14 + (1 - open) * 30)} Q 34 52 50 84`,
        transform: `rotate(${n(angle * open)} 50 84)`,
      }));
    }
    case 'work': {
      const typed = 0.28 + 0.36 * Math.min(0.6 * 1.25, 1);
      return [
        rect(16, 18, 68, 48, 3),
        line(4, 78, 96, 78),
        line(16, 66, 4, 78),
        line(84, 66, 96, 78),
        line(28, 36, 64, 36),
        line(28, 48, typed * 100, 48),
        ...(Math.floor(0.6 * 4) % 2 === 0 ? [line((typed + 0.04) * 100, 43, (typed + 0.04) * 100, 53)] : []),
      ];
    }
    default:
      return [];
  }
}
