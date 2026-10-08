import {
  boxToImage,
  type FormValues,
  getLayerSpec,
  layerSchema,
  materialize,
  type Outline,
  type PathData,
  type PathOp,
  type PathXY,
  type Placement,
  pathExtent,
  pathInto,
  type Size,
  shapePath,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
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

/** A path step's values from another step's props: what both layers have. */
function pathValues(
  props: Record<string, unknown>,
  path: PathData,
  placement: Placement,
): FormValues {
  const spec = getLayerSpec('path');
  const keys = spec ? Object.keys(layerSchema(spec)) : [];
  const values: FormValues = {};
  for (const key of keys) if (key in props) values[key] = props[key];
  return { ...values, path, placement };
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
  const id = crypto.randomUUID();
  const { knobs: _pins, overrides: _overrides, ...kept } = step;
  const converted: Step = { ...kept, id, toolId: PATH, values };
  return {
    label: 'Convert to path',
    steps: photo.steps.map((each) => (each.id === stepId ? converted : each)),
    selection: { kind: 'step', stepId: id },
    result: id,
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
      path: outline.path.map(({ closed, points }) => ({
        closed,
        points: points.map((point) => ({
          ...toFrame(point),
          ...(point.in ? { in: toFrame(point.in) } : {}),
          ...(point.out ? { out: toFrame(point.out) } : {}),
        })),
      })),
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

/** The smallest side of a path's box, so a flat result still has one. */
const THIN = 0.002;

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
  const extent = pathExtent(drawn);
  const width = Math.max(extent.width, THIN * frame.width);
  const height = Math.max(extent.height, THIN * frame.height);
  const rect = { x: extent.x, y: extent.y, width, height };
  const placement: Placement = {
    x: rect.x / frame.width,
    y: rect.y / frame.height,
    width: rect.width / frame.width,
    height: rect.height / frame.height,
    rotation: 0,
  };
  const values = {
    ...pathValues(props, pathInto(drawn, rect), placement),
    // Combined outlines never overlap themselves: even-odd keeps holes.
    fillRule: 'evenodd',
  };
  const id = crypto.randomUUID();
  const { knobs: _pins, overrides: _overrides, ...kept } = bottom;
  const combined: Step = { ...kept, id, toolId: PATH, values };
  const gone = new Set(replaced.slice(1).map((step) => step.id));
  // Layers the others leave empty go with them.
  const emptied = new Set(
    replaced
      .slice(1)
      .map((step) => step.groupId)
      .filter(
        (groupId): groupId is string =>
          !!groupId &&
          groupId !== bottom.groupId &&
          !!photo.groups[groupId]?.board &&
          photo.steps.every(
            (step) =>
              step.groupId !== groupId ||
              step.toolId === BOARD_TOOL ||
              gone.has(step.id),
          ),
      ),
  );
  return {
    label: OP_LABELS[op],
    steps: photo.steps.flatMap((step) => {
      if (step.id === bottom.id) return [combined];
      if (gone.has(step.id)) return [];
      if (step.toolId === BOARD_TOOL && emptied.has(step.groupId ?? '')) {
        return [];
      }
      return [step];
    }),
    selection: { kind: 'step', stepId: id },
    result: id,
  };
}
