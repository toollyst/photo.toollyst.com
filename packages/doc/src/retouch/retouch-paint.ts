import {
  type Area,
  type AreaShape,
  type FormValues,
  isFlatPlane,
  type Lay,
  layerKindOf,
  laySaid,
  normalizeArea,
  type PlaneEdges,
  photoLies,
  type Size,
  type Stroke,
  sameData,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { unseenBy } from '../area/area';
import { overRetouched } from '../area/area-uses';
import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { removeStep } from '../edits';
import { jobsOf } from '../jobs';
import { laidOnShown, outerMove } from '../layers/board-move';
import { onOwnLayer } from '../mask/only-below';
import {
  boardOf,
  isStepLocked,
  isStepOn,
  selectedThing,
  stepIndex,
} from '../read';
import { stepLayers } from '../step-layers';
import { type HandKind, isHandStep, type RetouchKind } from './retouch';
import {
  anyMeet,
  copiesElsewhere,
  type Marks,
  marksOf,
  strokeMarks,
} from './retouch-marks';
import {
  type Going,
  goesOn,
  laidOver,
  type Place,
  placeFor,
  type RetouchOn,
  type Seen,
  sampleAt,
} from './retouch-place';
import { wayOf, waysTouch } from './stroke-touch';

/*
 * Strokes that heal, copy, lighten or darken, as edits: each one undo, on
 * the layer the stroke before it went on while that one still takes more,
 * else on a new one over it. A layer can be gone back to: a stroke taken
 * off, what it copies from moved, what it did taken back where the brush
 * goes. A layer with nothing painted on it any more goes too.
 */

/** The kinds whose strokes a hand paints. */
export type PaintKind = Extract<
  RetouchKind,
  'heal' | 'clone' | 'dodge' | 'rub'
>;
/** Those, and the one whose strokes move the picture. */
export type StrokeKind = PaintKind | 'liquify';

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

/** Another photo strokes copy from, how large that is, in pixels, and how its picture lies on its canvas, where that is known. */
export type FromPhoto = { id: string; size: Size; lay?: Lay | null };

/** An open photo as strokes on another copy from it: as it is now. */
export const fromPhotoOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  {
    id,
    source,
    frame,
  }: {
    id: string;
    /** The photo as opened, in pixels. */
    source: Size;
    /** What its layers draw on. */
    frame: Size;
  },
): FromPhoto => ({ id, size: frame, lay: photoLies(jobsOf(photo), source) });

const shortSide = ({ width, height }: Size) => Math.min(width, height);

/** Which photo a new layer's strokes copy from: another, as many pixels as it has. */
const fromValues = (from: FromPhoto, frame: Size): FormValues => ({
  photos: [from.id],
  photoSize: (100 * shortSide(from.size)) / shortSide(frame),
  photoLay: laySaid(from.lay ?? null),
});

/** What a new retouching layer at `place` has besides its strokes, and what one gone on with has to have. */
function goingAt(
  photo: PhotoDocument,
  place: Place,
  kind: RetouchKind | 'liquify',
  more: FormValues,
  plane?: PlaneEdges,
): { going: Going; values: FormValues } {
  // One made before is drawn as it was: gone on with, it wouldn't be.
  if (kind === 'liquify') {
    const values = { pinned: true, sharp: true, ...more };
    return { going: { kind, same: { mask: 'none', ...values } }, values };
  }
  const values: FormValues = {
    sample: sampleAt(photo, place),
    // Its strength is each stroke's own.
    ...(kind === 'dodge' ? { exposure: 100 } : {}),
    ...(plane ? { planeTop: plane.top, planeBottom: plane.bottom } : {}),
    ...more,
  };
  const { top, bottom } = plane ?? FLAT;
  const copies =
    kind === 'dodge' || kind === 'rub'
      ? {}
      : { planeTop: top, planeBottom: bottom, photos: [] as string[] };
  return {
    going: { kind, same: { mask: 'none', ...copies, ...values } },
    values,
  };
}

