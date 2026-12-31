import {
  boxToImage,
  type FormValues,
  getLayerSpec,
  layerKindOf,
  mapPath,
  materialize,
  type Outline,
  type PathData,
  type PathOp,
  type PathWalk,
  type PathXY,
  type Placement,
  polylineOf,
  type Size,
  walkLine,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, mixValues, replaceStep, withoutSteps } from '../edit';
import { placePath } from '../layers/place';
import {
  BOARD_TOOL,
  groupChain,
  isStepLocked,
  isStepOn,
  PATH_TOOL,
} from '../read';

/*
 * Shapes and paths as outlines: a shape turned into a path (Convert to path),
 * and several put together into one (Combine shapes). Combining itself is
 * paper.js's, loaded when needed; these read the outlines out and put the
 * combined one in, and stay pure. `frame` is the picture the layers draw on,
 * in pixels (any scale): a box's corners depend on its proportions.
 */

/** The outline its kind's spec gives a manual layer (`layer:<kind>`). */
const outlineFor = (step: Step) =>
  getLayerSpec(layerKindOf(step.toolId) ?? '')?.outline;

/** Whether a shape's or path's fill shows: closed, and not see-through. */
export function fillShows(props: Record<string, unknown>) {
  if (props.shape === 'line') return false;
  const path = props.path as PathData | undefined;
  if (path && !path.some((subpath) => subpath.closed)) return false;
  return props.fillStyle !== 'solid' || props.fill !== 'transparent';
}

/** An outlined step's first layer props, every one filled in. */
export function propsOf(step: Step): Record<string, unknown> | null {
  if (!outlineFor(step)) return null;
  const tool = getTool(step.toolId);
  const [layer] = tool ? materialize(tool, step) : [];
  return layer?.props ?? null;
}

/**
 * The step's outline in 0–1 units of its box (its kind's `outline`), how
 * it fills, and the box.
 */
export function outlineOf(step: Step, frame: Size) {
  const outline = outlineFor(step);
  const props = propsOf(step);
  if (!outline || !props) return null;
  const box = props.placement as Placement;
  const size = {
    width: box.width * frame.width,
    height: box.height * frame.height,
  };
  return { ...outline(props, size), box, props };
}

/**
 * A layer that Convert to path turns into a path: one with an outline
 * (its spec's `outline`), not a path already.
 */
export const isShapeStep = (step: Step | undefined): step is Step =>
  !!step && step.toolId !== PATH_TOOL && !!outlineFor(step);

/** A filled outline (a shape, a closed path): one Combine shapes can work with. */
export function isCombinable(step: Step | undefined): step is Step {
  // Closed or not does not depend on the box's size.
  const outline = step ? outlineOf(step, { width: 1, height: 1 }) : null;
  return !!outline && outline.path.some((subpath) => subpath.closed);
}

/**
 * A path step's values from a shape's or path's props: the fill and
 * outline both draw, and how it mixes.
 */
export function pathValues(
  props: Record<string, unknown>,
  path: PathData,
  placement: Placement,
): FormValues {
  const own = Object.keys(getLayerSpec('path')?.props ?? {});
  const paint = Object.fromEntries(
    own.filter((key) => key in props).map((key) => [key, props[key]]),
  );
  return { ...paint, ...mixValues(props), path, placement };
}

/** `convertToPath`'s path step for a shape step, in its place; null when it is no shape. */
export function shapeAsPath(step: Step, frame: Size): Step | null {
  if (!isShapeStep(step)) return null;
  const outline = outlineOf(step, frame);
  if (!outline) return null;
  const { props, box, path } = outline;
  const values = pathValues(props, path, box);
  if (props.shape === 'line') {
    // A line draws at least a hairline; the path only its outline.
    values.strokeWidth = Math.max(Number(props.strokeWidth) || 0, 0.1);
  }
  return replaceStep(step, PATH_TOOL, values);
}

/**
 * Turns a shape into a path that draws the same: its outline with curves
 * for round corners and ellipses, in the same box, with the same fill,
 * outline, opacity, blend and mask. One undo. The result is the path's id.
 */
export function convertToPath(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
): Edit<string> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const converted = step && shapeAsPath(step, frame);
  if (!converted) return null;
  return {
    label: 'Convert to path',
    steps: photo.steps.map((each) => (each.id === stepId ? converted : each)),
    selection: { kind: 'step', stepId: converted.id },
    result: converted.id,
  };
}

/**
 * The way along a shape or path layer's outline (its first subpath with a
 * length), in pixels of a picture `frame` large: what things are spaced
 * along. Null when the step has no outline with a length.
 */
export function stepWalk(
  photo: Pick<PhotoDocument, 'steps'>,
  stepId: string,
  frame: Size,
): PathWalk | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const outline = step && outlineOf(step, frame);
  if (!outline) return null;
  const line = outline.path
    .map((subpath) =>
      polylineOf(subpath, (point) => {
        const at = boxToImage(point, outline.box, frame);
        return { x: at.x * frame.width, y: at.y * frame.height };
      }),
    )
    .find(Boolean);
  return line ? walkLine(line) : null;
}

