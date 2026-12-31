import type { Rect } from '@photo/engine';
import { getLayerSpec, layerKindOf, movesPicture } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { maskOnOf } from '../area/area-uses';
import type { PhotoDocument, Step, StepGroup } from '../document';
import { type Edit, toolStep } from '../edit';
import { isThing } from '../layers/draws';
import { layerName } from '../layers/layer-name';
import { isThingStep } from '../layers/thing-step';
import { ownEnd } from '../photo/own-steps';
import {
  BOARD_TOOL,
  boardOf,
  groupChain,
  groupSpan,
  isStepLocked,
  onlyThingOn,
  ownStepOf,
  parentOf,
  stepIndex,
  stepOf,
} from '../read';
import {
  type Unit,
  unitBelow,
  unitLevel,
  unitOf,
  unitSteps,
} from '../retouch/bake';
import { isRetouchStep } from '../retouch/retouch';
import { clippedBy, clipTo, releaseClip } from './clip';
import { maskNow } from './mask-parts';

/*
 * A layer for the one under it only. A correction is put, with its mask, on
 * top of that thing's own layer: a layer's corrections change what is on it
 * before it is laid with its opacity and blend, so what shows through it
 * stays as it is (Photoshop's clipped adjustment). A thing that draws itself
 * is kept inside the shape of the one under it instead (`clipTo`).
 */

/** Why a layer can't be for the one under it only. */
export type NotOnlyBelow =
  /** The one under it is a correction too. */
  | 'correction'
  /** Several things are on it. */
  | 'several'
  /** It passes through to what is under it. */
  | 'through'
  /** It moves what is on it as one picture. */
  | 'moved'
  | 'locked'
  /** Only how light the other is, with no mask of its own beside it (`brightness`). */
  | 'masked';

export type OnlyBelow = {
  /** `correct`: a correction put on the other's layer. `inside`: a thing kept inside its shape. */
  how: 'correct' | 'inside';
  on: boolean;
  /** The layer it is for, as the layers' list calls it. */
  name: string;
  /** Why it can't be put on; it can always be put off, unless it is locked. */
  held?: NotOnlyBelow;
  /** `inside`: whether by how light the other is, and why that can't be. */
  brightness?: boolean;
  brightnessHeld?: NotOnlyBelow;
};

/** Whether a layer changes what is under it: a correction, or one a blur is on alone. */
function isCorrection(unit: Unit): boolean {
  if (unit.kind === 'group') return unit.group.adjusts === true;
  const { step } = unit;
  const spec = getLayerSpec(layerKindOf(step.toolId) ?? '');
  return spec?.role === 'pixel' && !isThingStep(step) && !isRetouchStep(step);
}

/** The layer a correction is on with only the thing it corrects, and that thing. */
function putOn(
  photo: PhotoDocument,
  unit: Unit,
): { board: StepGroup; thing: Step } | null {
  const id = unitLevel(photo, unit);
  const thing = id && onlyThingOn(photo, id);
  const board = id ? photo.groups[id] : undefined;
  return thing && board && !unitSteps(unit).includes(thing)
    ? { board, thing }
    : null;
}

/** The layer under one, when it isn't the photo. */
function overThing(photo: PhotoDocument, unit: Unit): Unit | null {
  const below = unitBelow(photo, unit);
  if (!below) return null;
  if (below.kind === 'group') return below;
  if (isThingStep(below.step)) return below;
  // What was retouched of the photo is the photo still.
  if (isRetouchStep(below.step)) return null;
  return stepIndex(photo, below.step.id) < ownEnd(photo) ? null : below;
}

const nameOf = (photo: PhotoDocument, unit: Unit): string => {
  if (unit.kind === 'step') return layerName(photo, unit.step);
  const own = ownStepOf(photo, unit.group.id);
  return own ? layerName(photo, own) : unit.group.name;
};

/** Why a correction can't be put on the layer `under` it. */
function heldBy(photo: PhotoDocument, under: Unit): NotOnlyBelow | undefined {
  const [first] = unitSteps(under);
  if (isStepLocked(photo, first)) return 'locked';
  if (under.kind === 'step') {
    return isThingStep(under.step) ? undefined : 'correction';
  }
  const { group } = under;
  if (group.adjusts) return 'correction';
  if (group.passThrough) return 'through';
  if (!group.board || !onlyThingOn(photo, group.id)) return 'several';
  const own = ownStepOf(photo, group.id);
  return own &&
    movesPicture(
      own.values.placement as Parameters<typeof movesPicture>[0],
      own.values.source as Rect | undefined,
    )
    ? 'moved'
    : undefined;
}

