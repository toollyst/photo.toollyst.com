import {
  boxToImage,
  EDGE_REACH,
  edgeAt,
  faceAt,
  faceFillOf,
  faceMarks,
  imageToBox,
  isVariableWidth,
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
  pathHolds,
  type Size,
  sameData,
  strokedEdges,
  type WidthPoint,
  type WidthProfile,
} from '@photo/engine';
import { getTool, stepName } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { chained, type Edit, replaceStep, withoutSteps } from '../edit';
import { addBoard, moveGroupTo } from '../edits';
import { placePath } from '../layers/place';
import { withinRange } from '../prop-range';
import {
  boardOf,
  groupChain,
  groupSpan,
  isStepLocked,
  isStepOn,
  onlyThingOn,
  PATH_TOOL,
} from '../read';
import { pathFits } from '../text/text-path';
import { hasLiveOutline, isBrushed } from './live-effects';
import { fillShows, named, outlineOf, propsOf } from './paths';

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

/** What a layer made for one is called. */
const NAME = 'Live paint';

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

/** What a face is painted with: a color, or a gradient or a pattern that starts from it (`LivePaintMark.fill`). */
export type FacePaint = Pick<LivePaintMark, 'color' | 'fill'>;

const HEX = /^#[0-9a-f]{6}$/i;

/** What a shape is filled with, as a face of a Live Paint has it. */
function paintIn(props: Record<string, unknown>): FacePaint | null {
  if (!fillShows(props)) return null;
  const color = String(props.fill);
  const plain = { color: HEX.test(color) ? color : '#000000' };
  const fill = faceFillOf(props);
  if (fill) return { ...plain, fill };
  return HEX.test(color) ? plain : null;
}

/** The mark of a face painted so, at a place inside it. */
const markOf = (at: PathXY, { color, fill }: FacePaint): LivePaintMark => ({
  ...at,
  color,
  ...(fill ? { fill } : {}),
});

type Stroke = { color: string; width: number };

/** What goes into a Live Paint: its paths (pixels of the frame), and its paint at a point. */
type Source = {
  step: Step;
  path: PathData;
  /** The fill it has at a point (pixels), if any. */
  fillAt(point: PathXY): FacePaint | null;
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
  const paint = paintIn(outline.props);
  const stroke = strokeOf(outline.props);
  return {
    step,
    path,
    fillAt: (point) =>
      paint && pathHolds(path, point, outline.fillRule) ? paint : null,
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
  const paints = faceMarks(graph, inGraph(props.fills as LivePaintMark[]));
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
    fillAt: (point) => paints.get(faceAt(graph, at(point))) ?? null,
    strokeAt: (point) => strokes[edgeAt(graph, at(point), EDGE_REACH)] ?? null,
    gap: Number(props.gap) || 0,
  };
}

/** What of a line an edge of a Live Paint can't be: drawn by a brush or by a pen's weight, dashed, graded, bent, or one of several. */
export function losesInLivePaint(photo: PhotoDocument, id: string): boolean {
  const step = photo.steps.find((each) => each.id === id);
  if (!step || isLivePaintStep(step)) return false;
  const props = propsOf(step);
  if (!props) return false;
  const lined = props.shape === 'line' || Number(props.strokeWidth) > 0;
  return (
    hasLiveOutline(step) ||
    (props.appearance as unknown[] | undefined)?.length !== 0 ||
    (lined &&
      (isBrushed(step) ||
        props.strokeGradient !== 'none' ||
        (props.dash ?? 'solid') !== 'solid' ||
        (props.arrowStart ?? 'none') !== 'none' ||
        (props.arrowEnd ?? 'none') !== 'none' ||
        isVariableWidth(
          (props.widthProfile ?? 'uniform') as WidthProfile,
          (props.widthPoints ?? []) as WidthPoint[],
        )))
  );
}

/** What of the photo a Live Paint is made of: the shapes, paths and Live Paints among `ids`, shown and not locked. */
function sourcesOf(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
): Source[] {
  const sources: Source[] = [];
  for (const step of named(photo, ids)) {
    if (isStepLocked(photo, step) || !isStepOn(photo, step)) continue;
    const live = livePaintOf(photo, step.id);
    const source = live
      ? livePaintSource(step, live.props, frame)
      : shapeSource(step, frame);
    if (source) sources.push(source);
  }
  return sources;
}

/** Their paths as one, in a box, before anything is painted; null when there is none, or more than a layer holds. */
function gathered(sources: readonly Source[], frame: Size) {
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
  return {
    owner,
    values: {
      path,
      placement: placed.placement,
      gap: Math.max(...sources.map((source) => source.gap)),
    },
  };
}

/** The lines a Live Paint of these would have (`makeLivePaint`): what its faces are worked out from, before it is one. */
export const livePaintLines = (
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
  gap?: number,
) => {
  const values = gathered(sourcesOf(photo, ids, frame), frame)?.values;
  return values ? { ...values, gap: gap ?? values.gap } : null;
};

/**
 * Make Live Paint: the shapes and paths among `ids` (steps, or a layer's
 * group for what is on it; shown and not locked) as one Live Paint in the
 * bottom one's place. Every face takes the fill of the topmost of them
 * filled over it, every edge the stroke of the one it comes from. A Live
 * Paint among them is merged in (Merge Live Paint): its paths join, and
 * what it painted stays where it was. With `keep` the lines stay the
 * layers they are, drawn as they were, over a Live Paint of their faces
 * alone right under them, which takes their fills. One undo; the result is
 * the Live Paint's id. Null when none of them has an outline.
 */
