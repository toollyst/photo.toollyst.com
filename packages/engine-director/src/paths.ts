import {
  boxToImage,
  type FormValues,
  getLayerSpec,
  mapPath,
  materialize,
  type Outline,
  type PathData,
  type PathOp,
  type PathXY,
  type Placement,
  type Size,
  shapePath,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { type Edit, mixValues, replaceStep, withoutSteps } from './edit';
import { placePath } from './place';
import { BOARD_TOOL, inGroup, isStepLocked, isStepOn } from './read';

/*
 * Shapes and paths as outlines: a shape turned into a path (Convert to path),
 * and several put together into one (Combine shapes). Combining itself is
 * paper.js's, loaded when needed; these read the outlines out and put the
 * combined one in, and stay pure. `frame` is the picture the layers draw on,
 * in pixels (any scale): a box's corners depend on its proportions.
 */

const SHAPE = 'layer:shape';
const PATH = 'layer:path';

/** A shape or path step's first layer props, every one filled in. */
function propsOf(step: Step): Record<string, unknown> | null {
  if (step.toolId !== SHAPE && step.toolId !== PATH) return null;
  const tool = getTool(step.toolId);
  const [layer] = tool ? materialize(tool, step) : [];
  return layer?.props ?? null;
}

/** The step's outline in 0–1 units of its box, with the box. */
function outlineOf(
  step: Step,
  frame: Size,
): { path: PathData; box: Placement; props: Record<string, unknown> } | null {
  const props = propsOf(step);
  if (!props) return null;
  const box = props.placement as Placement;
  if (step.toolId === PATH) {
    return { path: props.path as PathData, box, props };
  }
  const size = {
    width: box.width * frame.width,
    height: box.height * frame.height,
  };
  return {
    path: shapePath(
      props as { shape: string; points: number; depth: number; radius: number },
      size,
    ),
    box,
    props,
  };
}

/** A shape that Convert to path turns into a path. */
export const isShapeStep = (step: Step | undefined): step is Step =>
  step?.toolId === SHAPE;

/** A filled shape or path: one Combine shapes can work with. */
export function isCombinable(step: Step | undefined): step is Step {
  const props = step ? propsOf(step) : null;
  if (!props) return false;
  if (step?.toolId === SHAPE) return props.shape !== 'line';
  return (props.path as PathData).some((subpath) => subpath.closed);
}

/**
 * A path step's values from a shape's or path's props: the fill and
 * outline both draw, and how it mixes.
 */
function pathValues(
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
  if (!isShapeStep(step)) return null;
  const outline = outlineOf(step, frame);
  if (!outline) return null;
  const { props, box, path } = outline;
  const values = pathValues(props, path, box);
  if (props.shape === 'line') {
    // A line draws at least a hairline; the path only its outline.
    values.strokeWidth = Math.max(Number(props.strokeWidth) || 0, 0.1);
  }
  const converted = replaceStep(step, PATH, values);
  return {
    label: 'Convert to path',
    steps: photo.steps.map((each) => (each.id === stepId ? converted : each)),
    selection: { kind: 'step', stepId: converted.id },
    result: converted.id,
  };
}

/** The steps named, a group's id or a layer's own step naming what is on it. */
function named(photo: PhotoDocument, ids: readonly string[]): Step[] {
  const wanted = new Set(ids);
  for (const step of photo.steps) {
    if (wanted.has(step.id) && step.toolId === BOARD_TOOL && step.groupId) {
      wanted.add(step.groupId);
    }
  }
  return photo.steps.filter(
    (step) =>
      wanted.has(step.id) ||
      [...wanted].some(
        (id) => photo.groups[id] && inGroup(photo.groups, step, id),
      ),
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
      fillRule:
        step.toolId === PATH && outline.props.fillRule !== 'nonzero'
          ? 'evenodd'
          : 'nonzero',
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
  }: { stepIds: readonly string[]; path: PathData; frame: Size; op: PathOp },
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
  const combined = replaceStep(bottom, PATH, values);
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
    label: OP_LABELS[op],
    steps,
    selection: { kind: 'step', stepId: combined.id },
    result: combined.id,
  };
}
