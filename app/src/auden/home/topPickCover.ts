import type { GeneratedKind } from './topPicks';
import { GeneratedKind as Kind } from './topPicks';

/**
 * The static cover of a list made for the listener: a gradient and simple filled shapes per kind, in one colour family,
 * drawn once to a picture (never animated). Each kind has its own figure, as the phone's covers do: circling discs for
 * In loop, a turning burst for New music, folding chevrons for the Likes Mix, echoes for Because you like, sliding bands
 * for a genre, a sunset for Deep cuts, a funnel for Rediscover, a calendar mosaic for One year ago.
 */

/** The part of a 2D canvas the drawing uses: a real CanvasRenderingContext2D satisfies it, and so does a recorder in tests. */
export type CoverContext = Pick<
  CanvasRenderingContext2D,
  'fillStyle' | 'strokeStyle' | 'lineWidth' | 'globalAlpha' | 'fillRect' | 'beginPath' | 'arc' | 'fill' | 'stroke' | 'moveTo' | 'lineTo' | 'closePath' | 'createLinearGradient'
>;

/** One colour family: pale rose through violet. Every shape is drawn in one of these. */
export const COVER_FAMILY = ['#f6c1da', '#e27aa8', '#b35bc9', '#7d4fd1', '#ffd9ea', '#c98bf0'] as const;
/** The ground the shapes sit on: a deep ink, lighter at the top. */
export const COVER_INK = { top: '#2a1c3f', bottom: '#0e0a1a' } as const;

const TAU = Math.PI * 2;

/** Paints the cover of [kind] on a square of [size] pixels. Deterministic: the same kind always gives the same picture. */
export function paintTopPickCover(ctx: CoverContext, kind: GeneratedKind, size: number): void {
  const s = size;
  const colour = (i: number) => COVER_FAMILY[((i % COVER_FAMILY.length) + COVER_FAMILY.length) % COVER_FAMILY.length] as string;
  const disc = (x: number, y: number, r: number, fill: string, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  const polygon = (points: ReadonlyArray<readonly [number, number]>, fill: string, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  const chevron = (y: number, lift: number, width: number, stroke: string) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(s * 0.2, y);
    ctx.lineTo(s * 0.5, y - lift);
    ctx.lineTo(s * 0.8, y);
    ctx.stroke();
  };
  const ring = (x: number, y: number, r: number, stroke: string, width: number, alpha: number) => {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  const ground = ctx.createLinearGradient(0, 0, 0, s);
  ground.addColorStop(0, COVER_INK.top);
  ground.addColorStop(1, COVER_INK.bottom);
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, s, s);

  const c = s / 2;
  switch (kind) {
    case Kind.IN_LOOP: {
      // Discs on a ring, each a little smaller than the one before, going round the centre.
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU - Math.PI / 2;
        disc(c + Math.cos(a) * s * 0.26, c + Math.sin(a) * s * 0.26, s * (0.1 - i * 0.008), colour(i));
      }
      disc(c, c, s * 0.12, colour(3));
      break;
    }
    case Kind.NEW_FOR_YOU: {
      // A burst: wedges fanning out from the centre.
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a1 = (i / n) * TAU;
        const a2 = ((i + 0.5) / n) * TAU;
        polygon(
          [
            [c, c],
            [c + Math.cos(a1) * s * 0.75, c + Math.sin(a1) * s * 0.75],
            [c + Math.cos(a2) * s * 0.75, c + Math.sin(a2) * s * 0.75],
          ],
          colour(i),
          i % 2 === 0 ? 0.95 : 0.6,
        );
      }
      disc(c, c, s * 0.06, COVER_FAMILY[4]);
      break;
    }
    case Kind.LIKES_MIX: {
      // Folding arrows: chevrons one under another.
      for (let i = 0; i < 4; i++) chevron(s * (0.22 + i * 0.18), s * 0.11, s * 0.06, colour(i + 1));
      break;
    }
    case Kind.BECAUSE_YOU_LIKE: {
      // The song in the middle, and the songs like it widening out in echoes.
      disc(c, c, s * 0.12, COVER_FAMILY[4]);
      [0.2, 0.3, 0.4].forEach((r, i) => ring(c, c, s * r, colour(i + 2), s * 0.028, 0.95 - i * 0.25));
      break;
    }
    case Kind.GENRE_MIX: {
      // Sliding bands, each leaning the other way from the one above.
      for (let i = 0; i < 5; i++) {
        const y = s * (0.14 + i * 0.16);
        const h = s * 0.1;
        const lean = i % 2 === 0 ? s * 0.09 : -s * 0.09;
        polygon(
          [
            [s * 0.1 + lean, y],
            [s * 0.9 + lean, y],
            [s * 0.9 - lean, y + h],
            [s * 0.1 - lean, y + h],
          ],
          colour(i),
          0.9,
        );
      }
      break;
    }
    case Kind.DEEP_CUTS: {
      // A sunset: a half sun over stripes of horizon.
      ctx.globalAlpha = 1;
      ctx.fillStyle = COVER_FAMILY[0];
      ctx.beginPath();
      ctx.arc(c, s * 0.62, s * 0.26, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      for (let i = 0; i < 4; i++) polygon([[0, s * (0.66 + i * 0.09)], [s, s * (0.66 + i * 0.09)], [s, s * (0.7 + i * 0.09)], [0, s * (0.7 + i * 0.09)]], colour(i + 2), 0.85);
      break;
    }
    case Kind.REDISCOVER: {
      // A funnel: a wide top narrowing to a stem, with a disc falling out of it.
      polygon(
        [
          [s * 0.1, s * 0.15],
          [s * 0.9, s * 0.15],
          [s * 0.58, s * 0.6],
          [s * 0.42, s * 0.6],
        ],
        colour(1),
      );
      polygon(
        [
          [s * 0.44, s * 0.6],
          [s * 0.56, s * 0.6],
          [s * 0.56, s * 0.8],
          [s * 0.44, s * 0.8],
        ],
        colour(3),
      );
      disc(c, s * 0.86, s * 0.06, COVER_FAMILY[4]);
      break;
    }
    case Kind.ONE_YEAR_AGO: {
      // A calendar mosaic: a grid of days, some lit.
      const cell = s * 0.16;
      const gap = s * 0.04;
      const origin = (s - (4 * cell + 3 * gap)) / 2;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const x = origin + col * (cell + gap);
          const y = origin + row * (cell + gap);
          polygon([[x, y], [x + cell, y], [x + cell, y + cell], [x, y + cell]], colour(row * 4 + col), (row + col) % 3 === 0 ? 0.95 : 0.3);
        }
      }
      break;
    }
  }
}

