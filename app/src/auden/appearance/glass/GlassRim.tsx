/**
 * The two parts of the glass's rim that need a layer of their own, for a surface that wears glass-bar, glass-layer or
 * glass-menu: the white line, Plus-blended as Android's Highlight.Default is, and the edge tint's fade over the first
 * and last 22 % of the width (the surface's film is 0.9 of itself all round the 1.2 dp line, this gives it back at the
 * ends). Put it inside the surface; it is absolutely positioned and takes no pointer. `--rim-alpha` scales the white line.
 */
export function GlassRim() {
  return (
    <>
      <span className="glass-rim-plus" aria-hidden="true" />
      <span className="glass-rim-tint" aria-hidden="true" />
    </>
  );
}
