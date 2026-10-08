import {
  type AnyTool,
  type Area,
  COMMON_PIXEL_PROPS,
  defaultValues,
  type FormValues,
  fieldSpec,
  type Knobs,
  MASK_PROPS,
  stableStringify,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Selection, Step, StepGroup } from './document';
import { BOARD_TOOL, boardsFirst, inZoneOrder, outerGroupId } from './read';

/**
 * A change to one photo's document, worked out but not applied. Whoever
 * holds the document (the editor's store) settles it, records it for undo
 * under `label` and recalculates. The same edits serve a person's click and
 * an agent's call.
 */
export type Edit<Result = undefined> = {
  /** What undo calls it: "Add Resize". */
  label: string;
  steps: Step[];
  /** Left out, the groups stay as they are. */
  groups?: Record<string, StepGroup>;
  selection: Selection;
  /** The area selection after it: left out, it stays; null clears it. */
  area?: Area | null;
  /** Edits with the same key close together merge into one undo entry. */
  key?: string;
  /**
   * A value still being dragged or typed: shown on the next frame (as a
   * preview on large photos) and computed in full once it stops.
   */
  live?: boolean;
  /** What the caller wanted to know, e.g. the id of the step added. */
  result: Result;
};

/** Groups that still have steps, and the groups holding them; empty ones go. */
function liveGroups(
  groups: Record<string, StepGroup>,
  steps: Step[],
): Record<string, StepGroup> {
  const used = new Set(steps.map((step) => step.groupId));
  for (const id of [...used]) {
    const parent = id ? groups[id]?.parentId : undefined;
    if (parent) used.add(parent);
  }
  return Object.fromEntries(
    Object.entries(groups).filter(([id]) => used.has(id)),
  );
}

/** A selection of something that is still there; the output otherwise. */
export function validSelection(
  selection: Selection,
  steps: Step[],
  groups: Record<string, StepGroup>,
): Selection {
  if (
    selection.kind === 'step' &&
    !steps.some((step) => step.id === selection.stepId)
  ) {
    return { kind: 'output' };
  }
  if (
    selection.kind === 'group' &&
    !(
      groups[selection.groupId] &&
      steps.some((step) => step.groupId === selection.groupId)
    )
  ) {
    return { kind: 'output' };
  }
  return selection;
}

/**
 * The document an edit leaves, put in order: canvas operations first and
 * export settings last wherever a step was put, each layer's own step first
 * on it, no empty groups, and a selection that still exists.
 */
export function settle(
  photo: PhotoDocument,
  edit: Pick<Edit<unknown>, 'steps' | 'groups' | 'selection' | 'area'>,
): PhotoDocument {
  const next = edit.groups ?? photo.groups;
  const steps = boardsFirst(inZoneOrder(edit.steps), next);
  const groups = liveGroups(next, steps);
  const area = edit.area === undefined ? photo.area : edit.area;
  return {
    steps,
    groups,
    selection: validSelection(edit.selection, steps, groups),
    ...(area ? { area } : {}),
  };
}

/**
 * Several edits one after another as one: each made on the document the
 * last one left, the whole one undo, with the last selection. Edits with
 * nothing to do are skipped; null when none had anything.
 */
export function chained(
  photo: PhotoDocument,
  makers: ((now: PhotoDocument) => Edit<unknown> | null)[],
): Edit | null {
  let now = photo;
  const labels: string[] = [];
  for (const make of makers) {
    const made = make(now);
    if (!made) continue;
    now = settle(now, made);
    labels.push(made.label);
  }
  if (!labels.length) return null;
  return {
    label: labels.join(', '),
    steps: now.steps,
    groups: now.groups,
    selection: now.selection,
    ...(now.area !== photo.area ? { area: now.area ?? null } : {}),
    result: undefined,
  };
}

/** Whether two documents have the same area selection. */
export const sameArea = (
  a: Pick<PhotoDocument, 'area'>,
  b: Pick<PhotoDocument, 'area'>,
) => stableStringify(a.area ?? null) === stableStringify(b.area ?? null);

/** Whether two documents have the same steps and groups (the selection aside). */
export const sameSteps = (
  a: Pick<PhotoDocument, 'steps' | 'groups'>,
  b: Pick<PhotoDocument, 'steps' | 'groups'>,
) =>
  stableStringify(a.steps) === stableStringify(b.steps) &&
  stableStringify(a.groups) === stableStringify(b.groups);

/**
 * Moves an insert position out of the middle of a group, to the group's end
 * when moving down or its start when moving up, so groups stay together.
 */
