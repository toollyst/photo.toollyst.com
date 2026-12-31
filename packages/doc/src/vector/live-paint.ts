import {
  boxToImage,
  EDGE_REACH,
  edgeAt,
  faceAt,
  imageToBox,
  LIVE_PAINT_GAPS,
  type LivePaintGap,
  type LivePaintLayout,
  type LivePaintMark,
  livePaintLayout,
  MAX_LIVE_PAINT_GAP,
  mapPath,
  materialize,
  normalizePath,
  type PathData,
  type PathXY,
  type Placement,
  paintedFaces,
  pathHolds,
  type Size,
  strokedEdges,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, replaceStep, withoutSteps } from '../edit';
import { placePath } from '../layers/place';
import { withinRange } from '../prop-range';
import { isStepLocked, isStepOn, PATH_TOOL } from '../read';
import { pathFits } from '../text/text-path';
import { fillShows, named, outlineOf } from './paths';

/*
 * Illustrator's Live Paint as edits: shapes and paths made one Live Paint
 * (their faces taking the colors of the fills over them, their edges the
 * strokes they had), the Live Paint Bucket (a face filled or cleared, an
 * edge stroked or hidden, by a point on the picture), Gap Options, Expand
 * (each painted face and stroked edge a path of its own) and Release (the
 * paths back). Each one undo. `frame` is the picture the layers draw on,
 * in pixels (any scale).
 */

export const LIVE_PAINT_TOOL = 'layer:live-paint';

export const isLivePaintStep = (step: Step | undefined): step is Step =>
  step?.toolId === LIVE_PAINT_TOOL;

/** A Live Paint step and its props, every one filled in. Null for any other step. */
export function livePaintOf(
  photo: PhotoDocument,
  stepId: string,
): { step: Step; props: Record<string, unknown> } | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const tool = getTool(LIVE_PAINT_TOOL);
  if (!isLivePaintStep(step) || !tool) return null;
  const [layer] = materialize(tool, step);
  return layer ? { step, props: layer.props } : null;
}

/** A path in 0–1 of a box in pixels of `frame`. */
const inFrame = (path: PathData, box: Placement, frame: Size) =>
  mapPath(path, (point) => {
    const at = boxToImage(point, box, frame);
    return { x: at.x * frame.width, y: at.y * frame.height };
  });

/** A stroke as a key: its color and width, or none. */
const strokeKey = (stroke: { color: string; width: number } | null) =>
  stroke && stroke.width > 0 ? `${stroke.color} ${stroke.width}` : 'none';

/** What a shape or path strokes: its outline when it has one (a line always). */
function strokeOf(props: Record<string, unknown>): Stroke | null {
  const width = Number(props.strokeWidth) || 0;
  if (props.shape === 'line') {
    return { color: String(props.stroke), width: Math.max(width, 0.1) };
  }
  return width > 0 ? { color: String(props.stroke), width } : null;
}

/** A fill's one color: its own, or a gradient's first. */
function fillColor(props: Record<string, unknown>): string | null {
  if (!fillShows(props)) return null;
  const color = String(props.fill);
  return /^#[0-9a-f]{6}$/i.test(color) ? color : null;
}

type Stroke = { color: string; width: number };

/** What goes into a Live Paint: its paths (pixels of the frame), and its paint at a point. */
type Source = {
  step: Step;
  path: PathData;
  /** The fill it has at a point (pixels), if any. */
  fillAt(point: PathXY): string | null;
  /** The stroke of its line nearest a point (pixels), or none. */
  strokeAt(point: PathXY): Stroke | null;
  /** How far apart ends may be and close a face (a Live Paint's own). */
  gap: number;
};

/** A shape or path as a source: its outline, filled by its rule, stroked as it is. */
function shapeSource(step: Step, frame: Size): Source | null {
  const outline = outlineOf(step, frame);
  if (!outline) return null;
  const path = inFrame(outline.path, outline.box, frame);
  const color = fillColor(outline.props);
  const stroke = strokeOf(outline.props);
  return {
    step,
    path,
    fillAt: (point) =>
      color && pathHolds(path, point, outline.fillRule) ? color : null,
    strokeAt: () => stroke,
    gap: 0,
  };
}

