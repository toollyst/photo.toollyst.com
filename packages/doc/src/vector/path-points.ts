import {
  addMidpoints,
  addPoint,
  boxToImage,
  carriedAlong,
  cutPath,
  deletePoint,
  erasePathAlong,
  extendSubpath,
  imageToBox,
  joinEnds,
  type LivePaintMark,
  liquifyPathAlong,
  mapPath,
  mapPoint,
  materialize,
  movePoints,
  openEnds,
  type PathData,
  type PathEnd,
  type PathPoint,
  type PathXY,
  type Placement,
  pathExtent,
  pathInto,
  reversePath,
  type Size,
  setPointSmooth,
  setSubpathClosed,
  smoothPathAlong,
  type VectorLiquifyOptions,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, withoutSteps } from '../edit';
import { MIN_SIDE } from '../layers/place';
import { isStepLocked, isStepOn, PATH_TOOL, TEXT_TOOL } from '../read';
import { pathFits } from '../text/text-path';
import { LIVE_PAINT_TOOL } from './live-paint';
import { convertToPath, isShapeStep, outlineOf, shapeAsPath } from './paths';

/*
 * Editing a path layer's points, as the pen and direct selection do in
 * Illustrator: the engine's path operations (core/path-edit) as edits of a
 * photo, one undo each. Points are by place: subpath and point index, as
 * `get_photo` and the canvas count them.
 */

/**
 * A path step's path and box; with `livePaint`, a Live Paint's paths too
 * (their points edited in place, its box as it is). Null for any other step.
 */
export function pathStepOf(
  photo: PhotoDocument,
  stepId: string,
  livePaint = false,
): { step: Step; path: PathData; placement: Placement } | null {
  const step = photo.steps.find((each) => each.id === stepId);
  return step ? pathOf(step, livePaint) : null;
}

/** `pathStepOf` for a step in hand. */
function pathOf(
  step: Step,
  livePaint = false,
): { step: Step; path: PathData; placement: Placement } | null {
  // The line a text runs along has points as any other.
  const ok =
    step.toolId === PATH_TOOL ||
    (livePaint && step.toolId === LIVE_PAINT_TOOL) ||
    (livePaint && step.toolId === TEXT_TOOL);
  const tool = ok ? getTool(step.toolId) : undefined;
  if (!tool) return null;
  const [layer] = materialize(tool, step);
  if (!layer) return null;
  if (step.toolId === TEXT_TOOL) {
    const { path, position, repeat } = layer.props;
    if (position !== 'free' || repeat === true) return null;
    if (!(path as PathData | undefined)?.length) return null;
  }
  return {
    step,
    path: layer.props.path as PathData,
    placement: layer.props.placement as Placement,
  };
}

/** One change to a path's points. */
export type PathPointEdit =
  /** A point on segment `segment` (from point `segment` to the next), at `t` (0–1) along it. */
  | { action: 'add_point'; subpath: number; segment: number; t: number }
  | { action: 'delete_point'; subpath: number; point: number }
  /** The scissors: a closed subpath opens at the point, an open one splits in two there. */
  | { action: 'cut'; subpath: number; point: number }
  /** Joins an open end to another (the same subpath's other end closes it). */
  | {
      action: 'join';
      subpath: number;
      end: PathEnd;
      to: { subpath: number; end: PathEnd };
    }
  /** The whole path, or one subpath, the other way round. */
  | { action: 'reverse'; subpath: number | null }
  | { action: 'close' | 'open'; subpath: number }
  /** A point made smooth (its handles in one line) or a corner (no handles), as the anchor point tool does. */
  | { action: 'smooth' | 'corner'; subpath: number; point: number };

const LABELS: Record<PathPointEdit['action'], string> = {
  add_point: 'Add point',
  delete_point: 'Delete point',
  cut: 'Cut path',
  join: 'Join path ends',
  reverse: 'Reverse path',
  close: 'Close path',
  open: 'Open path',
  smooth: 'Smooth point',
  corner: 'Corner point',
};

