import {
  editRequest,
  fitAspect,
  flipPlacement,
  isDistorted,
  layerIs,
  materialize,
  movesPicture,
  type Placement,
  placementExtras,
  type Rect,
  type Size,
  type Stroke,
  valuesOf,
  type WarpMesh,
  withCorners,
  withWarp,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { drawnBounds } from '../canvas/fit-canvas';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { followed } from '../followed';
import { placedBox, placedOf } from '../layers/align';
import { placedBounds } from '../layers/transform';
import { placeBox } from '../mask/linked-mask';
import { BOARD_TOOL, isStepLocked, ownStepOf } from '../read';

/*
 * Mirror, slant, perspective, warp and liquify as edits. The math is the
 * engine's (`core/place/placement.ts`, `render/strokes/liquify.ts`); these only find the
 * boxes and write them back, one undo each.
 */

/** Which way to mirror: left to right, or top to bottom. */
export type FlipAxis = 'horizontal' | 'vertical';

/** The liquify layer added by hand. */
export const LIQUIFY_TOOL = 'layer:liquify';

/**
 * The steps given new boxes (from where each was), as an edit, their
 * masks over the whole picture going with them; null when none changed.
 * A box grown to hold its bent picture (`from` null) moves no mask: the
 * picture stays where it was. `size` is the frame in pixels, for masks of
 * turned or slanted boxes; `drawn`, the boxes that draw their picture
 * smaller than they are (`followed`).
 */
function writeBoxes(
  photo: PhotoDocument,
  moved: Map<string, [path: string, from: Placement | null, to: Placement]>,
  label: string,
  key?: string,
  size?: Size,
  drawn?: ReadonlyMap<string, Placement>,
): Edit | null {
  if (!moved.size) return null;
  return {
    label,
    steps: followed(
      photo,
      photo.steps.map((step) => {
        const change = moved.get(step.id);
        return change ? placeBox(step, ...change, size) : step;
      }),
      size,
      drawn,
    ),
    selection: photo.selection,
    ...(key ? { key, live: true } : {}),
    result: undefined,
  };
}

const same = (a: Placement, b: Placement) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Mirrors the items of `ids` (steps, or groups standing for the steps on
 * them) as one, about the middle of the box around them all, as Photoshop's
 * Flip Horizontal does to a selection: each box moves to its mirrored spot
 * and its picture, text or shape is drawn mirrored. One item mirrors in
 * place. `size` is the frame in pixels, for the box around turned items.
 */
export function flipSteps(
  photo: PhotoDocument,
  ids: readonly string[],
  axis: FlipAxis,
  size?: Size,
): Edit | null {
  const items = placedOf(photo, ids);
  const bounds = placedBounds(photo, ids, size);
  if (!items.length || !bounds) return null;
  const about =
    axis === 'horizontal'
      ? bounds.x + bounds.width / 2
      : bounds.y + bounds.height / 2;
  const moved = new Map<string, [string, Placement, Placement]>();
  for (const { step, path, box } of items) {
    moved.set(step.id, [path, box, flipPlacement(box, axis, about)]);
  }
  return writeBoxes(
    photo,
    moved,
    axis === 'horizontal' ? 'Flip horizontal' : 'Flip vertical',
    undefined,
    size,
  );
}

/**
 * Slants each item of `ids` about its own middle: `x` degrees leans its
 * verticals (positive to the right at the bottom), `y` its horizontals
 * (positive down at the right), −80 to 80. Left out, a slant stays as it is.
 * `size` is the frame in pixels, for masks over the whole picture.
 */
export function skewSteps(
  photo: PhotoDocument,
  ids: readonly string[],
  skew: { x?: number; y?: number },
  size?: Size,
): Edit | null {
  const moved = new Map<string, [string, Placement, Placement]>();
  for (const { step, path, box } of placedOf(photo, ids)) {
    const next: Placement = {
      ...box,
      ...(skew.x !== undefined ? { skewX: skew.x } : {}),
      ...(skew.y !== undefined ? { skewY: skew.y } : {}),
    };
    const kept = { ...next, ...placementExtras(next) };
    if (!kept.skewX) delete kept.skewX;
    if (!kept.skewY) delete kept.skewY;
    if (!same(kept, box)) moved.set(step.id, [path, box, kept]);
  }
  return writeBoxes(photo, moved, 'Skew', undefined, size);
}

/**
 * A step that draws a picture in a box: an image or Pixels layer, or a
 * layer (named by its id or its board step's) bent as one picture, as
 * Photoshop bends a smart object.
 */
function pictureOf(photo: PhotoDocument, stepId: string) {
  const step =
    photo.steps.find((each) => each.id === stepId) ??
    photo.steps.find(
      (each) => each.groupId === stepId && each.toolId === BOARD_TOOL,
    );
  if (!step || isStepLocked(photo, step)) return null;
  const tool = getTool(step.toolId);
  const [first] = tool ? materialize(tool, step) : [];
  if (!first) return null;
  if (step.toolId === BOARD_TOOL) {
    const box = first.props.placement as Placement;
    return { step, first, path: `${first.id}.placement`, box };
  }
  if (!layerIs(first.kind, 'picture')) return null;
  const placed = placedBox(step);
  return placed ? { step, first, ...placed } : null;
}

/** The box a step's (or a layer's) picture is in, as Distort reads it; null when it draws none. */
export const pictureBox = (photo: PhotoDocument, stepId: string) =>
  pictureOf(photo, stepId)?.box ?? null;

/** Whether perspective and warp work on a step: it draws a picture. */
export const isBendable = (photo: PhotoDocument, stepId: string) =>
  !!pictureOf(photo, stepId);

/**
 * The box a picture starts bending from: a picture kept whole (an image
 * fitted to its box) gets the box of what shows, `aspect` being its width
 * over height in pixels, so its corners are the picture's.
 */
function startBox(
  first: { props: Record<string, unknown> },
  box: Placement,
  frame: Size,
  aspect?: number,
): Placement {
  if (isDistorted(box) || !aspect || first.props.fit === 'stretch') return box;
  return { ...box, ...fitAspect(box, aspect, frame) };
}

/**
 * Puts the picture's corners on points of the frame (0–1 units: top left,
 * top right, bottom right, bottom left), as Photoshop's Distort and
 * Perspective: an image or Pixels layer drawn in perspective. Null `points`
 * takes the perspective off. `aspect` is the picture's width over height,
 * for an image that keeps its shape in its box; a layer's picture is its
 * art, not the canvas it is drawn on. Null when the step draws no picture, or the points do not make a quad that bulges out.
 */
export function distortStep(
  photo: PhotoDocument,
  stepId: string,
  points: readonly number[] | null,
  frame: Size,
  aspect?: number,
): Edit | null {
  const found = bendingFrom(photo, stepId, frame, aspect);
  if (!found) return null;
  const { on, step, path, box, start } = found;
  let next: Placement | null;
  if (points) {
    next = withCorners(start, points, frame);
  } else {
    const { corners: _gone, ...rest } = box;
    next = rest;
  }
  if (!next || same(next, box)) return null;
  return writeBoxes(
    points ? on : photo,
    new Map([[step.id, [path, null, next]]]),
    points ? 'Distort' : 'Remove perspective',
    `distort:${step.id}`,
    frame,
    new Map([[step.id, start]]),
  );
}

/**
 * A layer (`groupId`) drawn as the whole picture, its box untouched, made
 * to show only its art where it is: its `source` and `placement` the box
 * round what it draws, so bending it bends its art, not the whole canvas.
 * Nothing on the picture moves. Null when it draws nothing.
 */
export function boardOnItsArt(
  photo: PhotoDocument,
  groupId: string,
  frame: Size,
): PhotoDocument | null {
  const own = ownStepOf(photo, groupId);
  const bounds = own ? drawnBounds(photo, frame, [groupId]) : null;
  if (!own || !bounds) return null;
  const box: Rect = {
    x: bounds.left / frame.width,
    y: bounds.top / frame.height,
    width: (bounds.right - bounds.left) / frame.width,
    height: (bounds.bottom - bounds.top) / frame.height,
  };
  return {
    ...photo,
    steps: photo.steps.map((step) =>
      step.id === own.id
        ? {
            ...step,
            values: {
              ...step.values,
              source: box,
              placement: { ...box, rotation: 0 },
            },
          }
        : step,
    ),
  };
}

/** The picture of a step or a layer as a warp takes it: a layer on its own art, not the whole canvas it is drawn on, and the box it starts from. */
function bendingFrom(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
  aspect?: number,
) {
  let found = pictureOf(photo, stepId);
  if (!found) return null;
  let on = photo;
  const { step: own } = found;
  if (
    own.toolId === BOARD_TOOL &&
    own.groupId &&
    !movesPicture(found.box, own.values.source as Rect | undefined)
  ) {
    on = boardOnItsArt(photo, own.groupId, frame) ?? photo;
    found = pictureOf(on, stepId) ?? found;
  }
  const { first, box } = found;
  return { ...found, on, start: startBox(first, box, frame, aspect) };
}

/** The box a picture is bent in, as it draws it now: what a hand on its mesh or its corners goes by. Null when it draws none. */
export const bentBox = (
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
  aspect?: number,
): Placement | null => bendingFrom(photo, stepId, frame, aspect)?.start ?? null;

/**
 * Bends an image or Pixels layer, or a layer as one picture, through a
 * mesh (0–1 of its box before any warp, as `WarpMesh` says; `warpStyle`
 * makes ready ones), the box growing to hold the bent picture, as
 * Photoshop's Warp. Another mesh replaces the one there; null `mesh` takes
 * the warp off, the box back as it was.
 * Null when the step draws no picture or nothing changes.
 */
export function warpStep(
  photo: PhotoDocument,
  stepId: string,
  mesh: WarpMesh | null,
  frame: Size,
  aspect?: number,
): Edit | null {
  const bends = bendingFrom(photo, stepId, frame, aspect);
  if (!bends) return null;
  const { on, step, path, box, start } = bends;
  const next = withWarp(start, mesh, frame);
  if (same(next, box)) return null;
  return writeBoxes(
    on,
    new Map([[step.id, [path, null, next]]]),
    mesh ? 'Warp' : 'Remove warp',
    `warp:${step.id}`,
    frame,
    new Map([[step.id, start]]),
  );
}

/** Whether a step is a liquify layer added by hand. */
export const isLiquifyStep = (step: Step | undefined): step is Step =>
  step?.toolId === LIQUIFY_TOOL;

/**
 * Adds liquify strokes (0–1 units of the frame, `Stroke.mode` and
 * `strength` set) to a liquify layer, after the ones it has: one undo.
 * Null when the step is not one, or no stroke is given.
 */
export function addLiquifyStrokes(
  photo: PhotoDocument,
  stepId: string,
  strokes: readonly Stroke[],
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const tool = step ? getTool(step.toolId) : undefined;
  if (!isLiquifyStep(step) || !tool || !strokes.length) return null;
  const had = (valuesOf(tool, step).strokes as Stroke[] | undefined) ?? [];
  return {
    label: 'Liquify',
    steps: photo.steps.map((each) =>
      each.id === step.id
        ? {
            ...each,
            ...editRequest(tool, each, 'layer.strokes', [...had, ...strokes]),
          }
        : each,
    ),
    selection: photo.selection,
    result: undefined,
  };
}

/** Whether any of `ids` is turned, mirrored, slanted or bent, or a layer moved or bent as one picture. */
export const isTurned = (photo: PhotoDocument, ids: readonly string[]) =>
  placedOf(photo, ids).some(({ step, box }) =>
    step.toolId === BOARD_TOOL
      ? movesPicture(box, step.values.source as Rect | undefined)
      : box.rotation !== 0 || Object.keys(placementExtras(box)).length > 0,
  );

/**
 * Layers as they were before they were turned, mirrored, slanted and bent:
 * upright in their boxes; a layer moved or bent as one picture shows what
 * is on it where it is drawn. Null when there is nothing to take off.
 */
export function resetTransform(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
): Edit | null {
  if (!isTurned(photo, ids)) return null;
  const boards = new Set<string>();
  const moved = new Map<string, [string, Placement, Placement]>();
  for (const { step, path, box } of placedOf(photo, ids)) {
    if (step.toolId === BOARD_TOOL) boards.add(step.id);
    else {
      const { corners: _, ...uncut } = box;
      const { x, y, width, height } = withWarp(uncut, null, frame);
      moved.set(step.id, [path, box, { x, y, width, height, rotation: 0 }]);
    }
  }
  const made = writeBoxes(photo, moved, 'Reset transform', undefined, frame);
  const steps = made?.steps ?? photo.steps;
  return {
    label: 'Reset transform',
    steps: followed(
      { ...photo, steps },
      steps.map((step) => {
        if (!boards.has(step.id)) return step;
        const { placement: _, source: __, ...values } = step.values;
        return { ...step, values };
      }),
      frame,
    ),
    selection: photo.selection,
    result: undefined,
  };
}
