import { useEffect, useMemo, useRef, useState } from 'react';
import { artworkAtPixels, HIGHEST_SQUARE_SIZE } from '@/lib/artwork';
import { parseColor, relativeLuminance, veilNeeded, type Ink, type Rgb } from '@/lib/readable';
import { useCurrentPageTint, useIsDarkTheme } from '@/lib/usePageTint';
import { Artwork } from './Artwork';

/** The faintest text over the cover: `--systemSecondary` of a page with [data-full-bleed] (tokens.css). */
const INK = {
  dark: { color: [255, 255, 255], alpha: 0.84 },
  light: { color: [0, 0, 0], alpha: 0.76 },
} as const satisfies Record<string, Ink>;

const HEIGHT = 460;
/** How much of the cover shows at its fullest, down to where it starts to dissolve into the page. */
const SHOWN = 0.6;
const WHOLE_TO = 0.3;
/** The copy of the cover its colours are read from. */
const TEXELS = 32;
const STOPS = 24;

export interface CoverRows {
  darkest: Rgb[];
  lightest: Rgb[];
}

/** The darkest and the lightest colour of each row of [data], from the top down. */
export function rowsOf(data: Uint8ClampedArray, size: number): CoverRows {
  const rows: CoverRows = { darkest: [], lightest: [] };
  for (let y = 0; y < size; y++) {
    const row = Array.from({ length: size }, (_, x): Rgb => {
      const i = (y * size + x) * 4;
      return [data[i]!, data[i + 1]!, data[i + 2]!];
    }).sort((a, b) => relativeLuminance(a) - relativeLuminance(b));
    rows.darkest.push(row[0]!);
    rows.lightest.push(row[size - 1]!);
  }
  return rows;
}

/**
 * The cover's opacity at each stop from the top to the foot of what shows of it: its own fade into the page, or less
 * where the darkest or the lightest of it there would hide [ink]. [seen] is the part of the cover that shows, from its top.
 */
export function coverFade(rows: CoverRows | null, page: Rgb, ink: Ink, seen: number): number[] {
  const behind = rows && (ink.color[0] === 0 ? rows.darkest : rows.lightest);
  const step = seen / (STOPS - 1);
  return Array.from({ length: STOPS }, (_, i) => {
    const t = i / (STOPS - 1);
    const own = SHOWN * Math.min(1, (1 - t) / (1 - WHOLE_TO));
    if (!behind) return own;
    // Between two stops a straight line is enough, so each answers for the rows on both sides of it.
    const from = Math.max(0, Math.floor((i - 1) * step * behind.length));
    const to = Math.min(behind.length - 1, Math.ceil((i + 1) * step * behind.length));
    let veil = 0;
    for (let row = from; row <= to; row++) veil = Math.max(veil, veilNeeded(behind[row]!, page, ink));
    return Math.min(own, 1 - veil);
  });
}

const known = new Map<string, CoverRows>();

function useCoverRows(url: string): CoverRows | null {
  const [rows, setRows] = useState<CoverRows | null>(known.get(url) ?? null);
  useEffect(() => {
    setRows(known.get(url) ?? null);
    if (known.has(url)) return;
    let live = true;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    image.src = artworkAtPixels(url, 60);
    void image
      .decode()
      .then(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = TEXELS;
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        context.drawImage(image, 0, 0, TEXELS, TEXELS);
        const read = rowsOf(context.getImageData(0, 0, TEXELS, TEXELS).data, TEXELS);
        known.set(url, read);
        if (live) setRows(read);
      })
      // An unreadable picture keeps its own fade.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [url]);
  return rows;
}

/**
 * Settings › Appearance › Full-bleed cover: the sleeve runs off the top edge and dissolves into the page. As much of it
 * shows as leaves the text over it readable, stretch by stretch (AUD-69).
 */
export function FullBleedCover({ src }: { src: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const rows = useCoverRows(src);
  const tint = useCurrentPageTint();
  const isDark = useIsDarkTheme();
  const mask = useMemo(() => {
    const dark = tint ? tint.dark : isDark;
    const css = tint?.background ?? getComputedStyle(document.documentElement).getPropertyValue('--pageBG');
    const page = parseColor(css)?.rgb ?? (dark ? [31, 31, 31] : [255, 255, 255]);
    const fade = coverFade(rows, page, dark ? INK.dark : INK.light, Math.min(1, HEIGHT / Math.max(width, 1)));
    return `linear-gradient(${fade.map((alpha) => `rgb(0 0 0 / ${alpha.toFixed(3)})`).join(', ')})`;
  }, [rows, tint, isDark, width]);
  return (
    <div
      ref={frame}
      data-full-bleed=""
      className="bleed-under-sidebar pointer-events-none absolute top-0 left-0 -z-1 overflow-hidden"
      style={{ height: HEIGHT, maskImage: mask }}
      aria-hidden="true"
    >
      {/* A pixel out on every side: the sleeve's hairline is not part of a backdrop. */}
      <div className="-m-px">
        <Artwork src={src} displayWidth={HIGHEST_SQUARE_SIZE} radius="0" />
      </div>
    </div>
  );
}