function changed(path: PathData, edit: PathPointEdit): PathData | null {
  switch (edit.action) {
    case 'add_point':
      return addPoint(path, edit.subpath, edit.segment, edit.t);
    case 'delete_point':
      return deletePoint(path, edit.subpath, edit.point);
    case 'cut':
      return cutPath(path, edit.subpath, edit.point);
    case 'join':
      return joinEnds(path, { subpath: edit.subpath, end: edit.end }, edit.to);
    case 'reverse':
      return reversePath(path, edit.subpath);
    case 'close':
    case 'open':
      return setSubpathClosed(path, edit.subpath, edit.action === 'close');
    case 'smooth':
    case 'corner':
      return setPointSmooth(
        path,
        edit.subpath,
        edit.point,
        edit.action === 'smooth',
      );
  }
}

const withPath = (
  photo: PhotoDocument,
  step: Step,
  values: Record<string, unknown>,
  label: string,
): Edit<string> => ({
  label,
  steps: photo.steps.map((each) =>
    each.id === step.id
      ? { ...each, values: { ...each.values, ...values } }
      : each,
  ),
  selection: { kind: 'step', stepId: step.id },
  result: step.id,
});

/**
 * One change to a path layer's points (`PathPointEdit`). One undo; the
 * result is the path's id. Null when the step is not a path, there is no
 * such point, or nothing would be left.
 */
export function editPathPoints(
  photo: PhotoDocument,
  stepId: string,
  edit: PathPointEdit,
): Edit<string> | null {
  const found = pathStepOf(photo, stepId, true);
  if (!found) return null;
  const path = changed(found.path, edit);
  if (!path?.length || !pathFits(path)) return null;
  return withPath(photo, found.step, { path }, LABELS[edit.action]);
}

/** A little over the smallest side a box has, so it never clamps. */
const LEAST = MIN_SIDE * 1.01;

/**
 * The path refitted in its box: the box just around the points, so its
 * handles and the Layers' bounds hug what it draws. It keeps its turn, its
 * mirroring and its slant as they are, to the last digit: every point
 * stays where it was on the picture.
 */
function refit(path: PathData, placement: Placement, frame: Size) {
  const drawn = pathExtent(path);
  const wide = Math.max(drawn.width, LEAST / placement.width);
  const high = Math.max(drawn.height, LEAST / placement.height);
  const rect = {
    x: drawn.x - (wide - drawn.width) / 2,
    y: drawn.y - (high - drawn.height) / 2,
    width: wide,
    height: high,
  };
  const middle = boxToImage(
    { x: rect.x + wide / 2, y: rect.y + high / 2 },
    placement,
    frame,
  );
  const width = wide * placement.width;
  const height = high * placement.height;
  return {
    path: pathInto(path, rect),
    placement: {
      ...placement,
      x: middle.x - width / 2,
      y: middle.y - height / 2,
      width,
      height,
    },
  };
}

/** A path's points carried from one layer's box into another's. */
function between(path: PathData, from: Placement, to: Placement, frame: Size) {
  return mapPath(path, (p) =>
    imageToBox(boxToImage(p, from, frame), to, frame),
  );
}

/**
 * Two path layers' open ends joined into one path (Illustrator's Join):
 * `b`'s subpath goes into `a`'s path, its ends meeting `a`'s, and leaves its
 * own layer (which goes, with its board, when nothing is left on it). The
 * same layer twice joins two of its subpaths. `frame` is the picture the
 * layers draw on, in pixels. One undo; the result is `a`'s id.
 */
export function joinPaths(
  photo: PhotoDocument,
  a: { stepId: string; subpath: number; end: PathEnd },
  b: { stepId: string; subpath: number; end: PathEnd },
  frame: Size,
): Edit<string> | null {
  if (a.stepId === b.stepId) {
    return editPathPoints(photo, a.stepId, {
      action: 'join',
      subpath: a.subpath,
      end: a.end,
      to: { subpath: b.subpath, end: b.end },
    });
  }
  const first = pathStepOf(photo, a.stepId);
  const second = pathStepOf(photo, b.stepId);
  const moved = second?.path[b.subpath];
  if (!first || !second || !moved) return null;
  const brought = between([moved], second.placement, first.placement, frame);
  const together = [...first.path, ...brought];
  const joined = joinEnds(
    together,
    { subpath: a.subpath, end: a.end },
    { subpath: first.path.length, end: b.end },
  );
  if (!joined || !pathFits(joined)) return null;
  const fitted = refit(joined, first.placement, frame);
  const rest = second.path.filter((_, i) => i !== b.subpath);
  const joinedSteps = photo.steps.map((step) => {
    if (step.id === first.step.id) {
      return { ...step, values: { ...step.values, ...fitted } };
    }
    if (step.id === second.step.id && rest.length) {
      return { ...step, values: { ...step.values, path: rest } };
    }
    return step;
  });
  return {
    label: 'Join paths',
    // With nothing left of it, `b`'s layer goes, and its board if emptied.
    steps: withoutSteps(
      { ...photo, steps: joinedSteps },
      rest.length ? [] : [second.step.id],
    ),
    selection: { kind: 'step', stepId: first.step.id },
    result: first.step.id,
  };
}

