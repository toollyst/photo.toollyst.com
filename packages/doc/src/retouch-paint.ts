import {
  type Area,
  type AreaShape,
  type FormValues,
  layerKindOf,
  normalizeArea,
  type PlaneEdges,
  type Size,
  type Stroke,
  sameData,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { unseenBy } from './area';
import type { PhotoDocument, Step } from './document';
import { type Edit, toolStep } from './edit';
import { removeStep } from './edits';
import { onOwnLayer } from './only-below';
import {
  boardOf,
  isStepLocked,
  isStepOn,
  selectedThing,
  stepIndex,
} from './read';
import { isRetouchStep, type RetouchKind } from './retouch';
import { type Marks, strokeMarks } from './retouch-marks';
import {
  type Going,
  goesOn,
  type Place,
  placeFor,
  type RetouchOn,
  type Seen,
  sampleAt,
} from './retouch-place';
import { stepLayers } from './step-layers';
import { wayOf, waysTouch } from './stroke-touch';

/*
 * Strokes that heal, copy, lighten or darken, as edits: each one undo, on
 * the layer the stroke before it went on while that one still takes more,
 * else on a new one over it. A layer can be gone back to: a stroke taken
 * off, what it copies from moved, what it did taken back where the brush
 * goes. A layer with nothing painted on it any more goes too.
 */

/** The kinds whose strokes a hand paints. */
export type PaintKind = Extract<RetouchKind, 'heal' | 'clone' | 'dodge'>;

/** The selection a stroke is kept inside of. */
export type Within = Area | null;

/** The mask that keeps strokes inside a selection; none when there is none. */
const withinValues = (within: Within): FormValues => {
  const area = within && normalizeArea(within);
  return area ? { mask: 'area', maskSelection: area, maskFeather: 0 } : {};
};

/** The photo with the picture strokes are on, on a layer of its own when it isn't on one. */
export function withLayer(photo: PhotoDocument, { on, stepId }: RetouchOn) {
  const step = on === 'layer' && photo.steps.find((each) => each.id === stepId);
  const board = step && boardOf(photo, step);
  if (!step || (board && !board.adjusts && !board.passThrough)) return photo;
  return onOwnLayer(photo, step)?.photo ?? photo;
}

/** The photo face on: strokes copy straight across it. */
const FLAT: PlaneEdges = {
  top: { x1: 0, y1: 0, x2: 1, y2: 0 },
  bottom: { x1: 0, y1: 1, x2: 1, y2: 1 },
};

/** What a new retouching layer at `place` has besides its strokes, and what one gone on with has to have. */
function goingAt(
  photo: PhotoDocument,
  place: Place,
  kind: RetouchKind,
  mask: FormValues,
  plane?: PlaneEdges,
): { going: Going; values: FormValues } {
  const values: FormValues = {
    sample: sampleAt(photo, place),
    // Its strength is each stroke's own.
    ...(kind === 'dodge' ? { exposure: 100 } : {}),
    ...(plane ? { planeTop: plane.top, planeBottom: plane.bottom } : {}),
    ...mask,
  };
  const { top, bottom } = plane ?? FLAT;
  const planes = kind === 'dodge' ? {} : { planeTop: top, planeBottom: bottom };
  return {
    going: { kind, same: { mask: 'none', ...planes, ...values } },
    values,
  };
}

/** A step put in at `place`, the selection what it was; its id. */
export function laidAt(
  photo: PhotoDocument,
  place: Place,
  choice: { toolId: string; values: FormValues },
  others: string[],
): { photo: PhotoDocument; id: string } | null {
  const tool = getTool(choice.toolId);
  if (!tool) return null;
  const step = toolStep(tool, choice.values, others, place.groupId);
  const steps = [...photo.steps];
  steps.splice(place.index, 0, step);
  const { area, channels } = unseenBy(photo, steps, [step.id]);
  return {
    photo: {
      ...photo,
      steps,
      ...(area ? { area } : {}),
      ...(channels ? { channels } : {}),
    },
    id: step.id,
  };
}

/** An edit that leaves the photo as `made`, what is selected as it was. */
export const editTo = <R>(
  photo: PhotoDocument,
  made: PhotoDocument,
  { label, result, key }: { label: string; result: R; key?: string },
): Edit<R> => ({
  label,
  steps: made.steps,
  ...(made.groups === photo.groups ? {} : { groups: made.groups }),
  ...(made.area === photo.area ? {} : { area: made.area }),
  ...(made.channels === photo.channels ? {} : { channels: made.channels }),
  selection: photo.selection,
  ...(key ? { key } : {}),
  result,
});

/** The strokes a layer has. */
export const strokesOf = (step: Step): Stroke[] => {
  const tool = getTool(step.toolId);
  return ((tool && valuesOf(tool, step).strokes) as Stroke[]) ?? [];
};

const withStrokes = (step: Step, strokes: readonly Stroke[]): Step => ({
  ...step,
  values: { ...step.values, strokes: [...strokes] },
});

const withStep = (photo: PhotoDocument, next: Step): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((step) => (step.id === next.id ? next : step)),
});

