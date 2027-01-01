import type { JsonObject, JsonValue } from '@photo/director-mcp';
import {
  artboardsOf,
  BOARD_TOOL,
  canvasSize,
  copiesElsewhere,
  type DocumentDiff,
  HOLDS,
  type Hold,
  isGrayedOut,
  isHeld,
  isStepLocked,
  isStepOn,
  type PhotoDocument,
  type Step,
  type StepGroup,
  type StepRow,
  stepRows,
  tiedWith,
  zoneSpans,
} from '@photo/doc';
import {
  type AnyTool,
  type Artboard,
  fieldSpec,
  normalizeLaid,
  plainText,
  type Size,
  startValues,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { toolFields } from '../schema';
import { describeArea } from './area-said';
import type { PhotoView } from './deps';
import { maskSaid } from './mask-said';

/** How much of a photo get_photo gives. */
export type Detail =
  /** One line per layer: ids, elements, summaries. */
  | 'summary'
  /** Also each step's values that differ from its layer's defaults. */
  | 'layers'
  /** One step or group, with every value. */
  | { id: string };

type Values = 'none' | 'changed' | 'all';

const round = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Pages as an agent reads them: each one's name and rect in pixels, and
 * its `box` in 0–1 of the canvas, as layers' boxes are given.
 */
export function artboardLines(
  boards: readonly Artboard[],
  canvas: Size,
): JsonObject[] {
  return boards.map(({ name, x, y, width, height }) => ({
    name,
    x,
    y,
    width,
    height,
    box: [
      round(x / canvas.width),
      round(y / canvas.height),
      round(width / canvas.width),
      round(height / canvas.height),
    ],
  }));
}

/** A photo's pages and its canvas, as the tools say them. */
export function pagesOf(document: PhotoDocument, frame: Size): JsonObject {
  const canvas = canvasSize(document, frame);
  return {
    canvas: { width: canvas.width, height: canvas.height },
    artboards: artboardLines(artboardsOf(document)?.boards ?? [], canvas),
  };
}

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
  // What a stroke was kept inside of is shapes for the canvas, not for reading.
  if (type === 'strokes' && Array.isArray(value)) {
    return (value as { within?: unknown }[]).map(({ within, ...stroke }) =>
      within ? { ...stroke, within: 'a selection' } : stroke,
    ) as JsonValue;
  }
  // A lens's profile is its numbers: the lens says what it is.
  if (type === 'lens') {
    const lens = value as { name?: string; off?: boolean } | null;
    return lens?.name ? `${lens.name}${lens.off ? ' (off)' : ''}` : null;
  }
  // So are white paper's: the photo it was measured on says it.
  if (type === 'flat') return (value as { name?: string } | null)?.name ?? null;
  // A face's points are the model's, not for reading.
  if (type === 'landmarks') {
    return Array.isArray(value) && value.length ? 'found' : 'none';
  }
  return value as JsonValue;
}

/** Whether a value is a mask's parts as they are kept: the step's `mask` line says them, and only `all` of its values has them so. */
const isMaskKept = (tool: AnyTool, key: string) =>
  fieldSpec(tool, key).type === 'area';

/**
 * The values of a step an agent can read and set, by field: all of them, or
 * only those that differ from the layer's defaults. All leaves out a field
 * the form hides at its default (a clip's source while there is no clip).
 */
function settableValues(tool: AnyTool, step: Step, all: boolean): JsonObject {
  const values = valuesOf(tool, step);
  const defaults = startValues(tool, step.values);
  // Read, not set: the lens a profile is of (copy_to_all_photos's lens_profile puts it on).
  const lens = Object.keys(tool.fields).filter(
    (key) =>
      ['lens', 'flat'].includes(fieldSpec(tool, key).type) && values[key],
  );
  return Object.fromEntries(
    [...lens, ...Object.keys(toolFields(tool))].flatMap((key) => {
      if (!all && isMaskKept(tool, key)) return [];
      const changed =
        JSON.stringify(values[key]) !== JSON.stringify(defaults[key]);
      const shown = fieldSpec(tool, key).visible?.(values) ?? true;
      return changed || (all && shown)
        ? [[key, readable(tool, key, values[key], all)]]
        : [];
    }),
  );
}

/** Why a step that isn't hidden isn't drawn either. */
const GRAYED =
  'Not drawn: the photo is in black and white (its own layer:black-white, under this). Hide that for color, or tint the gray with layer:color-grading.';