/**
 * An open subpath of a path layer carried on by the pen from one of its
 * ends: `points` are in 0–1 units of the picture, the first one the end the
 * pen started on (with the handles the pen gave it). With `close` the last
 * joins the subpath's other end. The box grows around the new points. One
 * undo; the result is the path's id.
 */
export function extendPath(
  photo: PhotoDocument,
  stepId: string,
  {
    subpath,
    end,
    points,
    close = false,
  }: { subpath: number; end: PathEnd; points: PathPoint[]; close?: boolean },
  frame: Size,
): Edit<string> | null {
  const found = pathStepOf(photo, stepId);
  if (!found || !points.length) return null;
  const toBox = (p: PathXY) => imageToBox(p, found.placement, frame);
  const inBox = points.map((point) => mapPoint(point, toBox));
  const extended = extendSubpath(found.path, subpath, end, inBox, close);
  if (!extended || !pathFits(extended)) return null;
  return withPath(
    photo,
    found.step,
    refit(extended, found.placement, frame),
    'Continue path',
  );
}

/* ---------- Illustrator's Object › Path on points ---------- */

/**
 * Illustrator's Add Anchor Points: a point in the middle of every segment
 * of the paths among `ids` (a shape among them becomes a path first, as in
 * Illustrator), each drawing the same. Locked ones are left. One undo; the
 * ids changed (a shape's as a path). Null when there is none.
 */
export function addAnchorPoints(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
): Edit<string[]> | null {
  let working = photo;
  const changed: string[] = [];
  for (const id of ids) {
    const step = working.steps.find((each) => each.id === id);
    if (!step || isStepLocked(working, step)) continue;
    let pathId = id;
    if (isShapeStep(step)) {
      const made = convertToPath(working, id, frame);
      if (!made) continue;
      working = { ...working, steps: made.steps };
      pathId = made.result;
    }
    const found = pathStepOf(working, pathId);
    if (!found) continue;
    const path = addMidpoints(found.path);
    if (!pathFits(path)) continue;
    working = {
      ...working,
      steps: withPath(working, found.step, { path }, '').steps,
    };
    changed.push(pathId);
  }
  if (!changed.length) return null;
  return {
    label: 'Add anchor points',
    steps: working.steps,
    selection: { kind: 'step', stepId: changed[changed.length - 1] },
    result: changed,
  };
}

/** A point of a path layer: its subpath and its place in it. */
export type PathPointAt = { stepId: string; subpath: number; point: number };

/**
 * Illustrator's Average: the points given, of one path layer or several,
 * moved to where they are on average on the picture: to one height
 * (`horizontal`), one place across (`vertical`) or one point (`both`),
 * their handles with them. One undo; the paths' ids. Null for fewer than
 * two points that are there.
 */
export function averagePoints(
  photo: PhotoDocument,
  points: readonly PathPointAt[],
  axis: 'horizontal' | 'vertical' | 'both',
  frame: Size,
): Edit<string[]> | null {
  const layers = new Map<
    string,
    { found: NonNullable<ReturnType<typeof pathStepOf>>; at: PathPointAt[] }
  >();
  for (const at of points) {
    const found = pathStepOf(photo, at.stepId);
    if (!found?.path[at.subpath]?.points[at.point]) continue;
    if (isStepLocked(photo, found.step)) continue;
    const layer = layers.get(at.stepId) ?? { found, at: [] };
    layer.at.push(at);
    layers.set(at.stepId, layer);
  }
  const placed = [...layers.values()].flatMap(({ found, at }) => {
    const { path } = inPixels(found, frame);
    return at.map((one) => path[one.subpath].points[one.point]);
  });
  if (placed.length < 2) return null;
  const mean = (key: 'x' | 'y') =>
    placed.reduce((sum, p) => sum + p[key], 0) / placed.length;
  const to = {
    ...(axis !== 'horizontal' ? { x: mean('x') } : {}),
    ...(axis !== 'vertical' ? { y: mean('y') } : {}),
  };
  let steps = photo.steps;
  for (const { found, at } of layers.values()) {
    const { path, back } = inPixels(found, frame);
    const moved = back(movePoints(path, at, to));
    if (!pathFits(moved)) return null;
    const values = refit(moved, found.placement, frame);
    steps = steps.map((step) =>
      step.id === found.step.id
        ? { ...step, values: { ...step.values, ...values } }
        : step,
    );
  }
  const ids = [...layers.keys()];
  return {
    label: 'Average points',
    steps,
    selection: { kind: 'step', stepId: ids[ids.length - 1] },
    result: ids,
  };
}

