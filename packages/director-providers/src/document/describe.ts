import type { JsonObject, JsonValue } from '@photo/director';
import {
  type AnyTool,
  type Area,
  defaultValues,
  fieldSpec,
  hasHeavyLayer,
  materialize,
  plainText,
  valuesOf,
} from '@photo/engine';
import {
  BOARD_TOOL,
  type DocumentDiff,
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

/** How much of a photo get_photo gives. */
export type Detail =
  /** One line per layer: ids, tools, summaries. */
  | 'summary'
  /** Also each step's values that differ from its tool's defaults. */
  | 'layers'
  /** One step or group, with every value. */
  | { id: string };

type Values = 'none' | 'changed' | 'all';

/**
 * A field's value as an agent reads it: a color table by its name (its
 * bytes say nothing to a model), brush strokes counted unless it asked for
 * every value.
 */
function readable(
  tool: AnyTool,
  key: string,
  value: unknown,
  all: boolean,
): JsonValue {
  if (!(key in tool.fields)) return value as JsonValue;
  const { type } = fieldSpec(tool, key);
  if (type === 'lut') {
    return { name: (value as { name?: string } | undefined)?.name ?? '' };
  }
  if (type === 'strokes' && !all && Array.isArray(value)) {
    return `${value.length} strokes`;
  }
  return value as JsonValue;
}

/**
 * The values of a step an agent can read and set, by field: all of them, or
 * only those that differ from the tool's defaults. All leaves out a field
 * the form hides at its default (a clip's source while there is no clip).
 */
function settableValues(tool: AnyTool, step: Step, all: boolean): JsonObject {
  const values = valuesOf(tool, step);
  const defaults = defaultValues(tool);
  return Object.fromEntries(
    Object.keys(toolFields(tool)).flatMap((key) => {
      const changed =
        JSON.stringify(values[key]) !== JSON.stringify(defaults[key]);
      const shown = fieldSpec(tool, key).visible?.(values) ?? true;
      return changed || (all && shown)
        ? [[key, readable(tool, key, values[key], all)]]
        : [];
    }),
  );
}

/** A step in one line: its id, tool and summary; hidden or locked only when so. */
export function stepLine(photo: PhotoDocument, step: Step): JsonObject {
  const tool = getTool(step.toolId);
  return {
    stepId: step.id,
    toolId: step.toolId,
    ...(tool
      ? { summary: tool.summarize(valuesOf(tool, step), plainText) }
      : { note: 'This tool is not available.' }),
    ...(isStepOn(photo, step) ? {} : { hidden: true }),
    ...(isStepLocked(photo, step) ? { locked: true } : {}),
  };
}

/**
 * One step, as an agent reads it: its line, and its values (those that
 * differ from the defaults, or all of them).
 */
export function describeStep(
  photo: PhotoDocument,
  step: Step,
  values: Values = 'changed',
): JsonObject {
  const tool = getTool(step.toolId);
  const set =
    tool && values !== 'none'
      ? settableValues(tool, step, values === 'all')
      : {};
  return {
    ...stepLine(photo, step),
    ...(Object.keys(set).length ? { values: set } : {}),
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

/** A group in one line: id, kind, name; hidden, locked and strength only when set. */
const groupLine = (group: StepGroup): JsonObject => ({
  groupId: group.id,
  kind: kindOf(group),
  name: group.name,
  ...(group.enabled ? {} : { hidden: true }),
  ...(group.locked ? { locked: true } : {}),
  ...(group.strength !== undefined ? { strength: group.strength } : {}),
});

function describeRow(
  photo: PhotoDocument,
  row: StepRow,
  values: Values,
): JsonObject {
  if (row.kind === 'step') return describeStep(photo, row.step, values);
  const { group, start, end } = row;
  // A layer's own step holds its opacity, blend and mask; its things follow it.
  const own = photo.steps
    .slice(start, end + 1)
    .find((step) => step.groupId === group.id && step.toolId === BOARD_TOOL);
  return {
    ...groupLine(group),
    ...(own && values === 'all'
      ? { settings: describeStep(photo, own, 'all') }
      : {}),
    contains: stepRows(photo, start, end + 1, group.id)
      .filter((inner) => inner.kind !== 'step' || inner.step.id !== own?.id)
      .map((inner) => describeRow(photo, inner, values)),
  };
}

/** The row of a step or group, wherever it sits; null when there is none. */
function findRow(photo: PhotoDocument, id: string): StepRow | null {
  const search = (rows: StepRow[]): StepRow | null => {
    for (const row of rows) {
      if (row.kind === 'step' ? row.step.id === id : row.group.id === id) {
        return row;
      }
      if (row.kind !== 'step') {
        const inner = search(
          stepRows(photo, row.start, row.end + 1, row.group.id),
        );
        if (inner) return inner;
      }
    }
    return null;
  };
  return search(stepRows(photo, 0, photo.steps.length));
}

/**
 * A photo's steps as the Layers window and the Output show them: what
 * changes the canvas first, then the layers from the bottom up, then the
 * export settings. `detail` says how much: a line each, also the values
 * that differ from the defaults, or one step or group in full.
 */
export function describePhoto(
  photo: PhotoView,
  detail: Detail = 'summary',
): JsonObject {
  const { document } = photo;
  const head = { photoId: photo.id, name: photo.name };
  if (typeof detail === 'object') {
    const own = document.steps.find((step) => step.id === detail.id);
    // A layer's own step stands for the layer.
    const id =
      own?.toolId === BOARD_TOOL && own.groupId ? own.groupId : detail.id;
    const row = findRow(document, id);
    if (!row) {
      throw new Error(
        `The photo has no step or group ${detail.id}. get_photo with detail null lists them.`,
      );
    }
    return { ...head, ...describeRow(document, row, 'all') };
  }
  const values = detail === 'layers' ? 'changed' : 'none';
  const spans = zoneSpans(document);
  const zone = (name: 'canvas' | 'export') => {
    const steps = document.steps
      .slice(...spans[name])
      .map((step) => describeStep(document, step, values));
    return steps.length ? { [name]: steps } : {};
  };
  const { selection } = document;
  return {
    ...head,
    width: photo.width,
    height: photo.height,
    ...zone('canvas'),
    layers: stepRows(document, ...spans.layer).map((row) =>
      describeRow(document, row, values),
    ),
    ...zone('export'),
    selected:
      selection.kind === 'step'
        ? { stepId: selection.stepId }
        : selection.kind === 'group'
          ? { groupId: selection.groupId }
          : selection.kind,
    ...(document.area ? { area: describeArea(document.area) } : {}),
    proposed: photo.proposed,
  };
}

/**
 * What an edit changed, a line per step or group: added, edited (with the
 * values that changed), removed and moved. Only what happened is said.
 */
export function describeDiff(
  after: PhotoDocument,
  diff: DocumentDiff,
): JsonObject {
  const added = [
    ...diff.addedGroups.map(groupLine),
    ...diff.added
      .filter((step) => step.toolId !== BOARD_TOOL)
      .map((step) => stepLine(after, step)),
  ];
  const edited = [
    ...diff.editedGroups.map(groupLine),
    ...diff.edited.map((change): JsonObject => {
      const { step } = change;
      const tool = getTool(step.toolId);
      const values = tool ? valuesOf(tool, step) : step.values;
      return {
        ...stepLine(after, step),
        ...(change.fields.length
          ? {
              set: Object.fromEntries(
                change.fields.map((key) => [
                  key,
                  tool
                    ? readable(tool, key, values[key], false)
                    : (values[key] as JsonValue),
                ]),
              ),
            }
          : {}),
        ...(change.overrides.length
          ? {
              props: Object.fromEntries(
                change.overrides.map((path) => [
                  path,
                  (step.overrides?.[path] ?? null) as JsonValue,
                ]),
              ),
            }
          : {}),
        ...(change.regrouped ? { in: step.groupId ?? null } : {}),
      };
    }),
  ];
  const removed = [
    ...diff.removedGroups.map((group) => group.id),
    ...diff.removed
      .filter((step) => step.toolId !== BOARD_TOOL)
      .map((step) => step.id),
  ];
  const moved = diff.moved.map((step) =>
    step.toolId === BOARD_TOOL && step.groupId ? step.groupId : step.id,
  );
  return {
    ...(added.length ? { added } : {}),
    ...(edited.length ? { edited } : {}),
    ...(removed.length ? { removed } : {}),
    ...(moved.length ? { moved: [...new Set(moved)] } : {}),
  };
}

/** The selection as get_photo says it: its shapes in order, soft edge, inversion. */
export function describeArea(area: Area): JsonObject {
  const said = ({ op, shape }: Area['parts'][number]) => {
    const what = shape.kind === 'area' ? 'earlier selection' : shape.kind;
    return op === 'add' ? what : `${op} ${what}`;
  };
  return {
    shapes: area.parts.map(said).join(', '),
    ...(area.feather ? { feather: area.feather } : {}),
    ...(area.invert ? { inverted: true } : {}),
  };
}

/** The other photos a step of this tool starts filled with. */
export const combinesPhotos = (tool: AnyTool) => photoFields(tool).length > 0;

export { stepZone };