/** The other photo its strokes copy from, as `retouch` is told it; nothing when that is this one. */
function fromLine(tool: AnyTool, step: Step): JsonObject {
  if (!('photos' in tool.fields && fieldSpec(tool, 'photos').told)) return {};
  const values = valuesOf(tool, step);
  return copiesElsewhere(values)
    ? { fromPhoto: (values.photos as string[])[0] }
    : {};
}

/** The parts of it that are locked, by itself or a layer it is in, and what it is linked to; nothing in most. */
const stateLine = (
  photo: PhotoDocument,
  id: string,
  holds: readonly Hold[] = [],
): JsonObject => {
  const linked = tiedWith(photo, [id]);
  return {
    ...(holds.length ? { lockedParts: [...holds] } : {}),
    ...(linked.length ? { linkedWith: linked } : {}),
  };
};

/** A step in one line: its id, element and summary; hidden or locked only when so. */
function stepLine(photo: PhotoDocument, step: Step): JsonObject {
  const tool = getTool(step.toolId);
  return {
    stepId: step.id,
    toolId: step.toolId,
    ...(step.name ? { name: step.name } : {}),
    ...(step.mark ? { mark: step.mark } : {}),
    ...(tool
      ? {
          summary: tool.summarize(valuesOf(tool, step), plainText),
          ...fromLine(tool, step),
        }
      : { note: 'This element is not available.' }),
    ...(isStepOn(photo, step) ? {} : { hidden: true }),
    ...(step.enabled && isGrayedOut(photo, step) ? { note: GRAYED } : {}),
    ...(step.overprint ? { overprint: true } : {}),
    ...(isStepLocked(photo, step) ? { locked: true } : {}),
    ...(isStepLocked(photo, step)
      ? {}
      : stateLine(
          photo,
          step.id,
          HOLDS.filter((hold) => isHeld(photo, step, hold)),
        )),
    ...maskLine(photo, step),
  };
}

/** Its mask, by its parts; nothing for one without. */
const maskLine = (photo: PhotoDocument, step: Step): JsonObject => {
  const mask = maskSaid(photo, step.id);
  return mask ? { mask } : {};
};

/**
 * One step, as an agent reads it: its line, and its values (those that
 * differ from the defaults, or all of them).
 */