/* ---------- Illustrator's hand tools on paths ---------- */

/** A drag over the picture: its points (0–1 of the picture) and the tool's size (% of the shorter side). */
export type PathDrag = {
  points: readonly PathXY[];
  /** The tool's width, % of the picture's shorter side. */
  size: number;
};

/** The path layers a hand tool works on: shown and unlocked, or `ids` of them. */
function handPaths(photo: PhotoDocument, ids?: readonly string[] | null) {
  const wanted = ids ? new Set(ids) : null;
  return photo.steps.flatMap((step) => {
    if (step.toolId !== PATH_TOOL) return [];
    if (wanted ? !wanted.has(step.id) : !isStepOn(photo, step)) return [];
    if (isStepLocked(photo, step)) return [];
    const found = pathOf(step);
    return found ? [found] : [];
  });
}

/** A path layer's path in pixels of the picture, and the way back. */
function inPixels(
  found: { path: PathData; placement: Placement },
  frame: Size,
) {
  const toPixels = (p: PathXY) => {
    const at = boxToImage(p, found.placement, frame);
    return { x: at.x * frame.width, y: at.y * frame.height };
  };
  const back = (p: PathXY) =>
    imageToBox(
      { x: p.x / frame.width, y: p.y / frame.height },
      found.placement,
      frame,
    );
  return {
    path: mapPath(found.path, toPixels),
    back: (path: PathData) => mapPath(path, back),
  };
}

/**
 * The points of a path layer, or of a shape's outline, in pixels of the
 * picture `frame` big, as a hand edits them there; with `livePaint`, a
 * Live Paint's lines too. Null for any other layer.
 */
export function pathOnPicture(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
  livePaint = false,
): PathData | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const found = step && pathOf(step, livePaint);
  if (found) return inPixels(found, frame).path;
  return isShapeStep(step) ? outlineInPixels(step, frame) : null;
}

/**
 * The line of a path layer or a shape as 0–1 of the picture: for a layer
 * whose own path lies on the picture itself (a flame) to start along it.
 * Null for any other layer.
 */
export function lineOnPicture(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
): PathData | null {
  const path = pathOnPicture(photo, stepId, frame);
  return (
    path &&
    mapPath(path, ({ x, y }) => ({ x: x / frame.width, y: y / frame.height }))
  );
}

/** A shape's outline in pixels of the picture; null for what has none. */
export function outlineInPixels(step: Step, frame: Size): PathData | null {
  const outline = outlineOf(step, frame);
  return (
    outline &&
    inPixels({ path: outline.path, placement: outline.box }, frame).path
  );
}

/**
 * A path layer's points as a hand left them, in pixels of the picture; a
 * shape becomes a path first, with its look. The box goes on hugging what
 * is drawn, and what a Live Paint has painted stays between the lines it was
 * painted between. `label` names the edit; the result is the path's id, a new one
 * for what was a shape. Null when there is no such layer, it is locked, or
 * nothing is left to draw.
 */
export function putPathOnPicture(
  photo: PhotoDocument,
  stepId: string,
  path: PathData,
  frame: Size,
  label = 'Edit points',
): Edit<string> | null {
  if (!path.length) return null;
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step || isStepLocked(photo, step)) return null;
  const own = pathOf(step, true) ? step : shapeAsPath(step, frame);
  const found = own && pathOf(own, true);
  if (!found) return null;
  const steps = photo.steps.map((each) => (each.id === stepId ? own : each));
  const was = inPixels(found, frame);
  const values = refit(was.back(path), found.placement, frame);
  return withPath(
    { ...photo, steps },
    own,
    {
      ...values,
      ...(own.toolId === LIVE_PAINT_TOOL
        ? paintedAlong(own, was.path, path, values.placement, frame)
        : {}),
    },
    label,
  );
}