/** A stroke put at `place`: on the layer there that takes it, or on a new one. */
function strokeAt(
  photo: PhotoDocument,
  place: Place,
  { kind, stroke }: Pick<Painting, 'kind' | 'stroke'>,
  { going, values }: ReturnType<typeof goingAt>,
  others: string[],
): { photo: PhotoDocument; on: PaintedOn } | null {
  const under = goesOn(photo, place, going);
  if (under) {
    const strokes = [...strokesOf(under), stroke];
    return {
      photo: withStep(photo, withStrokes(under, strokes)),
      on: { stepId: under.id, index: strokes.length - 1 },
    };
  }
  const made = laidAt(
    photo,
    place,
    { toolId: `layer:${kind}`, values: { ...values, strokes: [stroke] } },
    others,
  );
  return made && { photo: made.photo, on: { stepId: made.id, index: 0 } };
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
  const made = toolStep(tool, choice.values, others, place.groupId);
  const step = laidOnShown(photo, place.groupId)
    ? { ...made, onShown: true as const }
    : made;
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
  kind: StrokeKind;
  stroke: Stroke;
  on: RetouchOn;
  within?: Within;
  /** Vanishing Point: the plane what is copied goes along. */
  plane?: PlaneEdges;
  /** The photo it is copied from, when that is another. */
  from?: FromPhoto;
  /** Liquify: what is at the picture's edges stays on them (it does when left out). */
  pinned?: boolean;
};

/** The step a stroke went on, and which of its strokes it is. */
export type PaintedOn = { stepId: string; index: number };

/** Where a stroke goes in the document, with the picture it is on on a layer of its own, and what the layer it goes on with has to have. */
function whereGoes(
  photo: PhotoDocument,
  { kind, stroke, on, within = null, plane, from, pinned }: Painting,
  seen: Seen,
) {
  const doc = withLayer(photo, on);
  const marks = strokeMarks(kind, stroke, seen.frame, plane, !!from);
  const place = placeFor(doc, on, marks, seen);
  const going = goingAt(
    doc,
    place,
    kind,
    {
      ...withinValues(within),
      ...(from ? fromValues(from, seen.frame) : {}),
      ...(pinned === undefined ? {} : { pinned }),
    },
    plane,
  );
  return { doc, place, going };
}

/** The layer a stroke would be added to; null when it would have a new one, or can't be painted. */
export function strokeGoesOn(
  photo: PhotoDocument,
  painting: Painting,
  seen: Seen,
): Step | null {
  if (painting.on.held) return null;
  const { doc, place, going } = whereGoes(photo, painting, seen);
  return goesOn(doc, place, going.going);
}

/**
 * One stroke of healing, copying or dodging where `on` says: on the layer
 * the last one went on, or on a new one. Null when it can't be painted
 * there (`on.held`).
 */
export function paintRetouch(
  photo: PhotoDocument,
  { kind, stroke, on, ...more }: Painting,
  seen: Seen,
  others: string[],
): Edit<PaintedOn> | null {
  if (on.held) return null;
  const { doc, place, going } = whereGoes(
    photo,
    { kind, stroke, on, ...more },
    seen,
  );
  const made = strokeAt(doc, place, { kind, stroke }, going, others);
  return (
    made &&
    editTo(photo, made.photo, {
      label: `${getTool(`layer:${kind}`)?.name ?? ''} stroke`,
      result: made.on,
    })
  );
}

