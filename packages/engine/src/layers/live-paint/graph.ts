import {
  type LivePaintGraph,
  type LivePaintMark,
  livePaintGraph,
} from '../../core/path/live-paint';
import {
  mapPath,
  type PathData,
  type PathXY,
} from '../../core/path/vector-path';
import { placementBox } from '../../core/place/geometry';
import type { Placement, Size } from '../../core/types';

/*
 * A Live Paint layer's faces and edges, worked out the same way wherever
 * they are needed: drawing it (canvas, SVG, PDF) and the edits that paint
 * it. The graph is found in units of the picture's shorter side around the
 * box's middle, so a box stretched, a preview or the full size find the
 * same faces, and a gap (% of the shorter side) means the same.
 */

/** How far from an edge a kept stroke still holds to it, in shorter sides. */
export const EDGE_REACH = 0.02;

/** What a Live Paint's graph is found from (its props, every one filled in). */
type Props = {
  path: PathData;
  placement: Placement;
  gap: number;
};

export type LivePaintLayout = {
  graph: LivePaintGraph;
  /** A point in 0–1 of the box in the graph's units. */
  toGraph: (point: PathXY) => PathXY;
  /** A point in the graph's units in 0–1 of the box. */
  toBox: (point: PathXY) => PathXY;
  /** The picture's shorter side, in pixels: the graph's unit. */
  short: number;
};

/** A Live Paint's faces and edges, in a picture `image` pixels big. */
export function livePaintLayout(
  props: Record<string, unknown>,
  image: Size,
): LivePaintLayout {
  const { path, placement, gap } = props as Props;
  const box = placementBox(placement, image);
  const short = Math.min(image.width, image.height) || 1;
  const sx = box.width / short || 1e-9;
  const sy = box.height / short || 1e-9;
  const toGraph = (point: PathXY) => ({
    x: (point.x - 0.5) * sx,
    y: (point.y - 0.5) * sy,
  });
  const toBox = (point: PathXY) => ({
    x: point.x / sx + 0.5,
    y: point.y / sy + 0.5,
  });
  return {
    graph: livePaintGraph(mapPath(path, toGraph), { gap: gap / 100 }),
    toGraph,
    toBox,
    short,
  };
}

/** Kept colors' points in the graph's units. */
export const marksIn = (
  marks: readonly LivePaintMark[],
  toGraph: (point: PathXY) => PathXY,
): LivePaintMark[] => marks.map((mark) => ({ ...mark, ...toGraph(mark) }));
