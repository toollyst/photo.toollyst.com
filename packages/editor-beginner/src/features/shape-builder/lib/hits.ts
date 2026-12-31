import type { ShapeRegion } from '@photo/engine';
import { pathD } from '../../../shared/lib/path-svg';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/** The regions as a hand meets them: their outlines ready to draw and to be asked. */
export type Hits = {
  /** Each region's outline, an SVG path in the photo's pixels. */
  ds: readonly string[];
  /** The region a place is in; -1: none. `last`: where it was, asked first. */
  at: (place: XY, last?: number) => number;
};

export function hitsOf(regions: readonly ShapeRegion[]): Hits {
  const ds = regions.map(({ path }) => pathD(path));
  const paths = ds.map((d) => new Path2D(d));
  const context = new OffscreenCanvas(1, 1).getContext('2d');
  const boxes = regions.map(({ path }) => {
    const all = path.flatMap(({ points }) =>
      points.flatMap((point) => [point, point.in ?? point, point.out ?? point]),
    );
    const xs = all.map(({ x }) => x);
    const ys = all.map(({ y }) => y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  const inside = (index: number, { x, y }: XY) => {
    const [left, top, right, bottom] = boxes[index];
    if (x < left || x > right || y < top || y > bottom) return false;
    return !!context?.isPointInPath(paths[index], x, y);
  };
  return {
    ds,
    at: (place, last = -1) =>
      last >= 0 && inside(last, place)
        ? last
        : paths.findIndex((_, index) => inside(index, place)),
  };
}