/** Draws a cover to a PNG blob with a canvas, or null where there is no canvas. */
export function renderTopPickCover(kind: GeneratedKind, size = 512): Promise<Blob | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  paintTopPickCover(ctx, kind, size);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

interface CoverUrls {
  render: (kind: GeneratedKind) => Promise<Blob | null>;
  makeUrl: (blob: Blob) => string;
  revoke: (url: string) => void;
}

const defaults: CoverUrls = {
  render: (kind) => renderTopPickCover(kind),
  makeUrl: (blob) => URL.createObjectURL(blob),
  revoke: (url) => URL.revokeObjectURL(url),
};

const cache = new Map<string, Promise<string | null>>();
let cachedDay: string | null = null;

/**
 * The URL of a list's cover for [day], drawn once and kept for that day. A new day lets go of the day before's covers.
 * Null where a picture cannot be made; the page then shows none.
 */
export function topPickCoverUrl(kind: GeneratedKind, day: string, io: Partial<CoverUrls> = {}): Promise<string | null> {
  const { render, makeUrl, revoke } = { ...defaults, ...io };
  if (cachedDay !== day) {
    for (const [key, pending] of cache) {
      if (!key.startsWith(`${day}|`)) {
        cache.delete(key);
        void pending.then((url) => url && revoke(url));
      }
    }
    cachedDay = day;
  }
  const key = `${day}|${kind}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = render(kind).then(
      (blob) => (blob ? makeUrl(blob) : null),
      () => null,
    );
    cache.set(key, pending);
  }
  return pending;
}
