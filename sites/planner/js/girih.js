// A band of girih strapwork, drawn by Hankin's method: from the middle of every side of
// the tiles two lines leave at one angle, and each stops where it meets its neighbour.
import { shape } from "./dom.js";

const SIDE = 24;
const ANGLE = (67.5 * Math.PI) / 180;

/** The strapwork inside one regular polygon. */
export function starIn(sides, cx, cy, turn = 0) {
  const inner = SIDE / 2 / Math.tan(Math.PI / sides);
  const step = (2 * Math.PI) / sides;
  // By symmetry neighbours meet on the line to the corner between them.
  const reach = (inner * Math.sin(Math.PI / 2 - ANGLE)) / Math.sin(Math.PI / 2 + ANGLE - Math.PI / sides);
  const point = (radius, angle) => `${(cx + radius * Math.cos(angle)).toFixed(2)} ${(cy + radius * Math.sin(angle)).toFixed(2)}`;
  return `M${Array.from({ length: sides }, (_, index) => `${point(inner, turn + index * step)}L${point(Math.abs(reach), turn + (index + 0.5) * step)}`).join("L")}Z`;
}

export function girihBand() {
  const cell = SIDE * (1 + Math.SQRT2);
  const d = starIn(8, cell / 2, cell / 2) + [[0, 0], [cell, 0], [0, cell], [cell, cell]].map(([x, y]) => starIn(4, x, y, Math.PI / 4)).join("");
  return shape("svg", { width: "100%", height: cell, "aria-hidden": "true" }, [
    shape("defs", {}, shape("pattern", { id: "girih-cell", width: cell, height: cell, patternUnits: "userSpaceOnUse" }, shape("path", { d }))),
    shape("rect", { width: "100%", height: cell, fill: "url(#girih-cell)" }),
  ]);
}