/** A Live Paint's colors, each kept where its lines went. */
function paintedAlong(
  step: Step,
  before: PathData,
  after: PathData,
  box: Placement,
  frame: Size,
) {
  const tool = getTool(LIVE_PAINT_TOOL);
  const props = tool && materialize(tool, step)[0]?.props;
  if (!props) return {};
  const from = props.placement as Placement;
  const carried = (marks: LivePaintMark[]) => {
    const places = marks.map((mark) => {
      const at = boxToImage(mark, from, frame);
      return { x: at.x * frame.width, y: at.y * frame.height };
    });
    return carriedAlong(places, before, after).map(({ x, y }, i) => ({
      ...marks[i],
      ...imageToBox({ x: x / frame.width, y: y / frame.height }, box, frame),
    }));
  };
  return {
    fills: carried(props.fills as LivePaintMark[]),
    edges: carried(props.edges as LivePaintMark[]),
  };
}

const dragPixels = (drag: PathDrag, frame: Size) => ({
  points: drag.points.map((p) => ({
    x: p.x * frame.width,
    y: p.y * frame.height,
  })),
  short: Math.min(frame.width, frame.height),
});

/**
 * Edits each path layer a drag changes with `change` (in pixels): a path
 * left empty goes, the rest refitted in their boxes. One undo; the ids
 * changed are the result. Null when it changes none.
 */
function alongPaths(
  photo: PhotoDocument,
  frame: Size,
  ids: readonly string[] | null | undefined,
  label: string,
  change: (path: PathData) => PathData | null,
): Edit<string[]> | null {
  const changed = new Map<string, Record<string, unknown> | null>();
  for (const found of handPaths(photo, ids)) {
    const { path, back } = inPixels(found, frame);
    const made = change(path);
    if (!made) continue;
    if (!made.length) {
      changed.set(found.step.id, null);
      continue;
    }
    const inBox = back(made);
    if (!pathFits(inBox)) continue;
    changed.set(found.step.id, refit(inBox, found.placement, frame));
  }
  if (!changed.size) return null;
  const gone = [...changed].flatMap(([id, values]) => (values ? [] : [id]));
  const steps = photo.steps.map((step) => {
    const values = changed.get(step.id);
    return values ? { ...step, values: { ...step.values, ...values } } : step;
  });
  const kept = [...changed].flatMap(([id, values]) => (values ? [id] : []));
  return {
    label,
    steps: withoutSteps({ ...photo, steps }, gone),
    selection: kept.length
      ? { kind: 'step', stepId: kept[0] }
      : { kind: 'source' },
    result: [...changed.keys()],
  };
}

/**
 * Illustrator's Path Eraser: what the drag passes over taken out of the
 * path layers (shown and unlocked, or `ids`). A closed path opens where it
 * is cut, an open one may fall in pieces, a path erased whole goes. One
 * undo; the ids changed. Null when it passes over no path.
 */
export function erasePaths(
  photo: PhotoDocument,
  drag: PathDrag & { ids?: readonly string[] | null },
  frame: Size,
): Edit<string[]> | null {
  const { points, short } = dragPixels(drag, frame);
  const radius = (Math.max(0.05, drag.size) / 100) * short * 0.5;
  return alongPaths(photo, frame, drag.ids, 'Erase path', (path) =>
    erasePathAlong(path, points, radius),
  );
}

/**
 * Illustrator's Smooth tool: the points of the path layers the drag passes
 * over made smooth, and those the curve can lose taken out while it keeps
 * within a tolerance `smooth` sets (0 close, 100 the most; 50). One undo;
 * the ids changed. Null when it changes nothing.
 */
export function smoothPaths(
  photo: PhotoDocument,
  drag: PathDrag & { smooth?: number; ids?: readonly string[] | null },
  frame: Size,
): Edit<string[]> | null {
  const { points, short } = dragPixels(drag, frame);
  const radius = (Math.max(0.05, drag.size) / 100) * short * 0.5;
  const smooth = Math.min(100, Math.max(0, drag.smooth ?? 50));
  const tolerance = 0.5 + (smooth / 100) * 0.02 * short;
  return alongPaths(photo, frame, drag.ids, 'Smooth path', (path) =>
    smoothPathAlong(path, points, radius, tolerance),
  );
}