/** What a stroke is painted with. */
export type Painting = {
  kind: PaintKind;
  stroke: Stroke;
  on: RetouchOn;
  within?: Within;
  /** Vanishing Point: the plane what is copied goes along. */
  plane?: PlaneEdges;
};

/** The step a stroke went on, and which of its strokes it is. */
export type PaintedOn = { stepId: string; index: number };

/**
 * One stroke of healing, copying or dodging where `on` says: on the layer
 * the last one went on, or on a new one. Null when it can't be painted
 * there (`on.held`).
 */
export function paintRetouch(
  photo: PhotoDocument,
  { kind, stroke, on, within = null, plane }: Painting,
  seen: Seen,
  others: string[],
): Edit<PaintedOn> | null {
  if (on.held) return null;
  const from = withLayer(photo, on);
  const marks: Marks = strokeMarks(kind, stroke, seen.frame, plane);
  const place = placeFor(from, on, marks, seen);
  const { going, values } = goingAt(
    from,
    place,
    kind,
    withinValues(within),
    plane,
  );
  const label = `${getTool(`layer:${kind}`)?.name ?? ''} stroke`;
  const under = goesOn(from, place, going);
  if (under) {
    const strokes = [...strokesOf(under), stroke];
    return editTo(photo, withStep(from, withStrokes(under, strokes)), {
      label,
      result: { stepId: under.id, index: strokes.length - 1 },
    });
  }
  const made = laidAt(
    from,
    place,
    { toolId: `layer:${kind}`, values: { ...values, strokes: [stroke] } },
    others,
  );
  return (
    made &&
    editTo(photo, made.photo, { label, result: { stepId: made.id, index: 0 } })
  );
}

/** The layers of a kind a tool aimed at `on` goes back to: on that picture's layer, or on none; those that show and aren't locked. */
export function paintedLayers(
  photo: PhotoDocument,
  kind: RetouchKind,
  on: RetouchOn,
): Step[] {
  const picture =
    on.on === 'layer' && photo.steps.find((step) => step.id === on.stepId);
  const board = picture ? boardOf(photo, picture)?.id : undefined;
  if (picture && !board) return [];
  return photo.steps.filter(
    (step) =>
      step.toolId === `layer:${kind}` &&
      (picture
        ? step.groupId === board
        : sampleAt(photo, { index: 0, groupId: step.groupId }) === 'all') &&
      isStepOn(photo, step) &&
      !isStepLocked(photo, step),
  );
}

/** The layers a tool's marks are drawn of: the one picked in the list, else all it goes back to. */
export function markedLayers(
  photo: PhotoDocument,
  kind: RetouchKind,
  on: RetouchOn,
): Step[] {
  const picked = selectedThing(photo);
  if (picked && isRetouchStep(picked)) {
    return layerKindOf(picked.toolId) === kind &&
      isStepOn(photo, picked) &&
      !isStepLocked(photo, picked)
      ? [picked]
      : [];
  }
  return paintedLayers(photo, kind, on);
}

const reachOf = ({ size }: Stroke, { width, height }: Size) =>
  (size * Math.min(width, height)) / 200;

/** Whether a stroke is on what another painted. */
export const strokesTouch = (a: Stroke, b: Stroke, frame: Size): boolean =>
  waysTouch(
    wayOf(a, reachOf(a, frame), frame),
    wayOf(b, reachOf(b, frame), frame),
  );