/** The unit an id stands for: a blur alone on a correction's layer is that layer. */
function layerUnit(photo: PhotoDocument, id: string): Unit | null {
  const step = stepOf(photo, id);
  const board = step && boardOf(photo, step);
  return unitOf(
    photo,
    board?.adjusts && onlyThingOn(photo, board.id) === step ? board.id : id,
  );
}

/** The mask what a thing is kept inside of is on (`maskOnOf`). */
const maskId = (photo: PhotoDocument, unit: Unit): string | null => {
  const own =
    unit.kind === 'step' ? unit.step : ownStepOf(photo, unit.group.id);
  if (!own) return null;
  const thing =
    own.toolId === BOARD_TOOL && onlyThingOn(photo, own.groupId ?? '');
  return maskOnOf(photo, thing || own);
};

/** What a layer is clipped by, wherever its mask is. */
function insideOf(
  photo: PhotoDocument,
  unit: Unit,
): { id: string; by: string } | null {
  const ids = [
    maskId(photo, unit),
    unit.kind === 'group' ? unit.group.id : boardOf(photo, unit.step)?.id,
  ];
  for (const id of ids) {
    const by = id && clippedBy(photo, id);
    if (id && by) return { id, by };
  }
  return null;
}

/** A thing's own layer when it is alone there: that is what lies over others. */
function whole(photo: PhotoDocument, unit: Unit): Unit {
  const board = unit.kind === 'step' ? boardOf(photo, unit.step) : undefined;
  return board &&
    unit.kind === 'step' &&
    onlyThingOn(photo, board.id) === unit.step
    ? (unitOf(photo, board.id) ?? unit)
    : unit;
}

/**
 * Whether the layer `id` (a step's or a layer's) is for the one under it
 * only, and whether it can be: null where there is nothing to switch, over
 * the photo itself.
 */
export function onlyBelow(photo: PhotoDocument, id: string): OnlyBelow | null {
  const found = layerUnit(photo, id);
  if (!found) return null;
  const locked = isStepLocked(photo, unitSteps(found)[0]);
  if (isCorrection(found)) {
    // Clipped by a layer before there was a way to be put on it.
    const clip = insideOf(photo, found);
    if (clip) return clipped(photo, clip, 'correct', locked);
    const on = putOn(photo, found);
    if (on) {
      return {
        how: 'correct',
        on: true,
        name: layerName(photo, on.thing),
        ...(locked ? { held: 'locked' as const } : {}),
      };
    }
    const under = overThing(photo, found);
    if (!under) return null;
    const held = locked ? 'locked' : heldBy(photo, under);
    return {
      how: 'correct',
      on: false,
      name: nameOf(photo, under),
      ...(held ? { held } : {}),
    };
  }
  const unit = whole(photo, found);
  const steps = unitSteps(unit);
  if (!steps.some((step) => isThing(photo, step))) return null;
  const clip = insideOf(photo, unit);
  if (clip) return clipped(photo, clip, 'inside', locked);
  const under = overThing(photo, unit);
  const on = maskId(photo, unit);
  if (!under || !on) return null;
  const held = locked
    ? 'locked'
    : isCorrection(under)
      ? 'correction'
      : undefined;
  const mask = maskNow(photo, on);
  const brightnessHeld =
    held ??
    (mask && mask !== 'brightness' && mask.is === 'parts'
      ? 'masked'
      : undefined);
  return {
    how: 'inside',
    on: false,
    name: nameOf(photo, under),
    ...(held ? { held } : {}),
    brightness: false,
    ...(brightnessHeld ? { brightnessHeld } : {}),
  };
}

function clipped(
  photo: PhotoDocument,
  { id, by }: { id: string; by: string },
  how: OnlyBelow['how'],
  locked: boolean,
): OnlyBelow {
  const other = unitOf(photo, by);
  const mask = maskNow(photo, id);
  const brightness = mask === 'brightness';
  const held = locked ? ('locked' as const) : undefined;
  // Only the clip itself, or a mask beside it that a brightness can't join.
  const beside =
    !!mask && mask !== 'brightness' && (mask.parts.length > 1 || mask.invert);
  const brightnessHeld = held ?? (beside ? ('masked' as const) : undefined);
  return {
    how,
    on: true,
    name: other ? nameOf(photo, other) : '',
    ...(held ? { held } : {}),
    brightness,
    ...(brightnessHeld ? { brightnessHeld } : {}),
  };
}

