import {
  type AnyTool,
  type Area,
  COMMON_PIXEL_PROPS,
  type FormValues,
  fieldSpec,
  MASK_PROPS,
  sameData,
  stableStringify,
  startValues,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { drawnOf, type KeptPicture } from './area/area-kept';
import type {
  DocumentLayout,
  DocumentLibrary,
  DocumentVariables,
  LayerComp,
  PhotoDocument,
  SavedChannel,
  Selection,
  Step,
  StepGroup,
} from './document';
import { handIndex } from './document-index';
import type { Again } from './history/again';
import { withCopies } from './layers/copies';
import { withGlobalLight } from './layers/global-light';
import { withGrownEffects } from './layers/layer-effects';
import { withLiveBlends } from './layers/live-blend';
import { withinLocks } from './layers/locks';
import { noiseFirst } from './photo/noise-first';
import { photoSided } from './photo/photo-side';
import {
  BOARD_TOOL,
  boardsFirst,
  boardsTogether,
  cleanParents,
  groupChain,
  inGroup,
  inPhotoOrder,
  rowKey,
  zoneSpans,
} from './read';
import { withObjectsOnPath } from './vector/objects-on-path';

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
  /** What the selections come to that is known after it: left out, what was known. Of any but those it leaves, it goes. */
  drawn?: KeptPicture[];
  /** The swatches and named styles after it: left out, they stay. */
  library?: DocumentLibrary;
  /** The guides, grid, units and resolution after it: left out, they stay. */
  layout?: DocumentLayout;
  /** The layer comps after it: left out, they stay. */
  comps?: LayerComp[];
  /** The variables and data sets after it: left out, they stay. */
  variables?: DocumentVariables;
  /** Edits with the same key close together merge into one undo entry. */
  key?: string;
  /**
   * With `key`: merges into the last undo entry of that key however long
   * ago it was made (a script's edits, one undo per part of a run). Any
   * other entry in between still keeps them apart.
   */
  mergeAnyTime?: true;
  /**
   * A value still being dragged or typed: shown on the next frame (as a
   * preview on large photos) and computed in full once it stops.
   */
  live?: boolean;
  /** What it asked of the photo to know this: an action asks the next photo the same. */
  again?: Again;
  /**
   * Files its steps name that it made itself (a color table worked out
   * from a filter), by asset id: whoever holds the document keeps them
   * before it applies the edit.
   */
  assets?: Record<string, Blob>;
  /** What the caller wanted to know, e.g. the id of the step added. */
  result: Result;
  /**
   * Its layers already sit on the crops it leaves (a draft built edit by
   * edit): `settleOn` leaves them as they are, and `settle` its canvas
   * steps in their order.
   */
  placed?: true;
  /**
   * Its canvas steps are in the order it means them in (a crop of a photo
   * as it was framed): `settle` doesn't put them in the photo's own.
   */
  ordered?: true;
  /**
   * It reaches what is locked (`locks.ts`): what is on a page goes with it,
   * what follows a global color with that; and a draft whose own edits were
   * held already.
   */
  overLocks?: true;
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

/** The layers `settle` left in order, and the groups they are in. */
const inOrder = new WeakMap<Step[], Record<string, StepGroup>>();

/**
 * Whether an edit only changes values: the same steps of the same groups,
 * as they were left in order. Asked at every move of a drag, which would
 * otherwise sort thousands of layers that stay where they are.
 */
const keepsOrder = (
  { steps, groups }: PhotoDocument,
  edit: Pick<Edit<unknown>, 'steps' | 'groups'>,
): boolean =>
  inOrder.get(steps) === groups &&
  (!edit.groups || edit.groups === groups) &&
  edit.steps.length === steps.length &&
  edit.steps.every((step, i) => {
    const was = steps[i];
    return (
      step === was ||
      (step.id === was.id &&
        step.toolId === was.toolId &&
        step.groupId === was.groupId &&
        step.photoSide === was.photoSide &&
        // One given a mask is a layer from then on.
        photoSided(step) === step)
    );
  });

/**
 * The document an edit leaves, put in order: canvas operations first and
 * export settings last wherever a step was put, those of the photo itself
 * that came in where they go among them (`photo-side.ts`, and its noise
 * reduction from before under them: `noise-first.ts`), each layer's own
 * step first on it, no empty groups, and a selection that still exists.
 * One already `placed`, or `ordered`, has them in the order it gives. What
 * is locked stays as it was (`locks.ts`).
 */
export function settle(
  photo: PhotoDocument,
  given: Pick<
    Edit<unknown>,
    | 'steps'
    | 'groups'
    | 'selection'
    | 'area'
    | 'placed'
    | 'ordered'
    | 'overLocks'
    | KeptKey
  >,
): PhotoDocument {
  // What is locked stays as it was, whatever makes the edit.
  const held = withinLocks(photo, given);
  const edit = held.kept
    ? { ...given, steps: held.steps, groups: held.groups }
    : given;
  const same = keepsOrder(photo, edit);
  const { steps, groups } = same
    ? { steps: edit.steps, groups: photo.groups }
    : ordered(photo, edit);
  const area = edit.area === undefined ? photo.area : edit.area;
  const now = withLiveBlends(
    photo,
    withGlobalLight(photo, {
      steps,
      groups,
      selection: validSelection(edit.selection, steps, groups),
      ...(area ? { area } : {}),
      ...withPictures(
        area ?? undefined,
        keptOf(
          Object.fromEntries(KEPT.map((key) => [key, edit[key] ?? photo[key]])),
        ),
      ),
    }),
  );
  const settled = withObjectsOnPath(
    photo,
    withCopies(photo, withGrownEffects(photo, now)),
  );
  // What the rest of settling did may have changed more than values.
  if (same && keepsOrder(photo, settled)) {
    handIndex(photo.steps, settled.steps);
  }
  inOrder.set(settled.steps, settled.groups);
  return settled;
}

/** An edit's steps in their order, and the groups that have some. */
function ordered(
  photo: PhotoDocument,
  edit: Pick<Edit<unknown>, 'steps' | 'groups' | 'placed' | 'ordered'>,
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const next = cleanParents(edit.groups ?? photo.groups);
  const sided = edit.steps.map(photoSided);
  const inOwn = inPhotoOrder(
    edit.placed ? sided : noiseFirst(photo, { steps: sided, groups: next }),
    edit.placed || edit.ordered ? edit.steps : photo.steps,
  );
  const steps = boardsFirst(together(inOwn, next), next);
  return { steps, groups: liveGroups(next, steps) };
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
  let over = false;
  for (const make of makers) {
    const made = make(now);
    if (!made) continue;
    over ||= !!made.overLocks;
    now = settle(now, made);
    labels.push(made.label);
  }
  if (!labels.length) return null;
  return {
    label: labels.join(', '),
    ...(over ? { overLocks: true } : {}),
    steps: now.steps,
    groups: now.groups,
    selection: now.selection,
    ...(now.area !== photo.area ? { area: now.area ?? null } : {}),
    ...Object.fromEntries(
      Object.entries(allKept(now)).filter(
        ([key]) => now[key as KeptKey] !== photo[key as KeptKey],
      ),
    ),
    result: undefined,
  };
}

/**
 * What a document keeps beside its layers (saved selections, swatches and
 * styles, guides and the layout, layer comps, variables and data sets):
 * never drawn, kept with
 * undo, proposals and files. A new kind is a name here, its field on
 * `PhotoDocument` and `Edit`, and its reading in `readDocument`.
 */
export const KEPT = [
  'channels',
  'drawn',
  'library',
  'layout',
  'comps',
  'variables',
] as const;
export type KeptKey = (typeof KEPT)[number];
export type Kept = Pick<PhotoDocument, KeptKey>;

/** Whether a kept value holds nothing: no items, no settings. */
const blank = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (Array.isArray(value)
    ? value.length === 0
    : typeof value === 'object' && Object.values(value).every(blank));

/** What a document keeps beside its layers: only the kinds holding something. */
export function keptOf(document: Partial<Kept>): Kept {
  return Object.fromEntries(
    KEPT.flatMap((key) => (blank(document[key]) ? [] : [[key, document[key]]])),
  ) as Kept;
}

/** Every kept kind of a document as an edit sets it: one holding nothing given empty, so it goes. */
export function allKept(document: Partial<Kept>): Required<Kept> {
  return {
    channels: document.channels ?? [],
    drawn: document.drawn ?? [],
    library: document.library ?? {},
    layout: document.layout ?? {},
    comps: document.comps ?? [],
    variables: document.variables ?? {},
  };
}

/** Whether two documents keep the same beside their layers; what a selection came to says nothing they don't. */
export const sameKept = (a: Partial<Kept>, b: Partial<Kept>) => {
  const said = (all: Partial<Kept>) => {
    const { drawn: _, ...kept } = keptOf(all);
    return stableStringify(kept);
  };
  return said(a) === said(b);
};

/** What is kept with only the pictures that are of the selection there is, or of a saved one. */
function withPictures(area: Area | undefined, kept: Kept): Kept {
  const { drawn: all, ...rest } = kept;
  const drawn = all ? drawnOf({ area, ...rest }, all) : [];
  return drawn.length ? { ...rest, drawn } : rest;
}

/** Whether two documents have the same area selection. */
export const sameArea = (
  a: Pick<PhotoDocument, 'area'>,
  b: Pick<PhotoDocument, 'area'>,
) => sameData(a.area ?? null, b.area ?? null);

/** Whether two documents have the same steps and groups (the selection aside). */
export const sameSteps = (
  a: Pick<PhotoDocument, 'steps' | 'groups'>,
  b: Pick<PhotoDocument, 'steps' | 'groups'>,
) => sameData(a.steps, b.steps) && sameData(a.groups, b.groups);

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

/** Keys of a tool's fields that pick the other photos it is made of, e.g. a collage's photos. */
export const photoFields = (tool: AnyTool) =>
  Object.keys(tool.fields).filter((key) => {
    const spec = fieldSpec(tool, key);
    return spec.type === 'photos' && !spec.optional;
  });

/** A new step's form, with empty photo pickers filled from `candidates` in order. */
function initialValues(
  tool: AnyTool,
  values: FormValues | undefined,
  candidates: string[],
): FormValues {
  const form = { ...startValues(tool), ...values };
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
