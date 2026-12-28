import { acquireRegularFilter, type RegularSpec } from './regularFilter';
import type { LensFilterHandle } from './lensFilter';
import { glassShadow, tintOf, washOf } from './regular';

/*
 * The glass that many pieces share, as variables on the root: `--mat-<kind>-light` and `-dark`, each a filter made once.
 *  - The small round buttons (`glass-round` in global.css) come in a few sizes and by the hundred (every card has two):
 *    one bent glass per size for all of them; `lens-32` picks `32`. No observer and no element per button.
 *  - Menus, alerts, the sidebar and a bar until it is measured: by the size they are of, blurred and never bent.
 */
const ROUNDS: ReadonlyArray<readonly [name: string, width: number, height: number]> = [
  ['28', 28, 28],
  ['30', 30, 30],
  ['32', 32, 32],
  ['36', 36, 36],
  ['40', 40, 40],
  ['arrow', 28, 52],
];
const KINDS = { bar: 56, panel: 236, menu: 240, alert: 300 } as const;

let held: LensFilterHandle[] = [];

/** Makes them for the slider's position, and the accent where the glass wears it. False where they cannot be drawn. */
export function applySharedGlass(solid: boolean, opacity: number, accent: string | null): boolean {
  const root = document.documentElement.style;
  const before = held;
  held = [];
  const tint = tintOf(opacity);
  let drawn = !solid;
  const set = (name: string, spec: Pick<RegularSpec, 'm' | 'size'>) => {
    for (const dark of [false, true]) {
      const variable = `--mat-${name}-${dark ? 'dark' : 'light'}`;
      const filter = drawn ? acquireRegularFilter({ ...spec, dark, tint, wash: accent ? washOf(accent, dark, tint) : null }) : null;
      if (filter) {
        held.push(filter);
        root.setProperty(variable, filter.ref);
      } else {
        drawn = false;
        root.removeProperty(variable);
      }
    }
  };
  for (const [name, m] of Object.entries(KINDS)) set(name, { m });
  for (const [name, width, height] of ROUNDS) set(name, { m: Math.min(width, height), size: { width, height, radius: Math.min(width, height) / 2 } });
  before.forEach((filter) => filter.release());
  return drawn;
}

/** The variables the stylesheet reads for one theme, once the filters are there. */
export function sharedGlassVars(dark: boolean): Record<string, string> {
  const theme = dark ? 'dark' : 'light';
  const names = [...Object.keys(KINDS), ...ROUNDS.map(([name]) => name)];
  return {
    '--glass-theme': theme,
    ...Object.fromEntries(names.map((name) => [`--mat-${name}`, `var(--mat-${name}-${theme})`])),
    '--glass-shadow-bar': glassShadow(KINDS.bar, dark),
    '--glass-shadow-round': glassShadow(32, dark),
    '--glass-shadow-menu': glassShadow(KINDS.menu, dark),
  };
}