/** What a layer painted, as an area: to ask how much of it is left. */
export const paintedArea = (strokes: readonly Stroke[]): Area => {
  const shape: AreaShape = {
    kind: 'paint',
    strokes: strokes.map(({ points, size, soft, erase }) => ({
      points,
      size,
      erase,
      ...(soft ? { soft } : {}),
    })),
  };
  return { parts: [{ op: 'add', shape }], feather: 0, invert: false };
};

/**
 * What a tool painted taken back where `stroke` goes, on every layer it is
 * on (`paintedLayers`): what is under them shows again. `bare`: the layers
 * nothing is left of then, which go. Null when nothing is painted there.
 */
export function takeBackPainted(
  photo: PhotoDocument,
  {
    kind,
    stroke,
    on,
    bare = [],
  }: Pick<Painting, 'kind' | 'stroke' | 'on'> & { bare?: readonly string[] },
  frame: Size,
): Edit<string[]> | null {
  const back: Stroke = {
    erase: true,
    size: stroke.size,
    points: stroke.points,
    ...(stroke.soft ? { soft: stroke.soft } : {}),
    ...(stroke.pressure ? { pressure: stroke.pressure } : {}),
  };
  const touched = paintedLayers(photo, kind, on).filter((step) =>
    strokesOf(step).some(
      (each) => !each.erase && strokesTouch(each, back, frame),
    ),
  );
  if (!touched.length) return null;
  const ids = touched.map(({ id }) => id);
  const steps = photo.steps.flatMap((step) =>
    !ids.includes(step.id)
      ? [step]
      : bare.includes(step.id)
        ? []
        : [withStrokes(step, [...strokesOf(step), back])],
  );
  return editTo(
    photo,
    { ...photo, steps },
    {
      label: 'Take back retouching',
      result: ids,
    },
  );
}

/** One stroke of a layer changed; null when it isn't there or that changes nothing. */
export function changeStroke(
  photo: PhotoDocument,
  { stepId, index }: PaintedOn,
  change: (stroke: Stroke) => Stroke,
  { label, key }: { label: string; key?: string },
): Edit | null {
  const step = photo.steps.find(({ id }) => id === stepId);
  const strokes = step ? strokesOf(step) : [];
  const stroke = strokes[index];
  if (!step || !stroke || isStepLocked(photo, step)) return null;
  const next = change(stroke);
  if (sameData(next, stroke)) return null;
  const changed = strokes.map((each, i) => (i === index ? next : each));
  return editTo(photo, withStep(photo, withStrokes(step, changed)), {
    label,
    result: undefined,
    ...(key ? { key } : {}),
  });
}

/**
 * Where a stroke copies from, put there by hand (`from`, 0–1), found by
 * itself (`found`: the best place, or the next ones), or left to be found
 * whenever it is drawn (null).
 */
export function moveSource(
  photo: PhotoDocument,
  at: PaintedOn,
  source: { from: { x: number; y: number }; found?: number } | null,
  key?: string,
): Edit | null {
  return changeStroke(
    photo,
    at,
    ({ from: _, found: _found, ...stroke }) => ({
      ...stroke,
      ...(source
        ? {
            from: source.from,
            ...(source.found ? { found: source.found } : {}),
          }
        : {}),
    }),
    { label: 'Move what is copied', ...(key ? { key } : {}) },
  );
}

/** One stroke taken off its layer, which goes with the last that painted anything. */
export function dropStroke(
  photo: PhotoDocument,
  { stepId, index }: PaintedOn,
): Edit | null {
  const step = photo.steps.find(({ id }) => id === stepId);
  const strokes = step ? strokesOf(step) : [];
  if (!step || !strokes[index] || isStepLocked(photo, step)) return null;
  const left = strokes.filter((_, i) => i !== index);
  const label = 'Remove stroke';
  if (left.every(({ erase }) => erase)) {
    const gone = removeStep(photo, stepIndex(photo, stepId));
    return gone && { ...gone, label, result: undefined };
  }
  return editTo(photo, withStep(photo, withStrokes(step, left)), {
    label,
    result: undefined,
  });
}

/** What a layer's strokes are kept inside of, when that is a selection. */
export const keptWithin = (step: Step): Area | null => {
  const props = stepLayers(step)?.[0]?.props;
  return props?.mask === 'area' ? (props.maskSelection as Area) : null;
};