export function makeLivePaint(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
  { keep = false, gap }: { keep?: boolean; gap?: number } = {},
): Edit<string> | null {
  const sources = sourcesOf(photo, ids, frame);
  if (!sources.length) return null;
  const made = gathered(sources, frame);
  if (!made) return null;
  const { owner } = made;
  const values = { ...made.values, gap: gap ?? made.values.gap };
  const { graph, toBox } = livePaintLayout(values, frame);
  const toPicture = (point: PathXY) => {
    const at = boxToImage(toBox(point), values.placement, frame);
    return { x: at.x * frame.width, y: at.y * frame.height };
  };
  const top = [...sources].reverse();
  const fills: LivePaintMark[] = [];
  for (const face of graph.faces) {
    const at = toPicture(face.inside);
    for (const source of top) {
      const paint = source.fillAt(at);
      if (!paint) continue;
      fills.push(markOf(toBox(face.inside), paint));
      break;
    }
  }
  const strokes = graph.edges.map((edge) => {
    const source = sources[owner[edge.subpath]];
    // A line kept is drawn by its own layer.
    if (!source || (keep && !isLivePaintStep(source.step))) return null;
    return source.strokeAt(toPicture(edge.mid));
  });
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
  const paint = {
    ...values,
    fills,
    edges,
    edgeWidth: plain?.width ?? 0,
    edgeColor: plain?.color ?? '#000000',
  };
  const lines = sources.filter(({ step }) => !isLivePaintStep(step));
  if (keep && lines.length) {
    return underLines(photo, {
      paint,
      bottom,
      lines: lines.map(({ step }) => step.id),
      gone: sources.flatMap(({ step }) =>
        isLivePaintStep(step) ? [step.id] : [],
      ),
    });
  }
  const layer = replaceStep(bottom, LIVE_PAINT_TOOL, paint);
  const steps = withoutSteps(
    {
      ...photo,
      steps: photo.steps.map((step) => (step.id === bottom.id ? layer : step)),
    },
    sources.slice(1).map((source) => source.step.id),
  );
  // Its layer is no longer the one thing it was called by.
  const board = boardOf(photo, bottom);
  const groups =
    board &&
    board.name === stepName(bottom) &&
    onlyThingOn(photo, board.id) === bottom
      ? { ...photo.groups, [board.id]: { ...board, name: NAME } }
      : photo.groups;
  return {
    label: 'Make live paint',
    steps,
    groups,
    selection: { kind: 'step', stepId: layer.id },
    result: layer.id,
  };
}

/** A Live Paint on a layer of its own, right under the layer `bottom` is on; the lines over it lose the fills it has now, and the Live Paints it takes the place of go. */
function underLines(
  photo: PhotoDocument,
  {
    paint,
    bottom,
    lines,
    gone,
  }: {
    paint: Record<string, unknown>;
    bottom: Step;
    lines: readonly string[];
    gone: readonly string[];
  },
): Edit<string> | null {
  let made = '';
  const under = (now: PhotoDocument) => {
    const groupId = now.steps.find(({ id }) => id === made)?.groupId;
    const outer = groupChain(now.groups, bottom.groupId).at(-1);
    const at = outer
      ? groupSpan(now, outer)?.start
      : now.steps.findIndex(({ id }) => id === bottom.id);
    return groupId && at !== undefined ? moveGroupTo(now, groupId, at) : null;
  };
  const edit = chained(photo, [
    (now) => {
      const added = addBoard(
        { ...now, selection: { kind: 'output' } },
        {
          name: NAME,
          contents: [{ toolId: LIVE_PAINT_TOOL, values: paint }],
          others: [],
        },
      );
      made = added?.result ?? '';
      return added;
    },
    under,
    (now) => ({
      label: 'Make live paint',
      steps: withoutSteps(
        {
          ...now,
          steps: now.steps.map((step) =>
            lines.includes(step.id) ? unfilled(step) : step,
          ),
        },
        gone,
      ),
      selection: { kind: 'step', stepId: made },
      result: undefined,
    }),
  ]);
  return edit && { ...edit, label: 'Make live paint', result: made };
}

/** A shape or path with its lines alone. */
const unfilled = (step: Step): Step =>
  fillShows(propsOf(step) ?? {})
    ? {
        ...step,
        values: { ...step.values, fillStyle: 'solid', fill: 'transparent' },
      }
    : step;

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
 * `at` (0–1 of the picture) filled with `color`, or left empty (null);
 * with `fill` (a shape's fill values: its style and what that uses), with
 * that gradient or pattern from the color, across the face's own box. One
 * undo. Null when no face is there, or nothing changes.
 */
export function paintFace(
  photo: PhotoDocument,
  stepId: string,
  {
    at,
    color,
    fill,
  }: {
    at: PathXY;
    color: string | null;
    fill?: Record<string, unknown> | null;
  },
  frame: Size,
): Edit<true> | null {
  const found = livePaintOf(photo, stepId);
  if (!found) return null;
  const layout = layoutAt(found.props, frame);
  const face = faceAt(layout.graph, layout.at(at));
  if (face < 0) return null;
  const fills = marksOf(found.props, 'fills');
  const held = holding(layout, fills, (point) => faceAt(layout.graph, point));
  const now = fills.findLast((_, i) => held[i] === face);
  const paint = color && { color, fill: fill ? faceFillOf(fill) : null };
  if (
    paint
      ? now?.color === color && sameData(now.fill ?? null, paint.fill)
      : !now
  ) {
    return null;
  }
  const kept = fills.filter((_, i) => held[i] !== face);
  const next = paint
    ? [
        ...kept,
        markOf(layout.toBox(layout.graph.faces[face].inside), {
          color: paint.color,
          ...(paint.fill ? { fill: paint.fill } : {}),
        }),
      ]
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
  for (const [face, { color, fill }] of faceMarks(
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
      ...fill,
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