/** A Live Paint as a source (Merge Live Paint): its paths, and what it painted where. */
function livePaintSource(
  step: Step,
  props: Record<string, unknown>,
  frame: Size,
): Source {
  const placement = props.placement as Placement;
  const { graph, toGraph } = livePaintLayout(props, frame);
  const inGraph = (marks: LivePaintMark[]) =>
    marks.map((mark) => ({ ...mark, ...toGraph(mark) }));
  const colors = paintedFaces(graph, inGraph(props.fills as LivePaintMark[]));
  const strokes = strokedEdges(
    graph,
    inGraph(props.edges as LivePaintMark[]),
    { color: String(props.edgeColor), width: Number(props.edgeWidth) || 0 },
    EDGE_REACH,
  );
  const at = (point: PathXY) =>
    toGraph(
      imageToBox(
        { x: point.x / frame.width, y: point.y / frame.height },
        placement,
        frame,
      ),
    );
  return {
    step,
    path: inFrame(props.path as PathData, placement, frame),
    fillAt: (point) => colors.get(faceAt(graph, at(point))) ?? null,
    strokeAt: (point) => strokes[edgeAt(graph, at(point), EDGE_REACH)] ?? null,
    gap: Number(props.gap) || 0,
  };
}

/**
 * Make Live Paint: the shapes and paths among `ids` (steps, or a layer's
 * group for what is on it; shown and not locked) as one Live Paint in the
 * bottom one's place. Every face takes the fill of the topmost of them
 * filled over it, every edge the stroke of the one it comes from. A Live
 * Paint among them is merged in (Merge Live Paint): its paths join, and
 * what it painted stays where it was. One undo; the result is the Live
 * Paint's id. Null when none of them has an outline.
 */