/** A drag of one of Illustrator's Liquify tools: the tool and its options, and the layers it works on. */
export type LiquifyDrag = PathDrag &
  Omit<VectorLiquifyOptions, 'radius'> & {
    ids?: readonly string[] | null;
    /**
     * The path each shape became, by the shape's id, kept by the caller for
     * as long as one drag goes on: done over from its start, longer each
     * time, it makes the same paths.
     */
    made?: Map<string, Step>;
  };

/**
 * Illustrator's Liquify tools (Warp, Twirl, Pucker, Bloat, Scallop,
 * Crystallize, Wrinkle): the path layers and shapes (shown and unlocked,
 * or `ids` of them) the brush reaches, moved by the drag; a shape reached
 * becomes a path, as in Illustrator. One undo; the ids changed. Null when
 * the brush reaches nothing.
 */
export function liquifyPaths(
  photo: PhotoDocument,
  { points: given, size, ids, made: before, ...options }: LiquifyDrag,
  frame: Size,
): Edit<string[]> | null {
  const { points, short } = dragPixels({ points: given, size }, frame);
  const radius = (Math.max(0.05, size) / 100) * short * 0.5;
  // The shapes as paths first; those the brush misses go back as they were.
  const wanted = ids ? new Set(ids) : null;
  /** The path each shape became, by the shape's id. */
  const paths = new Map<string, Step>();
  /** The shape each path was, by the path's id. */
  const shapes = new Map<string, Step>();
  for (const step of photo.steps) {
    if (!isShapeStep(step) || isStepLocked(photo, step)) continue;
    if (wanted ? !wanted.has(step.id) : !isStepOn(photo, step)) continue;
    const path = before?.get(step.id) ?? shapeAsPath(step, frame);
    if (!path) continue;
    before?.set(step.id, path);
    paths.set(step.id, path);
    shapes.set(path.id, step);
  }
  const working = paths.size
    ? { ...photo, steps: photo.steps.map((step) => paths.get(step.id) ?? step) }
    : photo;
  const newId = (id: string) => paths.get(id)?.id ?? id;
  const made = alongPaths(working, frame, ids?.map(newId), 'Liquify', (path) =>
    liquifyPathAlong(path, points, { ...options, radius }),
  );
  if (!made) return null;
  const changed = new Set(made.result);
  const { selection } = photo;
  const now = selection.kind === 'step' ? newId(selection.stepId) : null;
  return {
    ...made,
    // What was selected is selected still, a path now.
    selection:
      now && changed.has(now) ? { kind: 'step', stepId: now } : selection,
    steps: made.steps.map((step) => {
      const shape = shapes.get(step.id);
      return shape && !changed.has(step.id) ? shape : step;
    }),
  };
}

/**
 * Illustrator's Join tool: a scrub over the gap between two open ends
 * joins them (with a straight segment, or into one point where they meet);
 * the two ends nearest where the scrub began and ended, of the path layers
 * shown and unlocked, within the tool's size of it. Ends of one subpath
 * close it. One undo; the path's id. Null when it is near fewer than two
 * ends.
 */
export function joinAlong(
  photo: PhotoDocument,
  drag: PathDrag,
  frame: Size,
): Edit<string> | null {
  const { points, short } = dragPixels(drag, frame);
  if (!points.length) return null;
  const reach = (Math.max(0.05, drag.size) / 100) * short * 0.5;
  const near = (p: PathXY) =>
    Math.min(...points.map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
  const ends = handPaths(photo).flatMap((found) => {
    const { path } = inPixels(found, frame);
    return openEnds(path).flatMap(({ subpath, end, point }) =>
      near(point) <= reach
        ? [{ stepId: found.step.id, subpath, end, at: point as PathXY }]
        : [],
    );
  });
  if (ends.length < 2) return null;
  const nearest = (to: PathXY, but?: (typeof ends)[number]) =>
    ends
      .filter((each) => each !== but)
      .reduce((best, each) =>
        Math.hypot(each.at.x - to.x, each.at.y - to.y) <
        Math.hypot(best.at.x - to.x, best.at.y - to.y)
          ? each
          : best,
      );
  const a = nearest(points[0]);
  const b = nearest(points[points.length - 1], a);
  const edit = joinPaths(photo, a, b, frame);
  return edit && { ...edit, label: 'Join' };
}
