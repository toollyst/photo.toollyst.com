import type { JsonObject, JsonValue } from '@photo/director-mcp';
import {
  artboardsOf,
  BOARD_TOOL,
  canvasSize,
  type DocumentDiff,
  edgeNow,
  isGrayedOut,
  isStepLocked,
  isStepOn,
  type PhotoDocument,
  type Step,
  type StepGroup,
  type StepRow,
  stepRows,
  zoneSpans,
} from '@photo/doc';
import {
  type AnyTool,
  type Area,
  type AreaShape,
  type Artboard,
  defaultValues,
  EDGE_VALUES,
  fieldSpec,
  plainText,
  type Size,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { toolFields } from '../schema';
import type { PhotoView } from './deps';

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
  // A lens's profile is its numbers: the lens says what it is.
  if (type === 'lens') {
    return (value as { name?: string } | null)?.name ?? null;
  }
  // A face's points are the model's, not for reading.
  if (type === 'landmarks') {
    return Array.isArray(value) && value.length ? 'found' : 'none';
  }
  return value as JsonValue;
}

/**
 * The values of a step an agent can read and set, by field: all of them, or
 * only those that differ from the layer's defaults. All leaves out a field
 * the form hides at its default (a clip's source while there is no clip).
 */
function settableValues(tool: AnyTool, step: Step, all: boolean): JsonObject {
  const values = valuesOf(tool, step);
  const defaults = defaultValues(tool);
  // Read, not set: the lens a profile is of (copy_to_all_photos's lens_profile puts it on).
  const lens = Object.keys(tool.fields).filter(
    (key) => fieldSpec(tool, key).type === 'lens' && values[key],
  );
  return Object.fromEntries(
    [...lens, ...Object.keys(toolFields(tool))].flatMap((key) => {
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

/** A step in one line: its id, element and summary; hidden or locked only when so. */
function stepLine(photo: PhotoDocument, step: Step): JsonObject {
  const tool = getTool(step.toolId);
  return {
    stepId: step.id,
    toolId: step.toolId,
    ...(tool
      ? { summary: tool.summarize(valuesOf(tool, step), plainText) }
      : { note: 'This element is not available.' }),
    ...(isStepOn(photo, step) ? {} : { hidden: true }),
    ...(step.enabled && isGrayedOut(photo, step) ? { note: GRAYED } : {}),
    ...(isStepLocked(photo, step) ? { locked: true } : {}),
  };
}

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
const groupLine = (group: StepGroup): JsonObject => ({
  groupId: group.id,
  kind: group.adjusts ? 'layer of adjustments' : 'layer',
  name: group.name,
  ...(group.enabled ? {} : { hidden: true }),
  ...(group.locked ? { locked: true } : {}),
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
  // Its own values: all of them in full, else those it changed, beside its line.
  const set =
    own && values === 'changed'
      ? describeStep(photo, own, values).values
      : null;
  return {
    ...groupLine(group),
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
  const failed = document.steps.flatMap((step) => {
    const error = errors?.[step.id];
    return error ? [{ stepId: step.id, error }] : [];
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
    ...groupLine(group),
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

/** What a shape found in the picture was found by, as a person may have changed it since. */
function foundBy(shape: AreaShape): string {
  const at = ({ x, y }: { x: number; y: number }) =>
    ` at ${Math.round(x * 1000) / 1000}, ${Math.round(y * 1000) / 1000}`;
  switch (shape.kind) {
    case 'object':
      return shape.at ? ` (${shape.take ?? 'part'})${at(shape.at)}` : '';
    case 'people': {
      const parts = shape.parts.includes('person')
        ? ''
        : shape.parts.join(', ');
      if (shape.person === null) return parts && ` (${parts})`;
      return ` (person ${shape.person + 1}${parts && `: ${parts}`})`;
    }
    case 'color':
      return `${shape.color ? ` ${shape.color}` : ''}${at(shape)} (tolerance ${shape.tolerance}${shape.contiguous ? '' : ', everywhere'})`;
    case 'depth':
      return ` ${shape.near}–${shape.far} (fade ${shape.feather})`;
    case 'range':
      return shape.select === 'sampled'
        ? ''
        : ` ${shape.select}${shape.select === 'luminance' ? ` ${shape.low}–${shape.high}` : ''}`;
    default:
      return '';
  }
}

/** To where a number is told apart: a share of a side to a hundredth of a pixel. */
const told = (value: number) => Math.round(value * 1e4) / 1e4;

/** What its edge is given, as selection's refine takes it: only what is anything. */
function edgeSaid(area: Area): JsonObject {
  const { strokes, feather: _, ...values } = edgeNow(area);
  const given = Object.entries(values).filter(([, value]) => value);
  return given.length || strokes.length
    ? {
        refined: {
          ...Object.fromEntries(
            given.map(([key, value]) => [key, told(value)]),
          ),
          ...(strokes.length
            ? {
                strokes: strokes.map(({ brush }) => brush).join(', '),
              }
            : {}),
        },
      }
    : {};
}

/** The selection as get_photo says it: its shapes in order, changes, soft edge, inversion. */
export function describeArea(area: Area): JsonObject {
  const said = ({ op, shape }: Area['parts'][number]) => {
    const what =
      shape.kind === 'area'
        ? 'earlier selection'
        : shape.kind === 'moved'
          ? 'transformed selection'
          : 'antialias' in shape
            ? `${shape.kind} (no antialias)`
            : shape.kind + foundBy(shape);
    return op === 'add' ? what : `${op} ${what}`;
  };
  // Its softness alone is said by itself.
  const changed = (area.modify ?? []).filter(
    (change) =>
      change.kind !== 'edge' ||
      change.strokes ||
      EDGE_VALUES.some((key) => change[key]),
  );
  return {
    shapes: area.parts.map(said).join(', '),
    ...(changed.length
      ? {
          changed: changed
            .map(({ kind }) => (kind === 'edge' ? 'refine' : kind))
            .join(', '),
        }
      : {}),
    ...edgeSaid(area),
    ...(area.feather ? { feather: area.feather } : {}),
    ...(area.invert ? { inverted: true } : {}),
  };
}
