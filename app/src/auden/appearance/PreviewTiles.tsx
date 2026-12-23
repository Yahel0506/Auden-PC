import type { ReactNode } from 'react';

/*
 * The small drawings of the phone's Settings (SettingsIllustrations.kt), shape for shape: one ink in three steps on the
 * card's own surface. Everything is measured as there, in hundredths of the drawing's shorter side.
 */

/** Choices as tiles, each showing what it is: the drawing, its name, the chosen one on a soft plate. */
export function PreviewTiles<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; art: ReactNode }[]; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 px-2.5 pb-3.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className="flex flex-1 flex-col items-center gap-2 squircle-[22px] px-2 py-2.5 text-[12px] leading-[14px] text-(--set-muted) transition-[background-color,color] duration-300 ease-(--spring-soft) aria-checked:bg-[color-mix(in_srgb,var(--set-ink)_9%,transparent)] aria-checked:font-medium aria-checked:text-(--set-ink)"
        >
          {o.art}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** A drawing under the row it explains. The phone's row is about 340 wide; here it keeps that shape, centred. */
export function Illustration({ height, children }: { height: number; children: ReactNode }) {
  return (
    <div className="px-4 pt-0.5 pb-4">
      <svg viewBox={`0 0 ${WIDE} ${height}`} height={height} className="block w-full text-(--set-ink)" aria-hidden="true">
        {children}
      </svg>
    </div>
  );
}

const WIDE = 340;
const STRONG = 0.9;
const MID = 0.38;
const SOFT = 0.14;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const Round = ({ x, y, w, h, r, ...paint }: Box & { r: number; fill: string; opacity?: number }) => <rect x={x} y={y} width={w} height={h} rx={r} {...paint} />;
const Bar = ({ x1, y1, x2, y2, width, stroke = 'currentColor', opacity }: { x1: number; y1: number; x2: number; y2: number; width: number; stroke?: string; opacity?: number }) => (
  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={width} strokeLinecap="round" opacity={opacity} />
);

/** A phone [height] tall, centred at ([cx], [cy]), as one filled shape, and its screen. */
function phone(cx: number, cy: number, height: number): { body: Box; screen: Box; radius: number } {
  const w = height * 0.52;
  const body = { x: cx - w / 2, y: cy - height / 2, w, h: height };
  const inset = w * 0.09;
  return { body, screen: { x: body.x + inset, y: body.y + inset, w: w - inset * 2, h: height - inset * 2 }, radius: w * 0.24 };
}

/** What every phone shows: a sleeve and two thick lines; [bleed] fills the top edge to edge. */
function ScreenContent({ screen, ink, strong, mid, bleed = false }: { screen: Box; ink: string; strong: number; mid: number; bleed?: boolean }) {
  const w = screen.w;
  const s = w * 0.66;
  const textTop = screen.y + (bleed ? w : w * 0.8) + w * 0.22;
  return (
    <>
      {bleed ? (
        <Round x={screen.x} y={screen.y} w={w} h={w} r={w * 0.14} fill={ink} opacity={strong} />
      ) : (
        <Round x={screen.x + (w - s) / 2} y={screen.y + w * 0.14} w={s} h={s} r={s * 0.2} fill={ink} opacity={strong} />
      )}
      <Bar x1={screen.x + w * 0.2} y1={textTop} x2={screen.x + w * 0.72} y2={textTop} width={w * 0.13} stroke={ink} opacity={strong} />
      <Bar x1={screen.x + w * 0.2} y1={textTop + w * 0.26} x2={screen.x + w * 0.52} y2={textTop + w * 0.26} width={w * 0.13} stroke={ink} opacity={mid} />
    </>
  );
}

const TILE = { width: 100, height: 105, viewBox: '0 0 100 105', 'aria-hidden': true } as const;

function ThemePhone({ dark, half }: { dark: boolean; half?: boolean }) {
  const { body, screen, radius } = phone(50, 52.5, 105 * 0.86);
  const ink = dark ? '#f2f2f7' : '#2a2a2e';
  return (
    <g clipPath={half ? 'inset(0 0 0 50%) view-box' : undefined}>
      <Round {...body} r={radius} fill={dark ? '#17171b' : '#f7f7f9'} />
      <Round {...screen} r={screen.w * 0.2} fill={dark ? '#26262b' : '#eaeaee'} />
      <ScreenContent screen={screen} ink={ink} strong={1} mid={0.4} />
    </g>
  );
}

export const themeArt = {
  light: <svg {...TILE}><ThemePhone dark={false} /></svg>,
  dark: <svg {...TILE}><ThemePhone dark /></svg>,
  // The right half of the same phone, in dark: the theme follows the system's.
  system: (
    <svg {...TILE}>
      <ThemePhone dark={false} />
      <ThemePhone dark half />
    </svg>
  ),
};