function describeStep(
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

/** A group in one line: id, kind, name; hidden and locked only when so. */
const groupLine = (photo: PhotoDocument, group: StepGroup): JsonObject => ({
  groupId: group.id,
  kind: group.adjusts ? 'layer of adjustments' : 'layer',
  name: group.name,
  ...(group.enabled ? {} : { hidden: true }),
  ...(group.locked ? { locked: true } : {}),
  ...stateLine(photo, group.id, group.holds),
  ...(group.mark ? { mark: group.mark } : {}),
});

/** Where a mockup's art lies: its face, and its place on that, as `reshape`'s mockup takes them. */
function laidLine(own: Step): JsonObject {
  const laid = normalizeLaid(own.values.laid);
  if (!laid) return {};
  const { face, u, v, size, turn } = laid;
  const short = (n: number) => Math.round(n * 1e4) / 1e4;
  return {
    laid: {
      face: face.map(short),
      u: short(u),
      v: short(v),
      size: short(size),
      turn: short(turn),
    },
  };
}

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
  // Its own values: all of them in full, else those it changed, beside its line.
  const set =
    own && values === 'changed'
      ? describeStep(photo, own, values).values
      : null;
  return {
    ...groupLine(photo, group),
    ...(own ? maskLine(photo, own) : {}),
    ...(own && values !== 'none' ? laidLine(own) : {}),
    ...(own && values === 'all'
      ? { settings: describeStep(photo, own, 'all') }
      : {}),
    ...(set ? { values: set } : {}),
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
 * A photo's steps as the layer stack and Export show them: what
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
  const boards = artboardsOf(document)?.boards;
  return {
    ...head,
    width: photo.width,
    height: photo.height,
    ...(photo.openedSmaller ? { openedSmaller: photo.openedSmaller } : {}),
    ...zone('canvas'),
    layers: stepRows(document, ...spans.layer).map((row) =>
      describeRow(document, row, values),
    ),
    ...zone('export'),
    ...(boards
      ? {
          artboards: artboardLines(boards, canvasSize(document, photo.frame)),
        }
      : {}),
    selected:
      selection.kind === 'step'
        ? { stepId: selection.stepId }
        : selection.kind === 'group'
          ? { groupId: selection.groupId }
          : selection.kind,
    ...(document.area ? { area: describeArea(document.area) } : {}),
    ...(document.channels?.length
      ? {
          channels: document.channels.map(({ id, name }) => ({ id, name })),
        }
      : {}),
    // Its settings are plain JSON, as kept; a brush's sampled tip by its size.
    ...(document.library
      ? {
          library: {
            ...document.library,
            ...(document.library.brushes
              ? {
                  brushes: document.library.brushes.map((brush) => ({
                    ...brush,
                    style: {
                      ...brush.style,
                      ...(brush.style.tip
                        ? { tip: brush.style.tip.split(':')[0] }
                        : {}),
                      ...(brush.style.dualTip
                        ? { dualTip: brush.style.dualTip.split(':')[0] }
                        : {}),
                    },
                  })),
                }
              : {}),
          } as unknown as JsonObject,
        }
      : {}),
    ...(document.layout ? { layout: document.layout } : {}),
    ...(document.comps?.length
      ? {
          comps: document.comps.map(({ id, name, comment, uses }) => ({
            id,
            name,
            ...(comment ? { comment } : {}),
            uses,
          })),
        }
      : {}),
    ...variablesOf(document),
    ...problemsOf(document, photo.errors),
    ...(photo.uncalculated ? { uncalculated: photo.uncalculated } : {}),
    proposed: photo.proposed,
  };
}

/** The data sets shown at most, each with its values by variable name. */
const SHOWN_SETS = 20;

/** Variables (by name, kind and layer) and data sets, when there are. */
function variablesOf(document: PhotoDocument): JsonObject {
  const list = document.variables?.list ?? [];
  if (!list.length) return {};
  const sets = document.variables?.sets ?? [];
  const names = new Map(list.map((each) => [each.id, each.name]));
  return {
    variables: list.map(({ id, name, kind, layer }) => ({
      id,
      name,
      kind,
      layer,
    })),
    ...(sets.length
      ? {
          dataSets: sets.slice(0, SHOWN_SETS).map(({ id, name, values }) => ({
            id,
            name,
            values: Object.fromEntries(
              Object.entries(values).map(([key, value]) => [
                names.get(key) ?? key,
                value,
              ]),
            ),
          })),
          ...(sets.length > SHOWN_SETS
            ? { moreDataSets: sets.length - SHOWN_SETS }
            : {}),
        }
      : {}),
  };
}

/** The steps that could not be drawn, and why; nothing when every one draws. */
function problemsOf(
  document: PhotoDocument,
  errors: Record<string, string> | undefined,
): JsonObject {
  const failed = document.steps.flatMap((step): JsonObject[] => {
    const error = errors?.[step.id];
    if (!error) return [];
    // A layer's own step has no line of its own: it is that layer.
    return [
      step.toolId === BOARD_TOOL && step.groupId
        ? { layerId: step.groupId, error }
        : { stepId: step.id, error },
    ];
  });
  return failed.length ? { failed } : {};
}

/**
 * What an edit changed, a line per step or group: added, edited (with the
 * values that changed), removed and moved. Only what happened is said.
 */
export function describeDiff(
  after: PhotoDocument,
  diff: DocumentDiff,
): JsonObject {
  /** A layer that is in a layer says which. */
  const changedGroup = (group: StepGroup): JsonObject => ({
    ...groupLine(after, group),
    ...(group.parent ? { in: group.parent } : {}),
  });
  const added = [
    ...diff.addedGroups.map(changedGroup),
    ...diff.added
      .filter((step) => step.toolId !== BOARD_TOOL)
      .map((step) => stepLine(after, step)),
  ];
  const edited = [
    ...diff.editedGroups.map(changedGroup),
    ...diff.edited.map((change): JsonObject => {
      const { step } = change;
      const tool = getTool(step.toolId);
      const values = tool ? valuesOf(tool, step) : step.values;
      const fields = change.fields.filter(
        (key) => !(tool?.fields[key] && isMaskKept(tool, key)),
      );
      return {
        ...stepLine(after, step),
        ...(fields.length
          ? {
              set: Object.fromEntries(
                fields.map((key) => [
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
        ...(change.said
          ? { name: step.name ?? null, mark: step.mark ?? null }
          : {}),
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
