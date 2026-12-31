import {
  editStepProps,
  type PhotoDocument,
  type Step,
  selectedThing,
  setThreeD,
  type ThreeDChange,
  takesThreeD,
  textStepProps,
} from '@photo/doc';
import {
  convertTextToShapes,
  layerFrame,
  type Photo,
  usePhotoStore,
} from '@photo/editor';
import {
  defaultValues,
  type Placement,
  pivotOf,
  placementBox,
  placementLinear,
  type Size,
  type Turn,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * A shape, a path or a text as a 3D object: which one is selected, what it
 * is made, and how it is turned by hand.
 */

export type SolidKind = ThreeDChange['kind'];
export const KINDS: readonly SolidKind[] = [
  'plane',
  'extrude',
  'revolve',
  'inflate',
];

/** The shape, path or text selected that is, or can be made, a 3D object. */
export function solidStep(photo: PhotoDocument): Step | null {
  const thing = selectedThing(photo);
  return thing && (takesThreeD(thing) || textStepProps(photo, thing.id))
    ? thing
    : null;
}

export const propsOfStep = (step: Step): Record<string, unknown> => {
  const tool = getTool(step.toolId);
  return tool ? valuesOf(tool, step) : step.values;
};

/** What it is made now; null for nothing 3D. */
export const kindOf = (step: Step): SolidKind | null => {
  const kind = step.values.threeD as SolidKind | undefined;
  return kind && KINDS.includes(kind) ? kind : null;
};

const HUNDREDTH = 100;
const tidy = (value: number) => Math.round(value * HUNDREDTH) / HUNDREDTH;

/**
 * What a thing `placement` big on a picture `frame` starts at as a 3D
 * object: as deep as a quarter of its shorter side, so a small one isn't
 * drawn out over the photo.
 */
export function startOf(
  placement: Placement | undefined,
  frame: Size,
): Pick<ThreeDChange, 'Depth' | 'BevelWidth' | 'BevelHeight'> {
  if (!placement) return {};
  const own = Math.min(
    placement.width * frame.width,
    placement.height * frame.height,
  );
  // In % of the photo's shorter side, as the values are.
  const size = (100 * own) / (Math.min(frame.width, frame.height) || 1);
  return {
    Depth: tidy(Math.min(100, Math.max(0.1, size / 4))),
    BevelWidth: tidy(Math.min(50, Math.max(0.1, size / 16))),
    BevelHeight: tidy(Math.min(100, Math.max(0.1, size / 16))),
  };
}

/** Whether how deep it is was ever said, as a 3D object or before: then it stays as it is. */
const begun = (step: Step) => {
  const tool = getTool(step.toolId);
  const { threeDDepth } = step.values;
  return (
    !!kindOf(step) ||
    (threeDDepth !== undefined &&
      !!tool &&
      threeDDepth !== defaultValues(tool).threeDDepth)
  );
};

const made = (
  now: PhotoDocument,
  id: string,
  kind: SolidKind | null,
  frame: Size,
) => {
  const step = now.steps.find((each) => each.id === id);
  if (!step) return null;
  const { placement } = propsOfStep(step);
  const start =
    kind && !begun(step)
      ? startOf(placement as Placement | undefined, frame)
      : {};
  return setThreeD(now, id, kind && { ...start, kind });
};

/** Makes it a 3D object of a kind, or flat again (null). A text becomes shapes first, the same undo. */
export async function makeSolid(
  photo: Photo,
  step: Step,
  kind: SolidKind | null,
) {
  const frame = layerFrame(photo);
  if (!takesThreeD(step)) {
    if (!kind) return;
    await convertTextToShapes(photo.id, step.id, (now, id) =>
      made(now, id, kind, frame),
    );
    return;
  }
  usePhotoStore.getState().edit(photo.id, (now) => {
    const edit = made(now, step.id, kind, frame);
    // A press, not a drag: an undo of its own.
    return edit && { ...edit, key: undefined, live: false };
  });
}

export const turnOf = (values: Readonly<Record<string, unknown>>): Turn => ({
  x: Number(values.threeDRotateX) || 0,
  y: Number(values.threeDRotateY) || 0,
  z: Number(values.threeDRotateZ) || 0,
});

/** Turns it so; `live`: the hand goes on. */
export function putTurn(
  photoId: string,
  stepId: string,
  { x, y, z }: Turn,
  live = false,
) {
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = editStepProps(now, stepId, [
      ['layer.threeDRotateX', x],
      ['layer.threeDRotateY', y],
      ['layer.threeDRotateZ', z],
    ]);
    return (
      edit && { ...edit, label: 'Turn in 3D', key: `turn:${stepId}`, live }
    );
  });
}

/** Where a 3D object is on the photo, in its pixels. */
export type SolidPlace = {
  /** What it turns about. */
  center: XY;
  /** How far it reaches from there, flat. */
  radius: number;
  /** A way on the photo, as the object's own box has it: turned, mirrored. */
  toBox: (by: XY) => XY;
  /** Whether its box is mirrored: a turn on the photo is the other way in it. */
  mirrored: boolean;
};

export function placeOfSolid(photo: Photo, step: Step): SolidPlace | null {
  const values = propsOfStep(step);
  const placement = values.placement as Placement | undefined;
  const kind = kindOf(step);
  if (!placement || !kind) return null;
  const frame = layerFrame(photo);
  const box = placementBox(placement, frame);
  const [a, b, c, d] = placementLinear(placement);
  const offset =
    ((Number(values.threeDOffset) || 0) / 100) *
    Math.min(frame.width, frame.height);
  const pivot = pivotOf(box, { kind, offset });
  const across =
    kind === 'revolve' ? 2 * Math.max(offset, box.width - offset) : box.width;
  const det = a * d - b * c || 1;
  return {
    center: { x: box.cx + a * pivot, y: box.cy + b * pivot },
    radius: Math.max(across, box.height) / 2,
    toBox: ({ x, y }) => ({
      x: (d * x - c * y) / det,
      y: (a * y - b * x) / det,
    }),
    mirrored: det < 0,
  };
}
