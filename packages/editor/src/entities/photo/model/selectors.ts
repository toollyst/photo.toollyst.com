import { getTool, toolZone, type Zone } from '@photo/engine-tools';

import type { ImageAsset } from '../../../shared/lib/image';

import type {
  Frame,
  Photo,
  PhotoNode,
  PhotoResults,
  Step,
  StepGroup,
} from './types';

/** Where a step sits: canvas operations, a layer in the stack, or export settings. */
export function stepZone(step: Pick<Step, 'toolId'>): Zone {
  const tool = getTool(step.toolId);
  return tool ? toolZone(tool) : 'layer';
}

/**
 * What Layers counts as layers: the stack's steps, without canvas and export
 * steps (the Output's) or the layers' own settings steps.
 */
export function layerCount(photo: Photo): { shown: number; all: number } {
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
export function zoneSpans(photo: Photo): Record<Zone, [number, number]> {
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
  photo: Photo,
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
  photo: Photo,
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

/** The tool of a board's own step, which holds its opacity, blend and mask. */
export const BOARD_TOOL = 'layer:board';

/** The board (layer) group a step is on, if any. */
export const boardOf = (photo: Photo, step: Step | undefined) =>
  step?.groupId && photo.groups[step.groupId]?.board
    ? photo.groups[step.groupId]
    : undefined;

/** The board a selection is in: the board itself or a step on it. */
export function selectedBoard(photo: Photo): StepGroup | undefined {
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
export function isStepLocked(photo: Photo, step: Step | undefined): boolean {
  if (!step) return false;
  if (step.locked) return true;
  const group = step.groupId ? photo.groups[step.groupId] : undefined;
  if (group?.locked) return true;
  return !!(group?.parentId && photo.groups[group.parentId]?.locked);
}

/** A step runs only when it and its group are both on. */
export const isStepOn = (photo: Photo, step: Step): boolean =>
  step.enabled &&
  (!step.groupId ||
    (photo.groups[step.groupId]?.enabled !== false &&
      photo.groups[photo.groups[step.groupId]?.parentId ?? '']?.enabled !==
        false));

export const sourceFrame = (photo: Photo): Frame => ({
  key: 'source',
  width: photo.source.width,
  height: photo.source.height,
  thumbUrl: photo.source.thumbUrl,
  url: photo.source.url,
  version: 'source',
});

/**
 * The pixels that reach step `index`: the closest computed result before it,
 * or its preview when that is newer (a large photo while a slider moves).
 */
export function inputAt(
  photo: Photo,
  results: PhotoResults | undefined,
  index: number,
): Frame {
  for (let i = index - 1; i >= 0; i--) {
    const step = photo.steps[i];
    const result = results?.steps[step.id];
    const preview = results?.previews?.[step.id];
    if (preview && preview.chain !== result?.chain) {
      return {
        key: step.id,
        width: preview.width,
        height: preview.height,
        thumbUrl: result?.thumbUrl ?? inputAt(photo, results, i).thumbUrl,
        version: `${preview.chain}:preview`,
        preview: true,
      };
    }
    if (result) {
      return {
        key: step.id,
        width: result.width,
        height: result.height,
        thumbUrl: result.thumbUrl,
        version: result.chain,
      };
    }
  }
  return sourceFrame(photo);
}

export function outputOf(
  photo: Photo,
  results: PhotoResults | undefined,
): ImageAsset {
  if (!photo.steps.length) return photo.source;
  if (results?.output !== undefined) return results.output ?? photo.source;
  return photo.savedOutput ?? photo.source;
}

export function nodeOf(
  photo: Photo,
  results: PhotoResults | undefined,
): PhotoNode {
  const { selection } = photo;
  if (selection.kind === 'source') {
    return { kind: 'source', frame: sourceFrame(photo), input: null };
  }
  if (selection.kind === 'group') {
    const group = photo.groups[selection.groupId];
    const span = group ? groupSpan(photo, group.id) : null;
    if (group && span) {
      return {
        kind: 'group',
        group,
        ...span,
        input: inputAt(photo, results, span.start),
        frame: inputAt(photo, results, span.end + 1),
      };
    }
  }
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    if (index >= 0) {
      const step = photo.steps[index];
      const input = inputAt(photo, results, index);
      const result = results?.steps[step.id];
      const computed = result || results?.previews?.[step.id];
      return {
        kind: 'step',
        index,
        step,
        input,
        result,
        frame: computed ? inputAt(photo, results, index + 1) : input,
      };
    }
  }
  return {
    kind: 'output',
    asset: outputOf(photo, results),
    input: photo.steps.length ? sourceFrame(photo) : null,
  };
}

/** Where a new step goes: right after the selected step, else at the end. */
export function insertionIndex(photo: Photo): number {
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
