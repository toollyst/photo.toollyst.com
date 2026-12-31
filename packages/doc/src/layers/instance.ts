import {
  copiedBox,
  FULL_PLACEMENT,
  NINE_SLICE_GUIDES,
  type Placement,
  type Rect,
  type Size,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument } from '../document';
import { type Edit, mixValues, toolStep } from '../edit';
import { copiesOf, renamedGroups } from '../edits';
import { BOARD_TOOL, groupSteps } from '../read';
import { originalBox } from './copies';
import { layerName } from './layer-name';
import { addLayer } from './layers';
import { overriddenSteps, overridesOf } from './symbol-overrides';

export const INSTANCE_TOOL = 'layer:instance';

/**
 * A new layer on top drawing the layer `of` (a step or a layer's id) again,
 * as a symbol instance or a linked smart object: `placement` moves it from
 * where the original is (the whole picture: right over it). One undo; the
 * instance's step id. Null when there is no such layer.
 */
export function addInstance(
  photo: PhotoDocument,
  of: string,
  placement?: Placement,
): Edit<string> | null {
  if (!isThere(photo, of)) return null;
  return addLayer(
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: INSTANCE_TOOL,
      values: { of, ...(placement ? { placement } : {}) },
      name: 'Instance',
    },
    [],
  );
}

const isThere = (photo: PhotoDocument, of: string) =>
  photo.steps.some((step) => step.id === of) || !!photo.groups[of];

/** How far a new copy lies from its original each way, a share of the shorter side. */
const BESIDE = 0.04;

/**
 * A linked copy of the layer `of` (a step or a layer's id) as a hand makes
 * one: its box is its original's, a little off it, so it is there to be
 * taken; on top. `frame` is the picture the layers draw on, in pixels. One
 * undo; the copy's step id. Null when there is no such layer.
 */
export function copyLinked(
  photo: PhotoDocument,
  of: string,
  frame: Size,
): Edit<string> | null {
  const source = isThere(photo, of) ? originalBox(photo, of, frame) : null;
  if (!source) return null;
  const short = Math.min(frame.width, frame.height) * BESIDE;
  const own = photo.groups[of]?.name;
  const step = photo.steps.find(({ id }) => id === of);
  return addLayer(
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: INSTANCE_TOOL,
      values: {
        of,
        source,
        placement: {
          ...source,
          x: source.x + short / frame.width,
          y: source.y + short / frame.height,
        },
        aspect: frame.width / frame.height,
      },
      name: own ?? (step ? layerName(photo, step) : 'Instance'),
    },
    [],
  );
}

/**
 * Illustrator's Break Link to Symbol (and a smart object's contents taken
 * out): the instance `stepId` replaced by a copy of what it drew, on a
 * layer of its own in its place carrying the instance's placement,
 * opacity, blend and mask, so nothing moves. The copy is shown (an
 * instance draws its original hidden or not) and no longer follows the
 * original. `frame` is the picture the layers draw on, in pixels. One undo;
 * the new layer's id. Null when it is no instance, its original is gone, it
 * scales by 9-slice guides or is bent out of its original's box (rasterize
 * it instead).
 */
export function breakInstance(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
): Edit<string> | null {
  const index = photo.steps.findIndex((step) => step.id === stepId);
  const instance = photo.steps[index];
  const board = getTool(BOARD_TOOL);
  if (!instance || instance.toolId !== INSTANCE_TOOL || !board) return null;
  // A layer has no 9-slice guides: its copy would scale as one picture.
  if (instance.values.nineSlice === true) return null;
  const of = String(instance.values.of ?? '');
  const group = photo.groups[of];
  // As this instance draws it: its overrides kept in the copy.
  const original = overriddenSteps(
    group
      ? groupSteps(photo, of)
      : photo.steps.filter((step) => step.id === of),
    overridesOf(instance),
  );
  if (!original.length) return null;
  const boardId = crypto.randomUUID();
  const ids = new Map<string, string>(group ? [[of, crypto.randomUUID()]] : []);
  const copies = copiesOf(original, ids).map((step) =>
    group ? step : { ...step, enabled: true, groupId: boardId },
  );
  const copiedGroups = group ? renamedGroups(photo.groups, ids, true) : {};
  if (group) {
    const top = ids.get(of) as string;
    copiedGroups[top] = {
      ...copiedGroups[top],
      enabled: true,
      parent: boardId,
    };
  }
  const boxOf = (key: 'placement' | 'source') =>
    (instance.values[key] as Placement | undefined) ?? FULL_PLACEMENT;
  const placement = copiedBox(boxOf('placement'), boxOf('source'), frame);
  if (!placement) return null;
  const own = toolStep(
    board,
    { ...mixValues(instance.values), placement },
    [],
    boardId,
  );
  const steps = [...photo.steps];
  steps.splice(index, 1, own, ...copies);
  const parent = instance.groupId;
  const name = group?.name ?? getTool(original[0].toolId)?.name ?? 'Layer';
  return {
    label: 'Break link to symbol',
    steps,
    groups: {
      ...photo.groups,
      ...copiedGroups,
      [boardId]: {
        id: boardId,
        name,
        enabled: true,
        board: true,
        ...(parent && photo.groups[parent]?.board ? { parent } : {}),
      },
    },
    selection: { kind: 'group', groupId: boardId },
    result: boardId,
  };
}

/**
 * Illustrator's 9-slice scaling on the instance `stepId`: `guides` (the
 * middle cell, 0–1 of the part of the original with something on it; the
 * last ones or a quarter in when left out) keep its corners' size when it
 * is scaled; null turns it off. One undo; null when it is no instance, the
 * guides leave no cell or nothing changes.
 */
export function setNineSlice(
  photo: PhotoDocument,
  stepId: string,
  guides: Rect | null | undefined,
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step || step.toolId !== INSTANCE_TOOL) return null;
  const on = step.values.nineSlice === true;
  const now = (step.values.slices as Rect | undefined) ?? NINE_SLICE_GUIDES;
  if (guides === null) {
    if (!on) return null;
    return valuesEdit(photo, stepId, { nineSlice: false }, 'Release 9-slice');
  }
  const next = guides ?? now;
  const inside = (start: number, size: number) =>
    start >= 0 && size >= 0 && start + size <= 1;
  if (!inside(next.x, next.width) || !inside(next.y, next.height)) return null;
  const same =
    next.x === now.x &&
    next.y === now.y &&
    next.width === now.width &&
    next.height === now.height;
  if (on && same) return null;
  const slices = {
    x: next.x,
    y: next.y,
    width: next.width,
    height: next.height,
  };
  return valuesEdit(
    photo,
    stepId,
    { nineSlice: true, slices },
    '9-slice scaling',
  );
}

function valuesEdit(
  photo: PhotoDocument,
  stepId: string,
  values: Record<string, unknown>,
  label: string,
): Edit {
  return {
    label,
    steps: photo.steps.map((step) =>
      step.id === stepId
        ? { ...step, values: { ...step.values, ...values } }
        : step,
    ),
    selection: photo.selection,
    result: undefined,
  };
}
