import {
  addPoint,
  boxToImage,
  cutPath,
  deletePoint,
  extendSubpath,
  imageToBox,
  joinEnds,
  materialize,
  type PathData,
  type PathEnd,
  type PathPoint,
  type PathXY,
  type Placement,
  pathExtent,
  pathInto,
  reversePath,
  type Size,
  setSubpathClosed,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { BOARD_TOOL } from './read';
import { pathFits, turnedPlacement } from './text-path';

/*
 * Editing a path layer's points, as the pen and direct selection do in
 * Illustrator: the engine's path operations (core/path-edit) as edits of a
 * photo, one undo each. Points are by place: subpath and point index, as
 * `get_photo` and the canvas count them.
 */

const PATH = 'layer:path';

/** A path step's path and box. Null for any other step. */
export function pathStepOf(
  photo: PhotoDocument,
  stepId: string,
): { step: Step; path: PathData; placement: Placement } | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const tool = step?.toolId === PATH ? getTool(PATH) : undefined;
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
  | { action: 'close' | 'open'; subpath: number };

const LABELS: Record<PathPointEdit['action'], string> = {
  add_point: 'Add point',
  delete_point: 'Delete point',
  cut: 'Cut path',
  join: 'Join path ends',
  reverse: 'Reverse path',
  close: 'Close path',
  open: 'Open path',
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
  const found = pathStepOf(photo, stepId);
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
  const local = path.map(({ closed, points }) => ({
    closed,
    points: points.map((point) => {
      const px = (p: PathXY) => ({
        x: (p.x - 0.5) * width,
        y: (p.y - 0.5) * height,
      });
      return {
        ...px(point),
        ...(point.in ? { in: px(point.in) } : {}),
        ...(point.out ? { out: px(point.out) } : {}),
      };
    }),
  }));
  const fitted = turnedPlacement(
    pathExtent(local),
    {
      cx: (placement.x + placement.width / 2) * frame.width,
      cy: (placement.y + placement.height / 2) * frame.height,
      angle: (placement.rotation * Math.PI) / 180,
    },
    frame,
  );
  return { path: pathInto(local, fitted.rect), placement: fitted.placement };
}

/** A path's points carried from one layer's box into another's. */
function between(path: PathData, from: Placement, to: Placement, frame: Size) {
  const map = (p: PathXY) => imageToBox(boxToImage(p, from, frame), to, frame);
  return path.map(({ closed, points }) => ({
    closed,
    points: points.map((point) => ({
      ...map(point),
      ...(point.in ? { in: map(point.in) } : {}),
      ...(point.out ? { out: map(point.out) } : {}),
    })),
  }));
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
  const board = second.step.groupId;
  const emptied =
    !rest.length &&
    !!board &&
    !!photo.groups[board]?.board &&
    board !== first.step.groupId &&
    photo.steps.every(
      (step) =>
        step.groupId !== board ||
        step.toolId === BOARD_TOOL ||
        step.id === second.step.id,
    );
  const steps = photo.steps.flatMap((step) => {
    if (step.id === first.step.id) {
      return [{ ...step, values: { ...step.values, ...fitted } }];
    }
    if (step.id === second.step.id) {
      return rest.length
        ? [{ ...step, values: { ...step.values, path: rest } }]
        : [];
    }
    if (emptied && step.groupId === board && step.toolId === BOARD_TOOL)
      return [];
    return [step];
  });
  return {
    label: 'Join paths',
    steps,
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
  if (!found || points.length < 2) return null;
  const toBox = (p: PathXY) => imageToBox(p, found.placement, frame);
  const inBox = points.map((point) => ({
    ...toBox(point),
    ...(point.in ? { in: toBox(point.in) } : {}),
    ...(point.out ? { out: toBox(point.out) } : {}),
  }));
  const extended = extendSubpath(found.path, subpath, end, inBox, close);
  if (!extended || !pathFits(extended)) return null;
  return withPath(
    photo,
    found.step,
    refit(extended, found.placement, frame),
    'Continue path',
  );
}
