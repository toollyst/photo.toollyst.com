import type { PresetStep } from '@photo/engine';
import { getTool, toolZone, type Zone } from '@photo/engine-tools';

import type { PhotoDocument, Step, StepGroup } from './document';

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Where a step sits: canvas operations, a layer in the stack, or export settings. */
export function stepZone(step: Pick<Step, 'toolId'>): Zone {
  const tool = getTool(step.toolId);
  return tool ? toolZone(tool) : 'layer';
}

/** The tool of a board's own step, which holds its opacity, blend and mask. */
export const BOARD_TOOL = 'layer:board';

/** The path layer's tool: what outlines become (Convert to path and the like). */
export const PATH_TOOL = 'layer:path';

/** The shape layer's tool. */
export const SHAPE_TOOL = 'layer:shape';

/** Where step `id` is in the photo's steps; −1 when it is not there. */
export const stepIndex = (photo: Pick<PhotoDocument, 'steps'>, id: string) =>
  photo.steps.findIndex((step) => step.id === id);

/**
 * What Layers counts as layers: the stack's steps, without canvas and export
 * steps (the Output's) or the layers' own settings steps.
 */
export function layerCount(photo: Steps): { shown: number; all: number } {
  const layers = photo.steps.filter(
    (step) => stepZone(step) === 'layer' && step.toolId !== BOARD_TOOL,
  );
  return {
    shown: layers.filter((step) => isStepOn(photo, step)).length,
    all: layers.length,
  };
}

const ZONE_ORDER: Record<Zone, number> = { canvas: 0, layer: 1, export: 2 };

/**
 * Steps in zone order, canvas first and export last, each zone keeping its
 * own order. A group's steps in one zone stay next to each other.
 */
export const inZoneOrder = <T extends Pick<Step, 'toolId'>>(steps: T[]): T[] =>
  steps
    .map((step, index) => ({ step, index, zone: ZONE_ORDER[stepZone(step)] }))
    .sort((a, b) => a.zone - b.zone || a.index - b.index)
    .map(({ step }) => step);

/** Index range `[start, end)` of each zone in the photo's steps. */
export function zoneSpans(
  photo: Pick<PhotoDocument, 'steps'>,
): Record<Zone, [number, number]> {
  const zones = photo.steps.map(stepZone);
  const canvas = zones.findIndex((zone) => zone !== 'canvas');
  const layersEnd = zones.indexOf('export');
  const count = zones.length;
  const start = canvas < 0 ? count : canvas;
  const end = layersEnd < 0 ? count : layersEnd;
  return { canvas: [0, start], layer: [start, end], export: [end, count] };
}

/**
 * The group holding a step at the top: the recipe a layer sits in, or the
 * step's own group. Groups nest one deep: a layer (board) inside a recipe.
 */
export function outerGroupId(
  groups: Record<string, StepGroup>,
  step: Pick<Step, 'groupId'> | undefined,
): string | undefined {
  if (!step?.groupId) return undefined;
  return groups[step.groupId]?.parentId ?? step.groupId;
}

/** Whether a step is in a group: in it, or on a layer inside it. */
export const inGroup = (
  groups: Record<string, StepGroup>,
  step: Pick<Step, 'groupId'> | undefined,
  groupId: string,
) =>
  !!step?.groupId &&
  (step.groupId === groupId || groups[step.groupId]?.parentId === groupId);

/** A row in the Layers list: one step, or a group of adjacent steps. */
export type StepRow =
  | { kind: 'step'; index: number; step: Step }
  | { kind: 'group'; group: StepGroup; start: number; end: number };

/**
 * Rows for steps `from` to `to` (exclusive); the whole list by default.
 * Inside a group (`within`), the layers on it are rows of their own.
 */
export function stepRows(
  photo: Steps,
  from = 0,
  to = photo.steps.length,
  within?: string,
): StepRow[] {
  const keyOf = (step: Step) =>
    within
      ? step.groupId === within
        ? undefined
        : step.groupId
      : outerGroupId(photo.groups, step);
  const rows: StepRow[] = [];
  for (let i = from; i < to; i++) {
    const step = photo.steps[i];
    const key = keyOf(step);
    const group = key ? photo.groups[key] : undefined;
    if (!group) {
      rows.push({ kind: 'step', index: i, step });
      continue;
    }
    let end = i;
    while (end + 1 < to && keyOf(photo.steps[end + 1]) === group.id) end++;
    rows.push({ kind: 'group', group, start: i, end });
    i = end;
  }
  return rows;
}