/** The steps named, a group's id or a layer's own step naming what is on it. */
export function named(photo: PhotoDocument, ids: readonly string[]): Step[] {
  const wanted = new Set(ids);
  for (const step of photo.steps) {
    if (wanted.has(step.id) && step.toolId === BOARD_TOOL && step.groupId) {
      wanted.add(step.groupId);
    }
  }
  // Each step against the layers it is in, not against every id named:
  // naming all of thousands of layers stays linear.
  return photo.steps.filter(
    (step) =>
      wanted.has(step.id) ||
      groupChain(photo.groups, step.groupId).some((id) => wanted.has(id)),
  );
}

/**
 * The filled shapes and paths among `ids` (steps, or groups for what is on
 * them) that are shown and not locked, bottom first, each as its outline in
 * pixels of `frame`.
 */
export function shapeOutlines(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
): { stepIds: string[]; outlines: Outline[] } {
  const stepIds: string[] = [];
  const outlines: Outline[] = [];
  for (const step of named(photo, ids)) {
    if (
      !isCombinable(step) ||
      isStepLocked(photo, step) ||
      !isStepOn(photo, step)
    ) {
      continue;
    }
    const outline = outlineOf(step, frame);
    if (!outline) continue;
    const toFrame = (point: PathXY) => {
      const at = boxToImage(point, outline.box, frame);
      return { x: at.x * frame.width, y: at.y * frame.height };
    };
    stepIds.push(step.id);
    outlines.push({
      path: mapPath(outline.path, toFrame),
      // A shape has no holes of its own; a path keeps its rule.
      fillRule: outline.fillRule,
    });
  }
  return { stepIds, outlines };
}

const OP_LABELS: Record<PathOp, string> = {
  unite: 'Unite shapes',
  subtract: 'Subtract front shapes',
  intersect: 'Intersect shapes',
  exclude: 'Exclude shape overlap',
};

/**
 * Puts one path in place of `stepIds`: where the bottom one was, styled as
 * it is (fill, outline, opacity, blend, mask), the others gone, and a layer
 * left with nothing on it gone too. `path` is in pixels of `frame`, as
 * `shapeOutlines` gives them; its box is upright around it. One undo; the
 * result is the path's id. Null when nothing is left of the path.
 */
export function replaceWithPath(
  photo: PhotoDocument,
  {
    stepIds,
    path,
    frame,
    op,
    label = OP_LABELS[op],
  }: {
    stepIds: readonly string[];
    path: PathData;
    frame: Size;
    op: PathOp;
    label?: string;
  },
): Edit<string> | null {
  const replaced = photo.steps.filter((step) => stepIds.includes(step.id));
  const bottom = replaced[0];
  const props = bottom ? propsOf(bottom) : null;
  const drawn = path.filter((subpath) => subpath.points.length > 1);
  if (!bottom || !props || !drawn.length) return null;
  const placed = placePath(drawn, frame);
  const values = {
    ...pathValues(props, placed.path, placed.placement),
    // Combined outlines never overlap themselves: even-odd keeps holes.
    fillRule: 'evenodd',
  };
  const combined = replaceStep(bottom, PATH_TOOL, values);
  // The others go, and a layer they leave empty with them.
  const steps = withoutSteps(
    {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === bottom.id ? combined : step,
      ),
    },
    replaced.slice(1).map((step) => step.id),
  );
  return {
    label,
    steps,
    selection: { kind: 'step', stepId: combined.id },
    result: combined.id,
  };
}

/**
 * Illustrator's Object › Compound Path › Make: the filled shapes and paths
 * among `ids` as one path of all their outlines, as they are (nothing
 * combined), where the bottom one was and styled as it is, filled
 * even-odd so where they overlap is a hole. One undo; the path's id is
 * the result. Null for fewer than two.
 */
export function makeCompoundPath(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
): Edit<string> | null {
  const { stepIds, outlines } = shapeOutlines(photo, ids, frame);
  if (stepIds.length < 2) return null;
  return replaceWithPath(photo, {
    stepIds,
    path: outlines.flatMap((outline) => outline.path),
    frame,
    op: 'exclude',
    label: 'Make compound path',
  });
}

/**
 * Illustrator's Object › Compound Path › Release: path `stepId`'s
 * subpaths as paths of their own in its place, first at the bottom, each
 * styled as it was (so a hole fills again). One undo; their ids are the
 * result. Null when it has one subpath, or is locked.
 */
export function releaseCompoundPath(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
): Edit<string[]> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step || step.toolId !== PATH_TOOL || isStepLocked(photo, step)) {
    return null;
  }
  const outline = outlineOf(step, frame);
  const drawn = outline?.path.filter((subpath) => subpath.points.length > 1);
  if (!outline || !drawn || drawn.length < 2) return null;
  const toFrame = (point: PathXY) => {
    const at = boxToImage(point, outline.box, frame);
    return { x: at.x * frame.width, y: at.y * frame.height };
  };
  const made = drawn.map((subpath) => {
    const placed = placePath(mapPath([subpath], toFrame), frame);
    return replaceStep(step, PATH_TOOL, {
      ...pathValues(outline.props, placed.path, placed.placement),
      fillRule: 'nonzero',
    });
  });
  return {
    label: 'Release compound path',
    steps: photo.steps.flatMap((each) => (each.id === stepId ? made : [each])),
    selection: { kind: 'step', stepId: made[made.length - 1].id },
    result: made.map((each) => each.id),
  };
}
