import type { JsonObject, JsonValue } from '@photo/director';
import {
  type AnyTool,
  hasHeavyLayer,
  materialize,
  plainText,
  valuesOf,
} from '@photo/engine';
import {
  BOARD_TOOL,
  isStepLocked,
  isStepOn,
  type PhotoDocument,
  photoFields,
  type Step,
  type StepGroup,
  type StepRow,
  stepRows,
  stepZone,
  zoneSpans,
} from '@photo/engine-director';
import { getTool, toolZone } from '@photo/engine-tools';

import { toolFields } from '../schema';
import type { PhotoView } from './deps';

/** A tool in a line or two, for a list. */
export const toolLine = (tool: AnyTool): JsonObject => ({
  toolId: tool.id,
  name: tool.name,
  what: tool.description,
  category: tool.category,
  // Where its step goes: the canvas (crop, size), a layer, or the export.
  zone: toolZone(tool),
});

/** Whether a tool downloads and runs a model (subject cutout) the first time. */
export const isHeavyTool = (tool: AnyTool) =>
  hasHeavyLayer(materialize(tool, { toolId: tool.id, values: {} }));

/** The values of a step an agent can read and set, by field. */
function settableValues(tool: AnyTool, step: Step): JsonObject {
  const values = valuesOf(tool, step);
  return Object.fromEntries(
    Object.keys(toolFields(tool)).map((key) => [key, values[key] as JsonValue]),
  );
}

/** One step, as an agent reads it. */
export function describeStep(photo: PhotoDocument, step: Step): JsonObject {
  const tool = getTool(step.toolId);
  return {
    stepId: step.id,
    toolId: step.toolId,
    name: tool?.name ?? step.toolId,
    ...(tool
      ? { summary: tool.summarize(valuesOf(tool, step), plainText) }
      : { note: 'This tool is not available.' }),
    hidden: !isStepOn(photo, step),
    locked: isStepLocked(photo, step),
    ...(tool ? { values: settableValues(tool, step) } : {}),
  };
}

const kindOf = (group: StepGroup) =>
  group.board
    ? group.adjusts
      ? 'layer of adjustments'
      : 'layer'
    : group.toolId
      ? 'tool with its own layers'
      : 'recipe';

function describeRow(photo: PhotoDocument, row: StepRow): JsonObject {
  if (row.kind === 'step') return describeStep(photo, row.step);
  const { group, start, end } = row;
  // A layer's own step holds its blend and mask; its things follow it.
  const own = photo.steps
    .slice(start, end + 1)
    .find((step) => step.groupId === group.id && step.toolId === BOARD_TOOL);
  return {
    groupId: group.id,
    kind: kindOf(group),
    name: group.name,
    hidden: !group.enabled,
    locked: group.locked === true,
    ...(group.strength !== undefined ? { strength: group.strength } : {}),
    ...(own ? { settingsStepId: own.id } : {}),
    contains: stepRows(photo, start, end + 1, group.id)
      .filter((inner) => inner.kind !== 'step' || inner.step.id !== own?.id)
      .map((inner) => describeRow(photo, inner)),
  };
}

/**
 * A photo's steps as the Layers window and the Output show them: what
 * changes the canvas first, then the layers from the bottom up, then the
 * export settings.
 */
export function describePhoto(photo: PhotoView): JsonObject {
  const { document } = photo;
  const spans = zoneSpans(document);
  const zone = (name: 'canvas' | 'export') =>
    document.steps
      .slice(...spans[name])
      .map((step) => describeStep(document, step));
  const { selection } = document;
  return {
    photoId: photo.id,
    name: photo.name,
    width: photo.width,
    height: photo.height,
    canvas: zone('canvas'),
    layers: stepRows(document, ...spans.layer).map((row) =>
      describeRow(document, row),
    ),
    export: zone('export'),
    selected:
      selection.kind === 'step'
        ? { stepId: selection.stepId }
        : selection.kind === 'group'
          ? { groupId: selection.groupId }
          : selection.kind,
    proposed: photo.proposed,
  };
}

/** The other photos a step of this tool starts filled with. */
export const combinesPhotos = (tool: AnyTool) => photoFields(tool).length > 0;

export { stepZone };
