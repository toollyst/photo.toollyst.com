import {
  type AnyTool,
  type Area,
  COMMON_PIXEL_PROPS,
  defaultValues,
  type FormValues,
  fieldSpec,
  MASK_PROPS,
  stableStringify,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type {
  DocumentLayout,
  DocumentLibrary,
  PhotoDocument,
  SavedChannel,
  Selection,
  Step,
  StepGroup,
} from './document';
import {
  BOARD_TOOL,
  boardsFirst,
  boardsTogether,
  cleanParents,
  groupChain,
  inGroup,
  inZoneOrder,
  rowKey,
  zoneSpans,
} from './read';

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
  /** The saved selections after it: left out, they stay. */
  channels?: SavedChannel[];
  /** The swatches and named styles after it: left out, they stay. */
  library?: DocumentLibrary;
  /** The guides, grid, units and resolution after it: left out, they stay. */
  layout?: DocumentLayout;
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

/**
 * Groups that still have steps, on them or on a layer inside them; empty
 * ones go.
 */
function liveGroups(
  groups: Record<string, StepGroup>,
  steps: Step[],
): Record<string, StepGroup> {
  const used = new Set(
    steps.flatMap((step) => groupChain(groups, step.groupId)),
  );
  const live = Object.fromEntries(
    Object.entries(groups).filter(([id]) => used.has(id)),
  );
  return cleanParents(live);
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
      steps.some((step) => inGroup({ groups }, step, selection.groupId))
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
  edit: Pick<
    Edit<unknown>,
    | 'steps'
    | 'groups'
    | 'selection'
    | 'area'
    | 'channels'
    | 'library'
    | 'layout'
  >,
): PhotoDocument {
  const next = cleanParents(edit.groups ?? photo.groups);
  const steps = boardsFirst(together(inZoneOrder(edit.steps), next), next);
  const groups = liveGroups(next, steps);
  const area = edit.area === undefined ? photo.area : edit.area;
  const channels = edit.channels ?? photo.channels;
  const library = edit.library ?? photo.library;
  const layout = edit.layout ?? photo.layout;
  return {
    steps,
    groups,
    selection: validSelection(edit.selection, steps, groups),
    ...(area ? { area } : {}),
    ...(channels?.length ? { channels } : {}),
    ...(library && !isEmptyLibrary(library) ? { library } : {}),
    ...(layout && Object.keys(layout).length ? { layout } : {}),
  };
}

/** Each layer's steps together, in the zone of layers (`boardsTogether`). */
function together(steps: Step[], groups: Record<string, StepGroup>): Step[] {
  const [start, end] = zoneSpans({ steps }).layer;
  return [
    ...steps.slice(0, start),
    ...boardsTogether(steps.slice(start, end), groups),
    ...steps.slice(end),
  ];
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
    ...(now.channels !== photo.channels
      ? { channels: now.channels ?? [] }
      : {}),
    ...(now.library !== photo.library ? { library: now.library ?? {} } : {}),
    ...(now.layout !== photo.layout ? { layout: now.layout ?? {} } : {}),
    result: undefined,
  };
}

/** Whether two documents have the same saved selections. */
export const sameChannels = (
  a: Pick<PhotoDocument, 'channels'>,
  b: Pick<PhotoDocument, 'channels'>,
) => stableStringify(a.channels ?? []) === stableStringify(b.channels ?? []);

/** Whether a library keeps nothing. */
export const isEmptyLibrary = (library: DocumentLibrary) =>
  !library.swatches?.length &&
  !library.characterStyles?.length &&
  !library.paragraphStyles?.length;

/** Whether two documents have the same swatches and named styles. */
export const sameLibrary = (
  a: Pick<PhotoDocument, 'library'>,
  b: Pick<PhotoDocument, 'library'>,
) => stableStringify(a.library ?? {}) === stableStringify(b.library ?? {});

/** Whether two documents have the same guides, grid, units and resolution. */
export const sameLayout = (
  a: Pick<PhotoDocument, 'layout'>,
  b: Pick<PhotoDocument, 'layout'>,
) => stableStringify(a.layout ?? {}) === stableStringify(b.layout ?? {});

/**
 * Whether two documents keep the same beside their layers: saved
 * selections, swatches and styles, guides and the rest of the layout.
 */
export const sameKept = (
  a: Pick<PhotoDocument, 'channels' | 'library' | 'layout'>,
  b: Pick<PhotoDocument, 'channels' | 'library' | 'layout'>,
) => sameChannels(a, b) && sameLibrary(a, b) && sameLayout(a, b);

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
 * `level` is the layer the position is in (none: the stack): it lands
 * between the things on that layer, out of any layer inside it.
 */
export function landing(
  photo: Pick<PhotoDocument, 'groups'>,
  steps: Step[],
  at: number,
  down: boolean,
  level?: string,
): number {
  const keyOf = (step: Step | undefined) =>
    step ? rowKey(photo, step, level) : undefined;
  const groupId = keyOf(steps[at - 1]);
  if (!groupId || keyOf(steps[at]) !== groupId) return at;
  let edge = at;
  if (down) while (keyOf(steps[edge]) === groupId) edge++;
  else while (keyOf(steps[edge - 1]) === groupId) edge--;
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
 * A new step in `step`'s place, as another layer with `values`: on the
 * same layer, shown and locked as it was. Its overrides were the old
 * layer's, and go.
 */
export function replaceStep(
  step: Step,
  toolId: string,
  values: FormValues,
): Step {
  const { overrides: _overrides, ...kept } = step;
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
  // A layer holds what is on it and what is on the layers inside it.
  const holding = new Set(
    kept.flatMap((step) =>
      step.toolId !== BOARD_TOOL ? groupChain(photo.groups, step.groupId) : [],
    ),
  );
  // Only layers something left: a layer empty before stays as it was. A
  // layer that held only an emptied layer goes with it.
  const emptied = new Set(
    photo.steps.flatMap((step) =>
      gone.has(step.id)
        ? groupChain(photo.groups, step.groupId).filter(
            (id) => photo.groups[id]?.board && !holding.has(id),
          )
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
 * A new step of a layer, ready to add. `others` are the other open photos,
 * for layers that combine photos (a collage, a PDF).
 */
export function toolStep(
  tool: AnyTool,
  values: FormValues | undefined,
  others: string[],
  groupId?: string,
): Step {
  return {
    id: crypto.randomUUID(),
    toolId: tool.id,
    values: initialValues(tool, values, others),
    enabled: true,
    ...(groupId ? { groupId } : {}),
  };
}
