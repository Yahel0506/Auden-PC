/**
 * Everything drawn of a surface that wears glass-bar, glass-layer or glass-menu: the blurred page under its film, the
 * film's core inside the edge tint's line, and the rim (black round the ends, white along the top and bottom, the tint's
 * fade). Each layer is clipped to the surface's exact outline (shape/observe.ts). Put it first inside the surface.
 * The lines are inside the blurred layer, not beside it: a blend mode makes its parent an isolated group, and a blur in
 * one no longer sees the page. `--rim-alpha` scales the lines.
 */
export function GlassRim() {
  return (
    <span className="glass-back" aria-hidden="true">
      <span className="glass-core" />
      <span className="glass-rim-side" />
      <span className="glass-rim-plus" />
      <span className="glass-rim-tint" />
    </span>
  );
}