export function makeLivePaint(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
): Edit<string> | null {
  const sources: Source[] = [];
  for (const step of named(photo, ids)) {
    if (isStepLocked(photo, step) || !isStepOn(photo, step)) continue;
    const live = livePaintOf(photo, step.id);
    const source = live
      ? livePaintSource(step, live.props, frame)
      : shapeSource(step, frame);
    if (source) sources.push(source);
  }
  if (!sources.length) return null;
  const owner: number[] = [];
  const all: PathData = [];
  sources.forEach((source, index) => {
    for (const subpath of source.path) {
      owner.push(index);
      all.push(subpath);
    }
  });
  if (!all.length || !pathFits(all)) return null;
  const placed = placePath(all, frame);
  const path = normalizePath(placed.path);
  if (!path) return null;
  const values: Record<string, unknown> = {
    path,
    placement: placed.placement,
    gap: Math.max(...sources.map((source) => source.gap)),
  };
  const { graph, toBox } = livePaintLayout(values, frame);
  const toPicture = (point: PathXY) => {
    const at = boxToImage(toBox(point), placed.placement, frame);
    return { x: at.x * frame.width, y: at.y * frame.height };
  };
  const top = [...sources].reverse();
  const fills: LivePaintMark[] = [];
  for (const face of graph.faces) {
    const at = toPicture(face.inside);
    let color: string | null = null;
    for (const source of top) {
      color = source.fillAt(at);
      if (color) break;
    }
    if (color) fills.push({ ...toBox(face.inside), color });
  }
  const strokes = graph.edges.map(
    (edge) =>
      sources[owner[edge.subpath]]?.strokeAt(toPicture(edge.mid)) ?? null,
  );
  // The stroke most edges have is the layer's; the rest kept on their edges.
  const counts = new Map<string, number>();
  for (const stroke of strokes) {
    const key = strokeKey(stroke);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const most = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'none';
  const plain = strokes.find((stroke) => strokeKey(stroke) === most) ?? null;
  const edges: LivePaintMark[] = [];
  strokes.forEach((stroke, i) => {
    if (strokeKey(stroke) === most) return;
    edges.push({
      ...toBox(graph.edges[i].mid),
      color: stroke?.color ?? '#000000',
      width: stroke?.width ?? 0,
    });
  });
  const bottom = sources[0].step;
  const made = replaceStep(bottom, LIVE_PAINT_TOOL, {
    ...values,
    fills,
    edges,
    edgeWidth: plain?.width ?? 0,
    edgeColor: plain?.color ?? '#000000',
  });
  const steps = withoutSteps(
    {
      ...photo,
      steps: photo.steps.map((step) => (step.id === bottom.id ? made : step)),
    },
    sources.slice(1).map((source) => source.step.id),
  );
  return {
    label: 'Make live paint',
    steps,
    selection: { kind: 'step', stepId: made.id },
    result: made.id,
  };
}

/** A Live Paint's values changed, as one undo of its own. */
function withValues(
  photo: PhotoDocument,
  step: Step,
  values: Record<string, unknown>,
  label: string,
): Edit<true> {
  return {
    label,
    steps: photo.steps.map((each) =>
      each.id === step.id
        ? { ...each, values: { ...each.values, ...values } }
        : each,
    ),
    selection: { kind: 'step', stepId: step.id },
    result: true,
  };
}

/** A Live Paint's graph, and a point of the picture (0–1) in its units. */
function layoutAt(props: Record<string, unknown>, frame: Size) {
  const layout = livePaintLayout(props, frame);
  const placement = props.placement as Placement;
  return {
    ...layout,
    at: (point: PathXY) => layout.toGraph(imageToBox(point, placement, frame)),
  };
}

const marksOf = (props: Record<string, unknown>, key: 'fills' | 'edges') =>
  props[key] as LivePaintMark[];

/** The kept colors held by `face` (or `edge`) of the graph, by index. */
const holding = (
  layout: LivePaintLayout,
  marks: readonly LivePaintMark[],
  find: (point: PathXY) => number,
) => marks.map((mark) => find(layout.toGraph(mark)));

/**
 * The Live Paint Bucket on a face: the face of Live Paint `stepId` at
 * `at` (0–1 of the picture) filled with `color`, or left empty (null).
 * One undo. Null when no face is there, or nothing changes.
 */
export function paintFace(
  photo: PhotoDocument,
  stepId: string,
  { at, color }: { at: PathXY; color: string | null },
  frame: Size,
): Edit<true> | null {
  const found = livePaintOf(photo, stepId);
  if (!found) return null;
  const layout = layoutAt(found.props, frame);
  const face = faceAt(layout.graph, layout.at(at));
  if (face < 0) return null;
  const fills = marksOf(found.props, 'fills');
  const held = holding(layout, fills, (point) => faceAt(layout.graph, point));
  const now = paintedFaces(
    layout.graph,
    fills.map((mark) => ({ ...mark, ...layout.toGraph(mark) })),
  ).get(face);
  if ((now ?? null) === color) return null;
  const kept = fills.filter((_, i) => held[i] !== face);
  const next = color
    ? [...kept, { ...layout.toBox(layout.graph.faces[face].inside), color }]
    : kept;
  return withValues(photo, found.step, { fills: next }, 'Live paint bucket');
}

/**
 * The Live Paint Bucket on an edge: the edge of Live Paint `stepId`
 * nearest `at` (0–1 of the picture) stroked in `color` at `width` (% of
 * the shorter side; 0 hides it), what is left out as the layer's own
 * edges are. One undo. Null when no edge is near.
 */
export function strokeEdge(
  photo: PhotoDocument,
  stepId: string,
  { at, color, width }: { at: PathXY; color?: string; width?: number },
  frame: Size,
): Edit<true> | null {
  const found = livePaintOf(photo, stepId);
  if (!found) return null;
  const layout = layoutAt(found.props, frame);
  const find = (point: PathXY) => edgeAt(layout.graph, point, EDGE_REACH);
  const edge = find(layout.at(at));
  if (edge < 0) return null;
  const marks = marksOf(found.props, 'edges');
  const held = holding(layout, marks, find);
  const plain = Number(found.props.edgeWidth) || 0;
  const mark: LivePaintMark = {
    ...layout.toBox(layout.graph.edges[edge].mid),
    color: color ?? String(found.props.edgeColor),
    width: withinRange(
      'live-paint',
      'edgeWidth',
      width ?? (plain > 0 ? plain : 0.3),
    ),
  };
  return withValues(
    photo,
    found.step,
    { edges: [...marks.filter((_, i) => held[i] !== edge), mark] },
    'Live paint bucket',
  );
}

/**
 * Gap Options: how far apart the ends of Live Paint `stepId`'s paths may
 * be and still close a face, by size or in % of the shorter side. One undo.
 */
export function setLivePaintGap(
  photo: PhotoDocument,
  stepId: string,
  gap: LivePaintGap | number,
): Edit<true> | null {
  const found = livePaintOf(photo, stepId);
  if (!found) return null;
  const value =
    typeof gap === 'number'
      ? Math.min(MAX_LIVE_PAINT_GAP, Math.max(0, gap))
      : LIVE_PAINT_GAPS[gap];
  if (value === undefined || value === found.props.gap) return null;
  return withValues(photo, found.step, { gap: value }, 'Gap options');
}

/** Path steps in a Live Paint's place: on its layer, shown and locked as it is. */
function inPlaceOf(
  photo: PhotoDocument,
  step: Step,
  made: Record<string, unknown>[],
  label: string,
): Edit<string[]> | null {
  if (!made.length) return null;
  const steps = made.map((values) => replaceStep(step, PATH_TOOL, values));
  return {
    label,
    steps: photo.steps.flatMap((each) =>
      each.id === step.id ? steps : [each],
    ),
    selection: { kind: 'step', stepId: steps[steps.length - 1].id },
    result: steps.map((each) => each.id),
  };
}

/** A path in the Live Paint's box as a path layer's points and box. */
function placedPath(
  path: PathData,
  props: Record<string, unknown>,
  frame: Size,
) {
  return placePath(inFrame(path, props.placement as Placement, frame), frame);
}

/**
 * Expand: Live Paint `stepId` as plain paths in its place, each painted
 * face a filled path, then each stroked edge a stroked one. One undo; the
 * paths' ids are the result. Null when nothing in it is painted.
 */
export function expandLivePaint(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
): Edit<string[]> | null {
  const found = livePaintOf(photo, stepId);
  if (!found) return null;
  const { props } = found;
  const layout = livePaintLayout(props, frame);
  const { graph, toBox } = layout;
  const box = (path: PathData) => mapPath(path, toBox);
  const made: Record<string, unknown>[] = [];
  for (const [face, color] of paintedFaces(
    graph,
    marksOf(props, 'fills').map((mark) => ({
      ...mark,
      ...layout.toGraph(mark),
    })),
  )) {
    const placed = placedPath(box(graph.faces[face].path), props, frame);
    made.push({
      ...placed,
      fillStyle: 'solid',
      fill: color,
      fillRule: 'evenodd',
      strokeWidth: 0,
    });
  }
  const strokes = strokedEdges(
    graph,
    marksOf(props, 'edges').map((mark) => ({
      ...mark,
      ...layout.toGraph(mark),
    })),
    { color: String(props.edgeColor), width: Number(props.edgeWidth) || 0 },
    EDGE_REACH,
  );
  strokes.forEach((stroke, edge) => {
    if (!stroke) return;
    const placed = placedPath(box([graph.edges[edge].path]), props, frame);
    made.push({
      ...placed,
      fillStyle: 'solid',
      fill: 'transparent',
      stroke: stroke.color,
      strokeWidth: stroke.width,
      join: 'miter',
      cap: 'round',
    });
  });
  if (made.some((values) => !pathFits(values.path as PathData))) return null;
  return inPlaceOf(photo, found.step, made, 'Expand live paint');
}

/**
 * Release: Live Paint `stepId`'s paths back as paths of their own, one a
 * subpath, outlined as its edges are (a thin black line when they are
 * hidden) and not filled, as Illustrator gives them back. One undo; the
 * paths' ids are the result.
 */
export function releaseLivePaint(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
): Edit<string[]> | null {
  const found = livePaintOf(photo, stepId);
  if (!found) return null;
  const { props } = found;
  const width = Number(props.edgeWidth) || 0;
  const made = (props.path as PathData).map((subpath) => ({
    ...placedPath([subpath], props, frame),
    fillStyle: 'solid',
    fill: 'transparent',
    fillRule: 'evenodd',
    stroke: width > 0 ? String(props.edgeColor) : '#000000',
    strokeWidth: width > 0 ? width : 0.1,
  }));
  return inPlaceOf(photo, found.step, made, 'Release live paint');
}
