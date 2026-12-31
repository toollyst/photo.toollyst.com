import {
  type Quad,
  type QuadShape,
  quadProblem,
  type Size,
  shapeOfQuad,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { editStepProps, insertStep } from '../edits';
import { layerCanvas } from '../layers/layer-canvas';
import { ownStep } from '../photo/own-steps';
import {
  CROP_TOOL,
  PERSPECTIVE_CROP_TOOL,
  placeInCanvas,
  TURN_TOOL,
} from '../photo/photo-side';
import { zoneSpans } from '../read';
import { type Turn, turnOf } from './turn';

/*
 * Perspective crop as a person does it (Photoshop's): four corners put on
 * a flat thing seen from the side, which comes out as seen face on. The
 * corners are places in the picture as the lens drew it, under the photo's
 * turn and its crop, so they can be moved again whatever was done since.
 */

type Point = { x: number; y: number };

/** Top left, top right, bottom right, bottom left of the picture as it was taken, 0–1. */
export type Corners = readonly [Point, Point, Point, Point];

type Line = { x1: number; y1: number; x2: number; y2: number };

export const WHOLE_CORNERS: Corners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/** The photo's own perspective crop: its corners and the ratio it makes; null when it has none. */
export function perspectiveCropOf(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): { step: Step; corners: Corners; aspect: string } | null {
  const step = ownStep(photo, PERSPECTIVE_CROP_TOOL);
  const tool = getTool(PERSPECTIVE_CROP_TOOL);
  if (!step || !tool) return null;
  const { top, bottom, aspect } = valuesOf(tool, step) as {
    top: Line;
    bottom: Line;
    aspect: string;
  };
  return {
    step,
    aspect: String(aspect),
    corners: [
      { x: top.x1, y: top.y1 },
      { x: top.x2, y: top.y2 },
      { x: bottom.x2, y: bottom.y2 },
      { x: bottom.x1, y: bottom.y1 },
    ],
  };
}

/**
 * What the corners are put on: the picture under the photo's perspective
 * crop (or where one would go), in pixels, and how it is turned over that.
 * The size is null while only drawing tells it (`layerCanvas`).
 */
export function underPerspective(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  source: Size,
  drawn?: (step: Step) => Size | null,
): { size: Size | null; turn: Turn } {
  const { groups } = photo;
  const [start, end] = zoneSpans(photo).canvas;
  const canvas = photo.steps.slice(start, end);
  const own = canvas.findIndex(
    ({ toolId }) => toolId === PERSPECTIVE_CROP_TOOL,
  );
  const at = own < 0 ? placeInCanvas(canvas, PERSPECTIVE_CROP_TOOL) : own;
  return {
    size: layerCanvas({ steps: canvas.slice(0, at), groups }, source, drawn),
    turn: turnOf({ steps: canvas.slice(at), groups }),
  };
}

const quadOn = (corners: Corners, { width, height }: Size): Quad =>
  corners.map(({ x, y }): [number, number] => [x * width, y * height]) as Quad;

/** Why corners make no shape on a picture of `size`; null when they do. */
export const cornersProblem = (corners: Corners, size: Size) =>
  quadProblem(quadOn(corners, size));

/** The shape what the corners are on had (`shapeOfQuad`), by the lens it was taken with when that is known. */
export const shapeOfCorners = (
  corners: Corners,
  size: Size,
  focal35?: number,
): QuadShape => shapeOfQuad(quadOn(corners, size), size, focal35);

const close = (n: number) => Math.round(n * 1e6) / 1e6;

const lineOf = (a: Point, b: Point): Line => ({
  x1: close(a.x),
  y1: close(a.y),
  x2: close(b.x),
  y2: close(b.y),
});

/** A ratio as the crop layers keep one: width over height, `:1`. */
export const aspectText = (ratio: number) =>
  `${Math.round(ratio * 1e4) / 1e4}:1`;

/**
 * The photo straightened from its corners, as one edit. The first time,
 * what was cropped is let go and its straightening is 0: both were set on
 * another picture, and would cut the wrong part of this one. Set again,
 * what was done to it since stays. `size` is the picture under it. Null
 * when the corners make no shape, or nothing changes.
 */
export function setPerspectiveCrop(
  photo: PhotoDocument,
  { corners, aspect }: { corners: Corners; aspect: string },
  size: Size,
  others: string[] = [],
): Edit<string> | null {
  if (cornersProblem(corners, size)) return null;
  const [topLeft, topRight, bottomRight, bottomLeft] = corners;
  const values = {
    top: lineOf(topLeft, topRight),
    bottom: lineOf(bottomLeft, bottomRight),
    aspect,
  };
  const label = 'Perspective crop';
  const { selection } = photo;
  const own = ownStep(photo, PERSPECTIVE_CROP_TOOL);
  if (own) {
    const same =
      own.enabled &&
      Object.entries(values).every(
        ([key, value]) =>
          JSON.stringify(value) === JSON.stringify(own.values[key]),
      );
    if (same) return null;
    const set = editStepProps(
      photo,
      own.id,
      Object.entries(values).map(([key, value]) => [`layer.${key}`, value]),
    );
    if (!set) return null;
    const steps = set.steps.map((step) =>
      step.id === own.id ? { ...step, enabled: true } : step,
    );
    return { label, steps, selection, result: own.id };
  }
  const crop = ownStep(photo, CROP_TOOL);
  const turn = ownStep(photo, TURN_TOOL);
  const bare: PhotoDocument = {
    ...photo,
    selection: { kind: 'output' },
    steps: photo.steps.flatMap((step) =>
      step === crop
        ? []
        : step === turn && step.values.angle
          ? { ...step, values: { ...step.values, angle: 0 } }
          : step,
    ),
  };
  const added = insertStep(bare, {
    toolId: PERSPECTIVE_CROP_TOOL,
    index: 0,
    values,
    others,
  });
  if (!added) return null;
  const gone = selection.kind === 'step' && selection.stepId === crop?.id;
  return {
    ...added,
    label,
    selection: gone ? { kind: 'source' } : selection,
  };
}

/** The photo without its perspective crop; what was done to it since stays. */
export function removePerspectiveCrop(photo: PhotoDocument): Edit | null {
  const own = ownStep(photo, PERSPECTIVE_CROP_TOOL);
  if (!own) return null;
  const { selection } = photo;
  return {
    label: 'Remove perspective crop',
    steps: photo.steps.filter((step) => step !== own),
    selection:
      selection.kind === 'step' && selection.stepId === own.id
        ? { kind: 'source' }
        : selection,
    result: undefined,
  };
}
