import {
  type Area,
  type AreaOp,
  type AreaShape,
  type FormValues,
  type PlaneEdges,
  type Size,
  sameData,
} from '@photo/engine';

import { maskValues } from '../area/area';
import { areaBox } from '../area/area-box';
import { USUAL_MARGIN, widened } from '../area/area-margin';
import type { EraseBy } from '../area/area-work';
import { selectedIn } from '../area/fill-margin';
import { holeValues, stepHoles } from '../area/holes';
import { withWhole } from '../canvas/reframe';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { isLift } from '../layers/draws';
import { WHOLE } from '../mask/mask-pixels';
import { isStepLocked } from '../read';
import type { PatchMode } from './retouch';
import {
  inPixels,
  landsOn,
  liftMarks,
  type Marks,
  type Turned,
} from './retouch-marks';
import { editTo, laidAt, withLayer } from './retouch-paint';
import { placeFor, type RetouchOn, type Seen, sampleAt } from './retouch-place';

/*
 * A place gone round and covered with the picture from somewhere else, as
 * edits: put there, taken from another place after, made larger or smaller.
 * Or what is there lifted off the picture and put down elsewhere, larger,
 * turned or mirrored, where it was filled or left as it is. How far it goes
 * is in % of the picture's shorter side, as the layer keeps it.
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
  /** How what is lifted is put down. */
  as?: Partial<PutDown>;
};

/** How what is lifted is put down, and what is left where it was. */
export type PutDown = {
  /** Its size in % of what it was, below 0 mirrored; its turn in °, clockwise. */
  scaleX: number;
  scaleY: number;
  turn: number;
  /** How far its light goes to what is round it, 0–100. */
  match: number;
  /** How much of what was behind it its soft rim loses, 0–100. */
  maskDecontaminate: number;
  /** What fills where it was, and how much more round that, in % of the shorter side. */
  fill: EraseBy;
  /** How much of the photo's own texture goes over what the model draws there, 0–100. */
  detail: number;
  spare: number;
};

/** Shapes a hand draws round a thing, as loosely as it likes. */
const LOOSE: ReadonlySet<AreaShape['kind']> = new Set([
  'rect',
  'ellipse',
  'lasso',
  'radial',
  'linear',
  'paint',
]);

/** Whether an area ends where a thing in the picture does: found there, not drawn round it. */
export function isFound({ parts, modify = [] }: Area): boolean {
  return (
    modify.some(({ kind }) => kind === 'edge' || kind === 'refine') ||
    parts.some(({ shape }) =>
      shape.kind === 'area' || shape.kind === 'moved'
        ? isFound(shape.area)
        : !LOOSE.has(shape.kind),
    )
  );
}

/** How what is in `area` is put down unless it is said: one cut out along its edge in its own light, with nothing of what was behind it; one with some of what is round it in that of where it goes. */
export function putDownAs(area: Area): PutDown {
  const found = isFound(area);
  return {
    scaleX: 100,
    scaleY: 100,
    turn: 0,
    match: found ? 0 : 100,
    maskDecontaminate: found ? 100 : 0,
    fill: 'model',
    detail: 100,
    spare: USUAL_MARGIN,
  };
}

const turnedBy = ({ scaleX = 100, scaleY = 100, turn = 0 }: Partial<Turned>) =>
  scaleX !== 100 || scaleY !== 100 || turn % 360 !== 0;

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
  as: Partial<PutDown> = {},
): Marks {
  const box = inPixels(areaBox(area, frame) ?? WHOLE, frame);
  const there = landsOn(box, by, as, frame);
  return mode === 'patch'
    ? { painted: [box], reads: [there] }
    : liftMarks(box, there, mode === 'move', as.spare ?? 0, frame);
}

/** The mask of what is lifted: what was gone round, and nothing round it. */
const lifted = (shape: AreaShape): Area =>
  shape.kind === 'area'
    ? shape.area
    : { parts: [{ op: 'add', shape }], feather: 0, invert: false };

/** A place covered with the picture `by` away, its light and color those round it; or what is there put down that far from it (`mode`). Null when it can't be there, or goes nowhere. The result is its layer. */
export function layPatch(
  photo: PhotoDocument,
  { shape, by, on, mode = 'patch', plane, as: said = {} }: Patching,
  seen: Seen,
  others: string[],
): Edit<string> | null {
  const lifts = mode !== 'patch';
  const goes = by.x || by.y || (lifts && turnedBy(said));
  if (on.held || !goes) return null;
  const from = withLayer(photo, on);
  const area = lifts ? lifted(shape) : covering(shape, USUAL_MARGIN);
  const as = lifts ? { ...putDownAs(area), ...said } : null;
  const marks = patchMarks(area, by, mode, seen, as ?? {});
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
        ...as,
      },
    },
    others,
  );
  if (!made) return null;
  const { id } = made;
  // Some of what is lifted may lie past the canvas: all of it goes.
  const steps = made.photo.steps.map((step) =>
    step.id === id ? withWhole(step, seen.frame) : step,
  );
  return editTo(
    photo,
    { ...made.photo, steps },
    { label: LABELS[mode], result: id },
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
  const next: FormValues = { ...step.values, ...values };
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

/** A patch taken from another place; what is lifted put down elsewhere, or larger, turned or mirrored too (`as`). */
export function movePatch(
  photo: PhotoDocument,
  id: string,
  by: By,
  key?: string,
  as: Partial<Turned> = {},
): Edit | null {
  const step = patchStep(photo, id);
  if (!step) return null;
  const lifts = isLift(step);
  if (!lifts && !by.x && !by.y) return null;
  const turns =
    lifts &&
    (['scaleX', 'scaleY', 'turn'] as const).some(
      (key) => as[key] !== undefined && as[key] !== valuesNow(step)[key],
    );
  return withValues(
    photo,
    step,
    { byX: by.x, byY: by.y, ...(lifts ? as : {}) },
    {
      label: turns
        ? 'Resize or turn it'
        : lifts
          ? LABELS[step.values.mode as PatchMode]
          : 'Move what is copied',
      ...(key ? { key } : {}),
    },
  );
}

const valuesNow = ({ values }: Step): Turned => ({
  scaleX: Number(values.scaleX ?? 100),
  scaleY: Number(values.scaleY ?? 100),
  turn: Number(values.turn ?? 0),
});

/** An area with one more part to it: of its own, where it is softened or inverted as a whole. */
const withPart = (area: Area, part: Area['parts'][number]): Area =>
  area.feather || area.invert || area.modify?.length
    ? {
        parts: [{ op: 'add', shape: { kind: 'area', area } }, part],
        feather: 0,
        invert: false,
      }
    : { ...area, parts: [...area.parts, part] };

/** A patch's place with a shape added to it or taken from it. */
export function shapePatch(
  photo: PhotoDocument,
  id: string,
  op: AreaOp,
  shape: AreaShape,
  frame: Size,
): Edit | null {
  const step = patchStep(photo, id);
  if (step && isLift(step)) {
    const now = step.values.mask === 'area' && step.values.maskSelection;
    if (!now) return null;
    const { values } = withWhole(
      {
        ...step,
        values: {
          ...step.values,
          maskSelection: withPart(now as Area, { op, shape }),
        },
      },
      frame,
    );
    return withValues(photo, step, values, { label: 'Change what is moved' });
  }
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
  const next: AreaShape = {
    kind: 'area',
    area: withPart(lifted(base.shape), { op, shape }),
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
