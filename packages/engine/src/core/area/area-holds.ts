import { type PathData, tracePath } from '../path/vector-path';
import type { Area, AreaShape } from './area';

/*
 * Whether a point is in a selection of outlines, worked out from them, no
 * mask drawn: what a press on the picture asks (`isOutlineArea` says of
 * which selections it can).
 */

/** Lines a curve is taken as. */
const PIECES = 32;

/** How often a closed path goes round a point; not 0: in it, filled nonzero. */
function turns(path: PathData, x: number, y: number): number {
  let round = 0;
  let from = { x: 0, y: 0 };
  let start = from;
  const line = (toX: number, toY: number) => {
    if (from.y <= y !== toY <= y) {
      const at = from.x + ((y - from.y) / (toY - from.y)) * (toX - from.x);
      if (at > x) round += toY > from.y ? 1 : -1;
    }
    from = { x: toX, y: toY };
  };
  tracePath(
    {
      moveTo: (mx, my) => {
        from = { x: mx, y: my };
        start = from;
      },
      lineTo: line,
      bezierCurveTo: (ax, ay, bx, by, ex, ey) => {
        const { x: sx, y: sy } = from;
        for (let i = 1; i <= PIECES; i++) {
          const t = i / PIECES;
          const u = 1 - t;
          const [p, q, r, s] = [
            u * u * u,
            3 * u * u * t,
            3 * u * t * t,
            t * t * t,
          ];
          line(
            p * sx + q * ax + r * bx + s * ex,
            p * sy + q * ay + r * by + s * ey,
          );
        }
      },
      closePath: () => line(start.x, start.y),
    },
    path,
    (point) => point,
  );
  return round;
}

function shapeHolds(shape: AreaShape, x: number, y: number): boolean {
  switch (shape.kind) {
    case 'rect':
    case 'ellipse': {
      const { rect } = shape;
      const across = (x - rect.x) / rect.width;
      const down = (y - rect.y) / rect.height;
      return shape.kind === 'rect'
        ? across >= 0 && across < 1 && down >= 0 && down < 1
        : (across - 0.5) ** 2 + (down - 0.5) ** 2 <= 0.25;
    }
    case 'lasso':
      return turns(shape.path, x, y) !== 0;
    case 'area':
      return areaHolds(shape.area, x, y);
    default:
      return false;
  }
}

/**
 * Whether the point x, y (0–1 of the picture) is in an area of outlines
 * (`isOutlineArea`), its own soft edge aside.
 */
export function areaHolds(area: Area, x: number, y: number): boolean {
  let held = area.shown === true;
  for (const { op, shape, off } of area.parts) {
    if (off) continue;
    const here = shapeHolds(shape, x, y);
    if (op === 'add') held ||= here;
    else if (op === 'subtract') held &&= !here;
    else held &&= here;
  }
  return held !== area.invert;
}