export function landing(
  steps: Step[],
  at: number,
  down: boolean,
  groups: Record<string, StepGroup> = {},
): number {
  // A layer inside a recipe counts as the recipe: never split it either.
  const outer = (step: Step | undefined) => outerGroupId(groups, step);
  const groupId = outer(steps[at - 1]);
  if (!groupId || outer(steps[at]) !== groupId) return at;
  let edge = at;
  if (down) while (outer(steps[edge]) === groupId) edge++;
  else while (outer(steps[edge - 1]) === groupId) edge--;
  return edge;
}

/** Keys of how a pixel layer mixes with what is under it: opacity, blend and mask. */
const MIX_KEYS = [
  ...Object.keys(COMMON_PIXEL_PROPS),
  ...Object.keys(MASK_PROPS),
];

/**
 * How a layer mixes with what is under it (opacity, blend, mask), from its
 * props or a manual layer's values: what the layer it becomes keeps (a
 * shape turned into a path, text into shapes, a layer into pixels).
 */
export function mixValues(values: Record<string, unknown>): FormValues {
  return Object.fromEntries(
    MIX_KEYS.filter((key) => key in values).map((key) => [
      key,
      structuredClone(values[key]),
    ]),
  );
}

/**
 * A new step in `step`'s place, as another tool with `values`: on the
 * same layer, shown and locked as it was. Its pins and overrides were the
 * old tool's, and go.
 */
export function replaceStep(
  step: Step,
  toolId: string,
  values: FormValues,
): Step {
  const { knobs: _pins, overrides: _overrides, ...kept } = step;
  return { ...kept, id: crypto.randomUUID(), toolId, values };
}

/**
 * The steps but `ids`, and a layer's own step when they leave nothing else
 * on it: a layer (board) emptied by an edit goes with what was on it.
 */
export function withoutSteps(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  ids: Iterable<string>,
): Step[] {
  const gone = new Set(ids);
  const kept = photo.steps.filter((step) => !gone.has(step.id));
  const holding = new Set(
    kept.flatMap((step) =>
      step.toolId !== BOARD_TOOL && step.groupId ? [step.groupId] : [],
    ),
  );
  // Only layers something left: a layer empty before stays as it was.
  const emptied = new Set(
    photo.steps.flatMap((step) =>
      gone.has(step.id) &&
      step.groupId &&
      photo.groups[step.groupId]?.board &&
      !holding.has(step.groupId)
        ? [step.groupId]
        : [],
    ),
  );
  return kept.filter(
    (step) => !(step.toolId === BOARD_TOOL && emptied.has(step.groupId ?? '')),
  );
}

export const toolName = (toolId: string) => getTool(toolId)?.name ?? 'step';

/** Keys of a tool's fields that pick other photos, e.g. a collage's photos. */
export const photoFields = (tool: AnyTool) =>
  Object.keys(tool.fields).filter(
    (key) => fieldSpec(tool, key).type === 'photos',
  );

/** A new step's form, with empty photo pickers filled from `candidates` in order. */
function initialValues(
  tool: AnyTool,
  values: FormValues | undefined,
  candidates: string[],
): FormValues {
  const form = { ...defaultValues(tool), ...values };
  for (const key of photoFields(tool)) {
    const spec = fieldSpec(tool, key);
    const current = form[key];
    if (spec.type === 'photos' && Array.isArray(current) && !current.length) {
      form[key] = candidates.slice(0, spec.max);
    }
  }
  return form;
}

/**
 * A tool's step, then a step for each of its companions (layers it adds as
 * steps of their own, e.g. a date stamp), ready to add. The first is the
 * tool's. `others` are the other open photos, for tools that combine photos.
 */
export function toolSteps(
  tool: AnyTool,
  values: FormValues | undefined,
  knobs: Knobs | undefined,
  others: string[],
  groupId?: string,
): Step[] {
  const make = (
    of: AnyTool,
    given: FormValues | undefined,
    pins: Knobs | undefined,
  ): Step => ({
    id: crypto.randomUUID(),
    toolId: of.id,
    values: initialValues(of, given, others),
    enabled: true,
    ...(groupId ? { groupId } : {}),
    ...(pins ? { knobs: structuredClone(pins) } : {}),
  });
  const companions = (tool.companions?.() ?? []).flatMap((companion) => {
    const of = getTool(companion.toolId);
    return of ? [make(of, companion.values, companion.knobs)] : [];
  });
  return [make(tool, values, knobs), ...companions];
}
