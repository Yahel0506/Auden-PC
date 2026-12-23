import type { ReactNode } from 'react';

/** Choices as tiles, each showing what it is (the phone's PreviewTiles): the drawing, its name, the chosen one on a plate. */
export function PreviewTiles<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; art: ReactNode }[]; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className="flex w-[104px] flex-col items-center gap-1.5 squircle-[14px] p-2 type-callout text-secondary transition-[background-color,color] duration-300 ease-(--spring-soft) hover:bg-quinary aria-checked:bg-quaternary aria-checked:text-primary"
        >
          {o.art}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

// The drawings: a window of the desktop app where the phone draws a phone. Chunky shapes, one ink, no small detail.

const frame = { width: 88, height: 56, viewBox: '0 0 88 56', 'aria-hidden': true } as const;

function AppWindow({ dark, clip }: { dark: boolean; clip?: boolean }) {
  const body = dark ? '#1c1c1f' : '#f2f2f5';
  const side = dark ? '#2b2b30' : '#e2e2e8';
  const ink = dark ? '#f2f2f7' : '#2a2a2e';
  return (
    <g clipPath={clip ? 'inset(0 0 0 50%)' : undefined}>
      <rect width="88" height="56" rx="8" fill={body} />
      <path d="M8 0h18v56H8a8 8 0 0 1-8-8V8a8 8 0 0 1 8-8z" fill={side} />
      <rect x="5" y="9" width="15" height="4" rx="2" fill={ink} opacity="0.4" />
      <rect x="5" y="18" width="12" height="4" rx="2" fill={ink} opacity="0.25" />
      <rect x="33" y="10" width="20" height="20" rx="4" fill={ink} opacity="0.85" />
      <rect x="59" y="10" width="20" height="20" rx="4" fill={ink} opacity="0.3" />
      <rect x="33" y="42" width="46" height="7" rx="3.5" fill={ink} opacity="0.4" />
    </g>
  );
}

export const themeArt = {
  dark: <svg {...frame}><AppWindow dark /></svg>,
  light: <svg {...frame}><AppWindow dark={false} /></svg>,
  // Half of each: the theme follows the system's.
  system: (
    <svg {...frame}>
      <AppWindow dark={false} />
      <AppWindow dark clip />
    </svg>
  ),
};

function Backdrop({ glassy }: { glassy: boolean }) {
  const id = glassy ? 'tile-glassy' : 'tile-simple';
  return (
    <svg {...frame}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2={glassy ? 1 : 0} y2="1">
          <stop offset="0" stopColor="#8e8e93" stopOpacity={glassy ? 0.9 : 0.6} />
          <stop offset="1" stopColor="#8e8e93" stopOpacity={glassy ? 0.3 : 0.25} />
        </linearGradient>
      </defs>
      <rect width="88" height="56" rx="8" fill={`url(#${id})`} />
      {glassy && (
        <>
          <circle cx="16" cy="12" r="20" fill="#fff" opacity="0.18" />
          <circle cx="72" cy="46" r="24" fill="#fff" opacity="0.14" />
          <rect x="46" y="8" width="36" height="40" rx="7" fill="#fff" opacity="0.2" />
        </>
      )}
      <rect x="10" y="10" width="28" height="28" rx="5" fill="#fff" opacity="0.92" />
      <rect x="10" y="43" width="28" height="5" rx="2.5" fill="#fff" opacity="0.92" />
      <rect x="52" y="17" width="24" height="5" rx="2.5" fill="#fff" opacity="0.75" />
      <rect x="52" y="27" width="18" height="5" rx="2.5" fill="#fff" opacity="0.45" />
    </svg>
  );
}

export const backdropArt = { simple: <Backdrop glassy={false} />, glassy: <Backdrop glassy /> };

function Material({ solid }: { solid: boolean }) {
  // The bar's marks are dark on the clear pill and white on the solid one, so both read on a light page and a dark one.
  const mark = solid ? '#fff' : '#48484d';
  return (
    <svg {...frame}>
      <rect width="88" height="56" rx="8" fill="#8e8e93" opacity="0.18" />
      <rect x="10" y="6" width="30" height="30" rx="6" fill="#8e8e93" opacity="0.85" />
      <circle cx="62" cy="24" r="16" fill="#8e8e93" opacity="0.55" />
      <rect x="8" y="26" width="72" height="22" rx="11" fill={solid ? '#48484d' : '#fff'} opacity={solid ? 1 : 0.55} stroke={solid ? 'none' : '#8e8e93'} />
      <rect x="20" y="35" width="30" height="5" rx="2.5" fill={mark} opacity="0.9" />
      <circle cx="65" cy="37" r="4" fill={mark} opacity="0.9" />
    </svg>
  );
}

export const materialArt = { glass: <Material solid={false} />, solid: <Material solid /> };

/** Two songs crossing over: the longer [seconds] is, the more they overlap (transitionPreview). */
export function TransitionArt({ seconds }: { seconds: number }) {
  const overlap = Math.min(seconds, 12) * 8;
  const join = 150;
  return (
    <svg viewBox="0 0 300 48" className="h-12 w-full max-w-[420px] text-[#8e8e93]" aria-hidden="true">
      {/* Round joins make the blocks chunky; each keeps clear of the middle, so none at all reads as two songs. */}
      <g fill="currentColor" stroke="currentColor" strokeWidth="10" strokeLinejoin="round">
        <path d={`M11 11H${join - overlap / 2 - 9}L${join + overlap / 2 - 9} 37H11Z`} opacity="0.38" />
        <path d={`M289 11H${join + overlap / 2 + 9}L${join - overlap / 2 + 9} 37H289Z`} opacity="0.85" />
      </g>
    </svg>
  );
}
