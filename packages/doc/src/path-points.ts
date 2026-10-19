import {
  addPoint,
  boxToImage,
  cutPath,
  deletePoint,
  extendSubpath,
  imageToBox,
  joinEnds,
  mapPath,
  mapPoint,
  materialize,
  type PathData,
  type PathEnd,
  type PathPoint,
  type PathXY,
  type Placement,
  reversePath,
  type Size,
  setPointSmooth,
  setSubpathClosed,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { type Edit, withoutSteps } from './edit';
import { LIVE_PAINT_TOOL } from './live-paint';
import { placePath } from './place';
import { PATH_TOOL } from './read';
import { pathFits } from './text-path';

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
  const ok =
    step?.toolId === PATH_TOOL ||
    (livePaint && step?.toolId === LIVE_PAINT_TOOL);
  const tool = ok && step ? getTool(step.toolId) : undefined;
  if (!step || !tool) return null;
  const [layer] = materialize(tool, step);
  if (!layer) return null;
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

/**
 * The path refitted in its box: the box (keeping its turn) just around the
 * points, so its handles and the Layers' bounds hug what it draws.
 */
function refit(path: PathData, placement: Placement, frame: Size) {
  const width = placement.width * frame.width;
  const height = placement.height * frame.height;
  // Into pixels around the box's middle, unturned.
  const local = mapPath(path, (p) => ({
    x: (p.x - 0.5) * width,
    y: (p.y - 0.5) * height,
  }));
  return placePath(local, frame, {
    cx: (placement.x + placement.width / 2) * frame.width,
    cy: (placement.y + placement.height / 2) * frame.height,
    angle: (placement.rotation * Math.PI) / 180,
  });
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