/** The layers of a kind a tool aimed at `on` goes back to: on that picture's layer, or on none; those that show and aren't locked. */
export function paintedLayers(
  photo: PhotoDocument,
  kind: HandKind,
  on: RetouchOn,
): Step[] {
  const picture =
    on.on === 'layer' && photo.steps.find((step) => step.id === on.stepId);
  const board = picture
    ? (outerMove(photo, picture.groupId) ?? boardOf(photo, picture)?.id)
    : undefined;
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
  kind: HandKind,
  on: RetouchOn,
): Step[] {
  const picked = selectedThing(photo);
  if (picked && isHandStep(picked)) {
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

/** Where a stroke copies from: there by hand (`from`, 0–1), or found by itself (`found`: the best place, or the next ones). */
export type StrokeSource = { from: { x: number; y: number }; found?: number };

/** A stroke copying from there; null: from what is found whenever it is drawn. */
const copyingFrom = (
  { from: _, found: _found, ...stroke }: Stroke,
  source: StrokeSource | null,
): Stroke => ({
  ...stroke,
  ...(source
    ? {
        from: source.from,
        ...(source.found ? { found: source.found } : {}),
      }
    : {}),
});

/**
 * Where a stroke on layer `step` has to go to copy what shows at its
 * source: right over the topmost retouching that changed that since. Null
 * where it is there already, and where it can't without covering what was
 * painted, or laid, over its own place.
 */
function overSource(
  photo: PhotoDocument,
  step: Step,
  index: number,
  marks: Marks,
  seen: Seen,
): Place | null {
  const at = stepIndex(photo, step.id);
  const painted = photo.steps.map((each, i) =>
    i > at && isHandStep(each) && isStepOn(photo, each)
      ? marksOf(each, seen.frame)
      : null,
  );
  const last = painted.findLastIndex(
    (over) => over && anyMeet(marks.reads, over.painted),
  );
  if (last < 0) return null;
  const { groupId } = photo.steps[last];
  if (groupId !== step.groupId) return null;
  const { painted: own } = marks;
  const props = stepLayers(step)?.[0]?.props ?? {};
  const kind = layerKindOf(step.toolId) ?? '';
  const plane = planeOf(props);
  // What copied its place since would copy what was there before. A fill
  // only looks round itself: it is filled again.
  const copied = (over: Marks, i: number) =>
    photo.steps[i].toolId !== 'layer:inpaint' && anyMeet(own, over.reads);
  const covers =
    painted.some(
      (over, i) =>
        over && i <= last && (anyMeet(own, over.painted) || copied(over, i)),
    ) ||
    strokesOf(step)
      .slice(index + 1)
      .some((each) => {
        const after = strokeMarks(kind, each, seen.frame, plane);
        return anyMeet(own, after.painted) || anyMeet(own, after.reads);
      }) ||
    laidOver(photo, [at + 1, last + 1], own, seen).length > 0;
  return covers
    ? null
    : {
        index: overRetouched(photo, last + 1, groupId),
        ...(groupId ? { groupId } : {}),
      };
}

/** The plane a layer's strokes copy along; none where the photo is face on. */
export function planeOf(
  props: Record<string, unknown>,
): PlaneEdges | undefined {
  if (!props.planeTop) return undefined;
  const plane = {
    top: props.planeTop,
    bottom: props.planeBottom,
  } as PlaneEdges;
  return isFlatPlane(plane) ? undefined : plane;
}

/** What a stroke's layer is besides its strokes, for one it goes on to instead. */
const keptOf = ({ values }: Step): FormValues =>
  Object.fromEntries(
    Object.entries(values).filter(
      ([key]) => key !== 'strokes' && key !== 'sample',
    ),
  );

/**
 * Where a stroke copies from, moved; null: left to be found whenever it is
 * drawn. Put where something was erased or painted since, it goes over
 * that: it copies what shows there. The result is where it is then.
 */
export function moveSource(
  photo: PhotoDocument,
  at: PaintedOn,
  source: StrokeSource | null,
  key?: string,
  seen?: Seen,
): Edit<PaintedOn> | null {
  const label = 'Move what is copied';
  const how = { label, ...(key ? { key } : {}) };
  const step = photo.steps.find(({ id }) => id === at.stepId);
  const stroke = step && strokesOf(step)[at.index];
  const kind = step && layerKindOf(step.toolId);
  if (source && seen && step && stroke && !isStepLocked(photo, step)) {
    const next = copyingFrom(stroke, source);
    const props = stepLayers(step)?.[0]?.props ?? {};
    const marks = strokeMarks(
      kind ?? '',
      next,
      seen.frame,
      planeOf(props),
      copiesElsewhere(props),
    );
    const place = overSource(photo, step, at.index, marks, seen);
    if (place) {
      const left = strokesOf(step).filter((_, i) => i !== at.index);
      const bare = left.every(({ erase }) => erase);
      // Put over it first: where that is stays the same as its own goes.
      const made = strokeAt(
        photo,
        place,
        { kind: kind as PaintKind, stroke: next },
        goingAt(photo, place, kind as PaintKind, keptOf(step)),
        [],
      );
      if (made) {
        const steps = made.photo.steps.flatMap((each) =>
          each.id !== step.id ? [each] : bare ? [] : [withStrokes(each, left)],
        );
        return editTo(
          photo,
          { ...made.photo, steps },
          { ...how, result: made.on },
        );
      }
    }
  }
  const edit = changeStroke(photo, at, (was) => copyingFrom(was, source), how);
  return edit && { ...edit, result: at };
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
