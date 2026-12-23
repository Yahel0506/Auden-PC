import { acquireLensFilter, type LensFilterHandle } from './lensFilter';
import { barLens, clampOpacity } from './material';

/*
 * The lens of the small round buttons (`glass-round` in global.css). They come in a few sizes and by the hundred (every
 * card has two), so there is one lens per size for all of them, offered as a variable on the root: `lens-32` picks
 * `--round-lens-32`. No observer and no element per button.
 */
const SIZES: ReadonlyArray<readonly [name: string, width: number, height: number]> = [
  ['28', 28, 28],
  ['30', 30, 30],
  ['32', 32, 32],
  ['36', 36, 36],
  ['40', 40, 40],
  ['arrow', 28, 52],
];

let held: LensFilterHandle[] = [];

/** Makes the lenses for the slider's position; none on solid surfaces. */
export function applyRoundLenses(solid: boolean, opacity: number): void {
  const root = document.documentElement.style;
  const before = held;
  held = [];
  for (const [name, width, height] of SIZES) {
    const lens = solid ? null : acquireLensFilter({ width, height, radius: Math.min(width, height) / 2, ...barLens(clampOpacity(opacity)) });
    if (!lens) {
      root.removeProperty(`--round-lens-${name}`);
      continue;
    }
    held.push(lens);
    root.setProperty(`--round-lens-${name}`, lens.ref);
  }
  before.forEach((lens) => lens.release());
}
