import {
  type Area,
  type AreaOp,
  type AreaShape,
  type FormValues,
  type PlaneEdges,
  sameData,
} from '@photo/engine';

import { maskValues } from './area';
import { areaBox } from './area-box';
import { USUAL_MARGIN, widened } from './area-margin';
import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { selectedIn } from './fill-margin';
import { holeValues, stepHoles } from './holes';
import { WHOLE } from './mask-pixels';
import { isStepLocked } from './read';
import type { PatchMode } from './retouch';
import { inPixels, looksFrom, type Marks } from './retouch-marks';
import { editTo, laidAt, withLayer } from './retouch-paint';
import { placeFor, type RetouchOn, type Seen, sampleAt } from './retouch-place';

/*
 * A place gone round and covered with the picture from somewhere else, as
 * edits: put there, taken from another place after, made larger or smaller.
 * How far it is taken from is in % of the picture's shorter side, as the
 * layer keeps it.
 */

export type By = { x: number; y: number };

export type Patching = {
  /** What was gone round, or selected. */
  shape: AreaShape;
  by: By;
  on: RetouchOn;
  /** Covered with the picture there (`patch`, unless said), what is there moved by that much, or put there too. */
  mode?: PatchMode;
  /** Vanishing Point: the plane it goes along. */
  plane?: PlaneEdges;
};

/** What each is called in the history. */
const LABELS: Readonly<Record<PatchMode, string>> = {
  patch: 'Patch',
  move: 'Content-aware move',
  extend: 'Content-aware extend',
};

/** What a patch covers: `shape` and a margin round it, as a selection's is kept. */
export const covering = (shape: AreaShape, margin: number): Area =>
  widened(
    shape.kind === 'area' || shape.kind === 'pixels'
      ? shape
      : {
          kind: 'area',
          area: { parts: [{ op: 'add', shape }], feather: 0, invert: false },
        },
    margin,
  );

/** What a patch changes and reads. */
export function patchMarks(
  area: Area,
  by: By,
  mode: PatchMode,
  { frame }: Seen,
): Marks {
  const box = inPixels(areaBox(area, frame) ?? WHOLE, frame);
  const short = Math.min(frame.width, frame.height) / 100;
  const there = { ...box, x: box.x + by.x * short, y: box.y + by.y * short };
  if (mode === 'patch') return { painted: [box], reads: [there] };
  // Moved, what it leaves is filled from round it.
  return {
    painted: mode === 'move' ? [box, there] : [there],
    reads: mode === 'move' ? [looksFrom(box, frame)] : [box],
  };
}

/** A place covered with the picture `by` away, its light and color those round it. Null when it can't be there, or goes nowhere. The result is its layer. */
export function layPatch(
  photo: PhotoDocument,
  { shape, by, on, mode = 'patch', plane }: Patching,
  seen: Seen,
  others: string[],
): Edit<string> | null {
  if (on.held || (!by.x && !by.y)) return null;
  const from = withLayer(photo, on);
  const area = covering(shape, USUAL_MARGIN);
  const marks = patchMarks(area, by, mode, seen);
  const place = placeFor(from, on, marks, seen);
  const made = laidAt(
    from,
    place,
    {
      toolId: 'layer:patch',
      values: {
        mode,
        adapt: 'heal',
        byX: by.x,
        byY: by.y,
        sample: sampleAt(from, place),
        ...maskValues({ kind: 'area', area }),
        ...(plane ? { planeTop: plane.top, planeBottom: plane.bottom } : {}),
      },
    },
    others,
  );
  return (
    made && editTo(photo, made.photo, { label: LABELS[mode], result: made.id })
  );
}

/** A patch that covers its place, not one that moves what is there; and that isn't locked. */
const patchStep = (photo: PhotoDocument, id: string): Step | null => {
  const step = photo.steps.find((each) => each.id === id);
  return step?.toolId === 'layer:patch' && !isStepLocked(photo, step)
    ? step
    : null;
};

const withValues = (
  photo: PhotoDocument,
  step: Step,
  values: FormValues,
  how: { label: string; key?: string },
): Edit | null => {
  const next = { ...step.values, ...values };
  return sameData(next, step.values)
    ? null
    : editTo(
        photo,
        {
          ...photo,
          steps: photo.steps.map((each) =>
            each === step ? { ...step, values: next } : each,
          ),
        },
        { ...how, result: undefined },
      );
};

/** A patch taken from another place. */
export function movePatch(
  photo: PhotoDocument,
  id: string,
  by: By,
  key?: string,
): Edit | null {
  const step = patchStep(photo, id);
  if (!step || (!by.x && !by.y)) return null;
  return withValues(
    photo,
    step,
    { byX: by.x, byY: by.y },
    { label: 'Move what is copied', ...(key ? { key } : {}) },
  );
}

/** A patch's place with a shape added to it or taken from it. */
export function shapePatch(
  photo: PhotoDocument,
  id: string,
  op: AreaOp,
  shape: AreaShape,
): Edit | null {
  const step = patchStep(photo, id);
  const mask = step && stepHoles(step);
  if (!step || !mask) return null;
  const selected = selectedIn(mask);
  const base = selected
    ? {
        shape: selected.shape,
        margin: selected.margin || USUAL_MARGIN,
      }
    : null;
  if (!base) return null;
  const inner: Area =
    base.shape.kind === 'area' &&
    !base.shape.area.feather &&
    !base.shape.area.invert &&
    !base.shape.area.modify?.length
      ? base.shape.area
      : {
          parts: [{ op: 'add', shape: base.shape }],
          feather: 0,
          invert: false,
        };
  const next: AreaShape = {
    kind: 'area',
    area: { ...inner, parts: [...inner.parts, { op, shape }] },
  };
  return withValues(
    photo,
    step,
    holeValues({
      ...mask,
      base: [
        {
          op: 'add',
          shape: { kind: 'area', area: covering(next, base.margin) },
        },
      ],
    }),
    { label: 'Change patch' },
  );
}