/** Steps on the layer `boardId` (undefined: on none), what is on layers among them left there. */
const onBoard = (
  photo: PhotoDocument,
  unit: Unit,
  boardId: string | undefined,
): Pick<PhotoDocument, 'steps' | 'groups'> => {
  const moved = unitSteps(unit);
  if (unit.kind === 'step') {
    const { groupId: _, ...rest } = unit.step;
    return {
      steps: [boardId ? { ...rest, groupId: boardId } : rest],
      groups: photo.groups,
    };
  }
  const { parent: _, ...rest } = unit.group;
  return {
    steps: moved,
    groups: {
      ...photo.groups,
      [unit.group.id]: boardId ? { ...rest, parent: boardId } : rest,
    },
  };
};

/** The photo with a unit put right over the last of `boardId`'s steps, on that layer or, `out`, right above it. */
function placedOver(
  photo: PhotoDocument,
  unit: Unit,
  boardId: string,
  out: boolean,
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const { steps, groups } = onBoard(
    photo,
    unit,
    out ? parentOf(photo.groups, boardId) : boardId,
  );
  const moved = new Set(unitSteps(unit).map(({ id }) => id));
  const rest = photo.steps.filter(({ id }) => !moved.has(id));
  const span = groupSpan({ ...photo, steps: rest }, boardId);
  rest.splice((span?.end ?? rest.length - 1) + 1, 0, ...steps);
  return { steps: rest, groups };
}

/** The photo with a thing that is on no layer of its own on one: how it is laid (opacity, blend) is that layer's now. */
export function onOwnLayer(
  photo: PhotoDocument,
  thing: Step,
): { photo: PhotoDocument; boardId: string } | null {
  const board = getTool(BOARD_TOOL);
  const at = photo.steps.indexOf(thing);
  if (!board || at < 0) return null;
  const id = crypto.randomUUID();
  const { groupId, ...rest } = thing;
  const { opacity, blend, ...values } = rest.values;
  const own = toolStep(
    board,
    {
      ...(opacity === undefined ? {} : { opacity }),
      ...(blend === undefined ? {} : { blend }),
    },
    [],
    id,
  );
  const steps = [...photo.steps];
  steps.splice(at, 1, own, { ...rest, values, groupId: id });
  const level = groupChain(photo.groups, groupId).find(
    (each) => photo.groups[each]?.board,
  );
  return {
    boardId: id,
    photo: {
      ...photo,
      steps,
      groups: {
        ...photo.groups,
        [id]: {
          id,
          name: layerName(photo, thing),
          enabled: true,
          board: true,
          ...(level ? { parent: level } : {}),
        },
      },
    },
  };
}

/** What `onlyBelow` is switched on with. */
export type OnlyBelowHow = {
  on: boolean;
  /** Of a thing: by how light the other is, not by its shape. */
  brightness?: boolean;
};

/**
 * Puts the layer `id` for the one under it only, or takes that back: one
 * undo. A correction goes, with its mask, on top of that thing's layer, and
 * back right above it; a thing is kept inside the other's shape, or by how
 * light it is, with the mask it has. Null when it can't be, or already is.
 */
export function setOnlyBelow(
  photo: PhotoDocument,
  id: string,
  { on, brightness = false }: OnlyBelowHow,
): Edit<unknown> | null {
  const now = onlyBelow(photo, id);
  const found = layerUnit(photo, id);
  if (!now || !found) return null;
  const clip = insideOf(photo, whole(photo, found));
  if (clip) {
    if (now.held) return null;
    if (!on) return releaseClip(photo, [clip.id]);
    return now.brightness === brightness || now.brightnessHeld
      ? null
      : clipTo(photo, { ids: [clip.id], by: clip.by, brightness });
  }
  if (now.on === on) return null;
  if (now.how === 'inside') {
    if (brightness ? now.brightnessHeld : now.held) return null;
    const unit = whole(photo, found);
    const under = overThing(photo, unit);
    const ids = maskId(photo, unit);
    if (!under || !ids) return null;
    const by = under.kind === 'step' ? under.step.id : under.group.id;
    return clipTo(photo, { ids: [ids], by, brightness });
  }
  if (now.held) return null;
  const { selection } = photo;
  const label = on ? 'Correct one layer only' : 'Correct all layers under it';
  if (!on) {
    const boardId = unitLevel(photo, found);
    if (!boardId) return null;
    const placed = placedOver(photo, found, boardId, true);
    return { label, ...placed, selection, result: undefined };
  }
  const under = overThing(photo, found);
  if (!under) return null;
  const made =
    under.kind === 'group'
      ? { photo, boardId: under.group.id }
      : onOwnLayer(photo, under.step);
  if (!made) return null;
  const unit = unitOf(
    made.photo,
    found.kind === 'group' ? found.group.id : found.step.id,
  );
  if (!unit) return null;
  const placed = placedOver(made.photo, unit, made.boardId, false);
  return { label, ...placed, selection, result: undefined };
}