/** The player's backdrop: soft shapes behind the whole screen (Colors), or one even tone. */
function Backdrop({ shapes }: { shapes: boolean }) {
  const { body, screen, radius } = phone(50, 52.5, 105 * 0.86);
  const w = screen.w;
  const s = w * 0.6;
  const line = screen.y + w * 0.16 + s + w * 0.24;
  return (
    <svg {...TILE}>
      <defs>
        <clipPath id={`tile-screen-${shapes}`}>
          <rect x={screen.x} y={screen.y} width={w} height={screen.h} rx={w * 0.2} />
        </clipPath>
        <radialGradient id="tile-blob">
          <stop offset="0" stopColor="#8e8e93" stopOpacity="0.55" />
          <stop offset="1" stopColor="#8e8e93" stopOpacity="0" />
        </radialGradient>
      </defs>
      <Round {...body} r={radius} fill="#8e8e93" opacity={SOFT} />
      <g clipPath={`url(#tile-screen-${shapes})`}>
        {shapes ? (
          [[0.2, 0.28, 0.8], [0.9, 0.55, 0.7], [0.3, 0.95, 0.75]].map(([px, py, r]) => (
            <circle key={px} cx={screen.x + w * px!} cy={screen.y + screen.h * py!} r={w * r!} fill="url(#tile-blob)" />
          ))
        ) : (
          <rect x={screen.x} y={screen.y} width={w} height={screen.h} fill="#8e8e93" opacity="0.34" />
        )}
      </g>
      <Round x={screen.x + (w - s) / 2} y={screen.y + w * 0.16} w={s} h={s} r={s * 0.2} fill="#fff" opacity={0.92} />
      <Bar x1={screen.x + w * 0.2} y1={line} x2={screen.x + w * 0.7} y2={line} width={w * 0.13} stroke="#fff" opacity={0.92} />
    </svg>
  );
}

export const backdropArt = { simple: <Backdrop shapes={false} />, glassy: <Backdrop shapes /> };

/** The sleeve framed on its page, or filling the top of it: both drawn, the one in use in full ink. */
export function CoverModeArt({ fullBleed }: { fullBleed: boolean }) {
  const H = 120;
  const height = H * 0.92;
  const width = height * 0.52;
  const gap = width * 0.7;
  const start = (WIDE - width * 2 - gap) / 2;
  return (
    <Illustration height={H}>
      {[false, true].map((bleed, i) => {
        const { body, screen, radius } = phone(start + width / 2 + i * (width + gap), H / 2, height);
        const active = bleed === fullBleed;
        return (
          <g key={i}>
            <Round {...body} r={radius} fill="currentColor" opacity={SOFT} />
            <ScreenContent screen={screen} ink="currentColor" strong={active ? STRONG : MID} mid={active ? MID : SOFT} bleed={bleed} />
          </g>
        );
      })}
    </Illustration>
  );
}

/** Two songs crossing over: [seconds] sets how long they overlap; [smart] draws the longer one Automix picks. */
export function TransitionArt({ seconds, smart }: { seconds: number; smart: boolean }) {
  const H = 72;
  const unit = H / 100;
  const padX = WIDE * 0.12;
  const songW = (WIDE - padX * 2) * 0.58;
  const overlap = smart ? songW * 0.5 : Math.max(songW * (seconds / 12) * 0.8, unit * 6);
  const n = Math.max(2, Math.floor(songW / (unit * 13)));
  const song = (from: number, fadeOut: boolean) =>
    Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      const a = H * 0.3 * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(i * 1.5)));
      const x = from + songW * t;
      return <Bar key={`${fadeOut}${i}`} x1={x} y1={H / 2 - a} x2={x} y2={H / 2 + a} width={unit * 7} opacity={STRONG * (fadeOut ? 1 - t * 0.7 : 0.3 + t * 0.7)} />;
    });
  return (
    <Illustration height={H}>
      {song(padX, true)}
      {song(padX + songW - overlap, false)}
    </Illustration>
  );
}

/** A quiet passage and a loud one, as they are or brought to one level. */
export function LoudnessArt({ on }: { on: boolean }) {
  const H = 64;
  const n = 11;
  return (
    <Illustration height={H}>
      {Array.from({ length: n }, (_, i) => {
        const loud = i >= Math.floor(n / 2) + 1;
        const level = (on ? 0.5 : loud ? 0.95 : 0.3) * (0.75 + 0.25 * Math.sin(i * 1.9));
        const x = WIDE * 0.14 + (WIDE * 0.72 * i) / (n - 1);
        return <Bar key={i} x1={x} y1={H / 2 - H * 0.4 * level} x2={x} y2={H / 2 + H * 0.4 * level} width={(H / 100) * 8} opacity={loud ? STRONG : MID} />;
      })}
    </Illustration>
  );
}

/** Music with a gap in it, left alone or closed. */
export function SkipSilenceArt({ on }: { on: boolean }) {
  const H = 56;
  const w = WIDE * 0.72;
  const step = (H / 100) * 15;
  const width = (H / 100) * 8;
  const marks: ReactNode[] = [];
  let x = WIDE * 0.14;
  const burst = (length: number) => {
    const end = x + length;
    for (let i = 0; x < end; i++, x += step) {
      const a = H * 0.3 * (0.6 + 0.4 * (0.5 + 0.5 * Math.sin(i * 1.3)));
      marks.push(<Bar key={x} x1={x} y1={H / 2 - a} x2={x} y2={H / 2 + a} width={width} opacity={STRONG} />);
    }
  };
  burst(w * 0.34);
  if (on) x += step * 0.4;
  else {
    marks.push(<Bar key="gap" x1={x - step * 0.3} y1={H / 2} x2={x + w * 0.2} y2={H / 2} width={width} opacity={MID} />);
    x += w * 0.24;
  }
  burst(w * 0.34);
  return <Illustration height={H}>{marks}</Illustration>;
}
