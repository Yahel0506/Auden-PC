import type { ReactNode } from 'react';

/*
 * The small drawings of the phone's Settings (SettingsIllustrations.kt), with this app's own window in place of a phone:
 * the sidebar, what is on the page, and the player's bar.
 */

/** Choices as tiles, each showing what it is: the drawing and its name, the chosen one ringed. */
export function PreviewTiles<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; art: ReactNode }[]; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-3 py-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className="group/tile flex flex-col items-center gap-1.5 text-[12px] leading-4 text-(--set-muted) aria-checked:font-medium aria-checked:text-(--set-ink)"
        >
          <span className="block overflow-hidden rounded-[7px] shadow-[0_0_0_1px_var(--set-line)] group-hover/tile:shadow-[0_0_0_1px_var(--set-muted)] group-aria-checked/tile:shadow-[0_0_0_2px_var(--keyColor)]">{o.art}</span>
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

const TILE = { width: 88, height: 56, viewBox: '0 0 88 56', className: 'block', 'aria-hidden': true } as const;

/** The app's window, small: a floating sidebar, a row of covers, the player's bar. */
function Window({ dark, half }: { dark: boolean; half?: boolean }) {
  const ink = dark ? '#f2f2f7' : '#2a2a2e';
  const pane = dark ? '#2c2c31' : '#ffffff';
  return (
    <g clipPath={half ? 'inset(0 0 0 50%) view-box' : undefined}>
      <rect width="88" height="56" fill={dark ? '#141417' : '#e9e9ee'} />
      <rect x="4" y="4" width="20" height="48" rx="4" fill={pane} />
      {[11, 17, 23].map((y, i) => (
        <rect key={y} x="8" y={y} width={i === 1 ? 9 : 12} height="2.5" rx="1.25" fill={ink} opacity={i === 0 ? 0.9 : 0.4} />
      ))}
      <rect x="30" y="8" width="20" height="3.5" rx="1.75" fill={ink} opacity="0.9" />
      {[30, 48, 66].map((x) => (
        <rect key={x} x={x} y="16" width="15" height="15" rx="2.5" fill={ink} opacity="0.4" />
      ))}
      <rect x="34" y="41" width="43" height="9" rx="4.5" fill={pane} />
      <rect x="37" y="43.5" width="4" height="4" rx="1" fill={ink} opacity="0.9" />
      <rect x="44" y="44.5" width="16" height="2" rx="1" fill={ink} opacity="0.4" />
    </g>
  );
}

export const themeArt = {
  light: <svg {...TILE}><Window dark={false} /></svg>,
  dark: <svg {...TILE}><Window dark /></svg>,
  // The right half of the same window, in dark: the theme follows the system's.
  system: (
    <svg {...TILE}>
      <Window dark={false} />
      <Window dark half />
    </svg>
  ),
};

/** The full-screen player: soft shapes behind it (Colors), or one even tone; the cover, its controls and the lyrics. */
function Backdrop({ shapes }: { shapes: boolean }) {
  return (
    <svg {...TILE}>
      <defs>
        <radialGradient id="tile-blob">
          <stop offset="0" stopColor="#b9b9c2" stopOpacity="0.75" />
          <stop offset="1" stopColor="#b9b9c2" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="88" height="56" fill={shapes ? '#3a3a40' : '#5c5c62'} />
      {shapes && [[14, 12, 30], [76, 22, 28], [38, 58, 30]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="url(#tile-blob)" />)}
      <rect x="12" y="10" width="24" height="24" rx="3" fill="#fff" opacity="0.92" />
      <rect x="12" y="38" width="24" height="2" rx="1" fill="#fff" opacity="0.5" />
      <rect x="19" y="43" width="10" height="3" rx="1.5" fill="#fff" opacity="0.92" />
      {[14, 22, 30, 38].map((y, i) => (
        <rect key={y} x="46" y={y} width={[24, 30, 20, 27][i]} height="3.5" rx="1.75" fill="#fff" opacity={i === 1 ? 0.92 : 0.4} />
      ))}
    </svg>
  );
}

export const backdropArt = { simple: <Backdrop shapes={false} />, glassy: <Backdrop shapes /> };