/**
 * First and last step index of a group, or null when it has none. A recipe
 * may have canvas or export steps apart from its layers; the span is its
 * layers when it has any.
 */
export function groupSpan(
  photo: Steps,
  groupId: string,
): { start: number; end: number } | null {
  const member = (step: Step | undefined) =>
    inGroup(photo.groups, step, groupId);
  const members = photo.steps.flatMap((step, index) =>
    member(step) ? [index] : [],
  );
  if (!members.length) return null;
  const layered = members.find(
    (index) => stepZone(photo.steps[index]) === 'layer',
  );
  const start = layered ?? members[0];
  const zone = stepZone(photo.steps[start]);
  let end = start;
  while (
    member(photo.steps[end + 1]) &&
    stepZone(photo.steps[end + 1]) === zone
  )
    end++;
  return { start, end };
}

/** The board (layer) group a step is on, if any. */
export const boardOf = (
  photo: Pick<PhotoDocument, 'groups'>,
  step: Step | undefined,
) =>
  step?.groupId && photo.groups[step.groupId]?.board
    ? photo.groups[step.groupId]
    : undefined;

/** The board a selection is in: the board itself or a step on it. */
export function selectedBoard(photo: PhotoDocument): StepGroup | undefined {
  const { selection } = photo;
  if (selection.kind === 'group') {
    const group = photo.groups[selection.groupId];
    return group?.board ? group : undefined;
  }
  if (selection.kind !== 'step') return undefined;
  return boardOf(
    photo,
    photo.steps.find((step) => step.id === selection.stepId),
  );
}

/**
 * Each board's own step first in its group, wherever a drag put it: the
 * worker reads the board's settings from its first step.
 */
export function boardsFirst(
  steps: Step[],
  groups: Record<string, StepGroup>,
): Step[] {
  const out = [...steps];
  for (const [id, group] of Object.entries(groups)) {
    if (!group.board) continue;
    const first = out.findIndex((step) => step.groupId === id);
    const own = out.findIndex(
      (step) => step.groupId === id && step.toolId === BOARD_TOOL,
    );
    if (first < 0 || own <= first) continue;
    const [step] = out.splice(own, 1);
    out.splice(first, 0, step);
  }
  return out;
}

/** Locked on its own, or in a locked layer or recipe: it stays put on the canvas. */
export function isStepLocked(
  photo: Pick<PhotoDocument, 'groups'>,
  step: Step | undefined,
): boolean {
  if (!step) return false;
  if (step.locked) return true;
  const group = step.groupId ? photo.groups[step.groupId] : undefined;
  if (group?.locked) return true;
  return !!(group?.parentId && photo.groups[group.parentId]?.locked);
}

/** A step runs only when it and its group are both on. */
export const isStepOn = (
  photo: Pick<PhotoDocument, 'groups'>,
  step: Step,
): boolean =>
  step.enabled &&
  (!step.groupId ||
    (photo.groups[step.groupId]?.enabled !== false &&
      photo.groups[photo.groups[step.groupId]?.parentId ?? '']?.enabled !==
        false));

/** Where a new step goes: right after the selected step, else at the end. */
export function insertionIndex(photo: PhotoDocument): number {
  const { selection } = photo;
  if (selection.kind === 'source') return 0;
  if (selection.kind === 'group') {
    const span = groupSpan(photo, selection.groupId);
    if (span) return span.end + 1;
  }
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    if (index >= 0) return index + 1;
  }
  return photo.steps.length;
}

/**
 * The steps of a photo worth saving as a recipe: the ones that are on, or
 * only those `stepIds` names (a group's id names its steps). Recipes are
 * flattened; layers (boards) stay layers, by name.
 */
export function recipeSteps(
  photo: PhotoDocument,
  stepIds?: readonly string[],
): PresetStep[] {
  const wanted = stepIds ? new Set(stepIds) : null;
  return photo.steps
    .filter(
      (step) =>
        isStepOn(photo, step) &&
        (!wanted ||
          wanted.has(step.id) ||
          [...wanted].some((id) => inGroup(photo.groups, step, id))),
    )
    .map((step) => {
      const board = boardOf(photo, step);
      return {
        toolId: step.toolId,
        values: step.values,
        ...(step.knobs ? { knobs: step.knobs } : {}),
        ...(board ? { board: board.name } : {}),
      };
    });
}
