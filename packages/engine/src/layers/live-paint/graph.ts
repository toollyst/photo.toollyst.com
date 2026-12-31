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

/** Between 0–1 of a box and the graph's units. */
function unitsOf(placement: Placement, image: Size) {
  const box = placementBox(placement, image);
  const short = Math.min(image.width, image.height) || 1;
  const sx = box.width / short || 1e-9;
  const sy = box.height / short || 1e-9;
  return {
    short,
    toGraph: (point: PathXY) => ({
      x: (point.x - 0.5) * sx,
      y: (point.y - 0.5) * sy,
    }),
    toBox: (point: PathXY) => ({
      x: point.x / sx + 0.5,
      y: point.y / sy + 0.5,
    }),
  };
}

/** What a graph is worked out from: paths in its own units, and the widest gap closed. */
export type LivePaintDrawing = { path: PathData; gap: number };

/** The last few worked out, the latest last: a drawing painted face by face is the same drawing. */
const kept = new Map<string, LivePaintGraph>();
const MOST = 6;

const number = new Float64Array(1);
const bits = new Uint32Array(number.buffer);

/** What tells one drawing from another: asked for at every move of a hand that paints, so every number in it goes into two sums, not into words. */
export function keyOfDrawing({ path, gap }: LivePaintDrawing): string {
  let [a, b, count] = [0x811c9dc5, 0x9e3779b9, 0];
  const add = (value: number) => {
    number[0] = value;
    a = Math.imul(a ^ bits[0], 0x01000193);
    a = Math.imul(a ^ bits[1], 0x01000193);
    b = Math.imul((b << 13) ^ (b >>> 19) ^ bits[1], 0x85ebca6b);
    b = Math.imul((b << 13) ^ (b >>> 19) ^ bits[0], 0xc2b2ae35);
    count++;
  };
  const at = (point: PathXY | null | undefined) => {
    add(point ? 1 : 0);
    if (!point) return;
    add(point.x);
    add(point.y);
  };
  add(gap);
  for (const { closed, points } of path) {
    add(closed ? 1 : 0);
    add(points.length);
    for (const point of points) {
      at(point);
      at(point.in);
      at(point.out);
    }
  }
  return `${count} ${a >>> 0} ${b >>> 0}`;
}

function keep(key: string, graph: LivePaintGraph) {
  kept.delete(key);
  kept.set(key, graph);
  for (const old of kept.keys()) {
    if (kept.size <= MOST) break;
    kept.delete(old);
  }
  return graph;
}

function graphOf(drawing: LivePaintDrawing): LivePaintGraph {
  const key = keyOfDrawing(drawing);
  return keep(
    key,
    kept.get(key) ?? livePaintGraph(drawing.path, { gap: drawing.gap }),
  );
}

/** Whether a drawing's graph is at hand, not to be worked out. */
export const hasLivePaintGraph = (drawing: LivePaintDrawing) =>
  kept.has(keyOfDrawing(drawing));

/** Takes a graph worked out elsewhere (a worker), so that no one here has to. */
export function keepLivePaintGraph(
  drawing: LivePaintDrawing,
  graph: LivePaintGraph,
) {
  keep(keyOfDrawing(drawing), graph);
}

/** The drawing a Live Paint's graph is worked out from, in a picture `image` pixels big. */
export function livePaintDrawing(
  props: Record<string, unknown>,
  image: Size,
): LivePaintDrawing {
  const { path, placement, gap } = props as Props;
  const { toGraph } = unitsOf(placement, image);
  return { path: mapPath(path, toGraph), gap: gap / 100 };
}

/** A Live Paint's faces and edges, in a picture `image` pixels big. */
export function livePaintLayout(
  props: Record<string, unknown>,
  image: Size,
): LivePaintLayout {
  const drawing = livePaintDrawing(props, image);
  return {
    graph: graphOf(drawing),
    ...unitsOf((props as Props).placement, image),
  };
}

/** Kept colors' points in the graph's units. */
export const marksIn = (
  marks: readonly LivePaintMark[],
  toGraph: (point: PathXY) => PathXY,
): LivePaintMark[] => marks.map((mark) => ({ ...mark, ...toGraph(mark) }));
