import {
  editRequest,
  type FormValues,
  fieldSpec,
  materialize,
  type Placement,
  placementExtras,
  type Size,
  stableStringify,
  unwarped,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { placedBox } from './align';
import type { PhotoDocument, Selection, Step, StepGroup } from './document';
import { type Edit, landing, photoFields, toolName, toolStep } from './edit';
import { followed } from './followed';
import { placeBox } from './linked-mask';
import { CUTOUT_TOOL } from './mask-parts';
import { ownKeys, sentStep } from './mask-sent';
import { ownIndex, ownStep } from './own';
import { maskOf, ownEnd } from './own-steps';
import { photosRead } from './photo-refs';
import { goesOnPhotoSide, photoSideIndex } from './photo-side';
import {
  BOARD_TOOL,
  correctedAs,
  groupChain,
  groupSpan,
  groupSteps,
  groupWithin,
  inGroup,
  insertionIndex,
  levelOf,
  parentOf,
  RAW_TOOL,
  selectedBoard,
  stepRows,
  stepZone,
  zoneSpans,
} from './read';
import { relinked } from './relinked';

/*
 * Every edit of a photo's document. Each takes the document as it is and
 * what to do, and returns the Edit, or null when there is nothing to do (an
 * unknown tool, a step that is gone). None of them changes its arguments.
 *
 * `others` is the ids of the other open photos, in order: a tool that
 * combines photos (a collage, a PDF) starts with them filled in.
 */

/**
 * Adds a tool as a step at `index`. `into` puts it on that group (a board)
 * wherever `index` is. The photo's own Lens correction or Wide angle goes
 * under its canvas steps (`photo-side.ts`), unless `index` is over the
 * photo's first layer. Selects it. The result is the new step's id.
 */
export function insertStep(
  photo: PhotoDocument,
  {
    toolId,
    index,
    values,
    into,
    others,
  }: {
    toolId: string;
    index: number;
    values?: FormValues;
    into?: string;
    others: string[];
  },
): Edit<string> | null {
  const tool = getTool(toolId);
  if (!tool) return null;
  const label = `Add ${tool.name}`;
  const at = Math.max(0, Math.min(index, photo.steps.length));
  const steps = [...photo.steps];
  if (!into && at <= ownEnd(photo) && goesOnPhotoSide(photo, toolId, values)) {
    const own: Step = {
      ...toolStep(tool, values, others),
      photoSide: true,
    };
    steps.splice(photoSideIndex(photo, toolId), 0, own);
    return {
      label,
      steps,
      selection: { kind: 'step', stepId: own.id },
      result: own.id,
    };
  }
  // Inside a group, or right after a selected step of one, it joins that group.
  const previous = steps[at - 1];
  const selected =
    photo.selection.kind === 'step' && photo.selection.stepId === previous?.id;
  // Only a layer joins: canvas and export steps go to their own zone.
  const layer = stepZone({ toolId }) === 'layer';
  const joined =
    into && layer
      ? into
      : previous?.groupId &&
          stepZone(previous) === 'layer' &&
          layer &&
          (steps[at]?.groupId === previous.groupId || selected)
        ? previous.groupId
        : layer
          ? // Between two things of one layer, one of them in a layer in it.
            commonGroup(photo, previous, steps[at])
          : undefined;
  // A selected tool on its own is a layer too (an adjustment layer):
  // another tool goes on it, so both become one layer of tools.
  const host = previous?.groupId ? photo.groups[previous.groupId] : undefined;
  const board = getTool(BOARD_TOOL);
  const wrap =
    selected &&
    !into &&
    board &&
    previous.toolId !== BOARD_TOOL &&
    stepZone(previous) === 'layer' &&
    stepZone({ toolId }) === 'layer' &&
    !host?.board
      ? crypto.randomUUID()
      : undefined;
  if (wrap && board) {
    const own = toolStep(board, undefined, others, wrap);
    steps.splice(at - 1, 1, own, { ...previous, groupId: wrap });
    const added = toolStep(tool, values, others, wrap);
    steps.splice(at + 1, 0, added);
    return {
      label,
      steps,
      selection: { kind: 'step', stepId: added.id },
      groups: {
        ...photo.groups,
        [wrap]: {
          id: wrap,
          enabled: true,
          name: getTool(previous.toolId)?.name ?? tool.name,
          board: true,
          adjusts: true,
        },
      },
      result: added.id,
    };
  }
  const added = toolStep(tool, values, others, joined);
  steps.splice(at, 0, added);
  return {
    label,
    steps,
    selection: { kind: 'step', stepId: added.id },
    result: added.id,
  };
}

/**
 * The deepest group two steps are both in (a board's own step is in its
 * board); none when they share none.
 */
function commonGroup(
  photo: Pick<PhotoDocument, 'groups'>,
  a: Step | undefined,
  b: Step | undefined,
): string | undefined {
  if (!a?.groupId || !b?.groupId) return undefined;
  const of = new Set(groupChain(photo.groups, b.groupId));
  return groupChain(photo.groups, a.groupId).find((id) => of.has(id));
}

/**
 * Adds a layer (a board) above the selection, or above the board it is in
 * (in the layer that one is in), with `contents` drawn on it and its own
 * `values` (opacity, blend, mask, style) when given. `parent` puts it on
 * top of that layer instead: a layer in a layer. Selects the first
 * content, or the board. The result is the selected step's id.
 */
export function addBoard(
  photo: PhotoDocument,
  {
    name,
    values,
    contents = [],
    others,
    parent,
  }: {
    name: string;
    values?: FormValues;
    contents?: { toolId: string; values?: FormValues }[];
    others: string[];
    parent?: string;
  },
): Edit<string> | null {
  const board = getTool(BOARD_TOOL);
  if (!board) return null;
  if (parent && !photo.groups[parent]?.board) return null;
  const groupId = crypto.randomUUID();
  const steps = [...photo.steps];
  // Above the selection; above the whole board when it is on one.
  const around = parent ? undefined : selectedBoard(photo);
  const span = groupSpan(photo, parent ?? around?.id ?? '');
  const level =
    parent ?? (around ? parentOf(photo.groups, around.id) : undefined);
  const at = span
    ? span.end + 1
    : landing(photo, steps, insertionIndex(photo), true);
  const added = [
    toolStep(board, values, others, groupId),
    ...contents.flatMap(({ toolId, values }) => {
      const tool = getTool(toolId);
      return tool ? [toolStep(tool, values, others, groupId)] : [];
    }),
  ];
  steps.splice(at, 0, ...added);
  const selected = (added[1] ?? added[0]).id;
  return {
    label: `Add ${name}`,
    steps,
    groups: {
      ...photo.groups,
      [groupId]: {
        id: groupId,
        name,
        enabled: true,
        board: true,
        ...(level ? { parent: level } : {}),
      },
    },
    selection: { kind: 'step', stepId: selected },
    result: selected,
  };
}

/**
 * Copies of `groups` under the fresh ids `ids` gives them: a copy in a
 * copied layer is in that layer's copy. The others keep their parent, or
 * go to the top with `top`.
 */
export function renamedGroups(
  groups: Record<string, StepGroup>,
  ids: Map<string, string>,
  top = false,
): Record<string, StepGroup> {
  return Object.fromEntries(
    [...ids].map(([old, id]) => {
      const { parent, ...group } = groups[old];
      const copied = parent ? ids.get(parent) : undefined;
      const kept = copied ?? (top ? undefined : parent);
      return [id, { ...group, id, ...(kept ? { parent: kept } : {}) }];
    }),
  );
}

/**
 * The photo's own cutout on another photo: that one's, where its background
 * stays its own, or the one copied, keeping what that one's keeps.
 */
function cutoutOnto(onto: Pick<PhotoDocument, 'steps'>, copy: Step): Step {
  const own = onto.steps.find(isOwnCutout);
  if (!own?.values.keep) return copy;
  const kept = ownKeys(own).filter((key) => key in own.values);
  return {
    ...copy,
    values: {
      ...copy.values,
      ...Object.fromEntries(kept.map((key) => [key, own.values[key]])),
    },
  };
}

const isOwnCutout = (step: Step) =>
  step.toolId === CUTOUT_TOOL && !step.groupId && !maskOf(step);

/**
 * A photo's steps as fresh copies, for a copy of that photo, or `onto`
 * another in place of what it had. Steps that combine photos (collages) are
 * left out, and so is, on another photo, Camera RAW, which draws one
 * photo's camera data (it keeps its own); what was found in this photo goes
 * there as what was looked for (`sentStep`), and what a cutout keeps is each
 * photo's own: one that doesn't go leaves the other's where it is. `name` is
 * the photo they come from.
 */
export function copySteps(
  from: PhotoDocument,
  name: string,
  onto?: Pick<PhotoDocument, 'steps'>,
): Edit {
  const groupIds = new Map<string, string>();
  const ids = new Map<string, string>();
  const copied = from.steps.flatMap((step): Step[] => {
    const tool = getTool(step.toolId);
    if (tool && photoFields(tool).length) return [];
    // What was copied from another photo: that may be the one it goes to.
    if (onto && photosRead([step]).length) return [];
    if (onto && step.toolId === RAW_TOOL) return [];
    const sent = onto ? sentStep(from, step) : step;
    if (!sent) {
      const theirs = isOwnCutout(step) && onto?.steps.find(isOwnCutout);
      return theirs ? [theirs] : [];
    }
    const { groupId: oldGroup, ...rest } = structuredClone(sent);
    const copy: Step = { ...rest, id: crypto.randomUUID() };
    ids.set(step.id, copy.id);
    if (oldGroup && from.groups[oldGroup]) {
      // The layers it is in come too.
      for (const each of groupChain(from.groups, oldGroup)) {
        if (!groupIds.has(each)) groupIds.set(each, crypto.randomUUID());
      }
      copy.groupId = groupIds.get(oldGroup);
    }
    return [onto && isOwnCutout(step) ? cutoutOnto(onto, copy) : copy];
  });
  const groups = renamedGroups(from.groups, groupIds);
  for (const [old, id] of groupIds) ids.set(old, id);
  const steps = [
    ...(onto?.steps.filter((step) => step.toolId === RAW_TOOL) ?? []),
    ...copied.map((step) => relinked(step, ids)),
  ];
  return {
    label: `Copy steps from ${name}`,
    steps,
    groups,
    selection: { kind: 'output' },
    result: undefined,
  };
}

/**
 * Names a group, e.g. a layer, as long as given (Photoshop has no limit;
 * RT-139, was 80). Typing in a row merges into one undo.
 */
export function renameGroup(
  photo: PhotoDocument,
  groupId: string,
  name: string,
): Edit | null {
  const group = photo.groups[groupId];
  if (!group || group.name === name) return null;
  return {
    label: `Rename ${group.name}`,
    steps: photo.steps,
    groups: { ...photo.groups, [groupId]: { ...group, name } },
    selection: photo.selection,
    key: `name:${groupId}`,
    result: undefined,
  };
}

/**
 * Makes a layer (a board: its group id, or its own step's id) pass through
 * or mix on its own again (Photoshop's Pass Through and Normal for a
 * group). An adjustment layer always passes through.
 */
export function setPassThrough(
  photo: PhotoDocument,
  id: string,
  on: boolean,
): Edit | null {
  const own = photo.steps.find(
    (step) => step.id === id && step.toolId === BOARD_TOOL,
  );
  const group = photo.groups[own?.groupId ?? id];
  if (!group?.board || group.adjusts || !!group.passThrough === on) return null;
  const { passThrough: _, ...rest } = group;
  return {
    label: on ? `Pass through ${group.name}` : `Mix ${group.name} on its own`,
    steps: photo.steps,
    groups: {
      ...photo.groups,
      [group.id]: on ? { ...rest, passThrough: true } : rest,
    },
    selection: photo.selection,
    result: undefined,
  };
}

/** Whether a step goes on a layer: one on the photo's side too, which then is a layer as any other. */
const isLayer = ({ toolId }: Step) => stepZone({ toolId }) === 'layer';

/**
 * Puts steps and layers together on a new layer, where the topmost of them
 * was, in their order, in the layer that one was in (⌘G in a layer makes a
 * layer in it). Steps already on a layer leave it; a layer picked (its
 * group id, or its own step's id) goes in whole, as a layer in the new
 * one, with what is picked on it.
 */
export function groupIntoBoard(
  photo: PhotoDocument,
  ids: string[],
  name: string,
): Edit | null {
  const board = getTool(BOARD_TOOL);
  if (!board) return null;
  const wanted = new Set(ids);
  // A layer's own step stands for the layer.
  for (const step of photo.steps) {
    if (wanted.has(step.id) && step.toolId === BOARD_TOOL && step.groupId) {
      wanted.add(step.groupId);
    }
  }
  const boards = Object.values(photo.groups).filter(
    (group) => group.board && wanted.has(group.id),
  );
  // Only the outermost layers picked: what is in them goes with them.
  const boardIds = new Set(boards.map((group) => group.id));
  const outer = boards.filter((group) =>
    groupChain(photo.groups, group.id)
      .slice(1)
      .every((id) => !boardIds.has(id)),
  );
  const outerIds = new Set(outer.map((group) => group.id));
  const inPicked = (step: Step) =>
    groupChain(photo.groups, step.groupId).some((id) => outerIds.has(id));
  const picked = new Set(
    photo.steps
      .filter(
        (step) =>
          inPicked(step) ||
          (wanted.has(step.id) && step.toolId !== BOARD_TOOL && isLayer(step)),
      )
      .map((step) => step.id),
  );
  if (!picked.size) return null;
  const first = photo.steps.find((step) => picked.has(step.id));
  // One step already alone on a layer: that layer is the group. One among
  // others on a layer goes on a layer in it.
  if (
    !outer.length &&
    picked.size === 1 &&
    first?.groupId &&
    photo.groups[first.groupId]?.board &&
    !photo.steps.some(
      (step) =>
        step !== first &&
        inGroup(photo, step, first.groupId as string) &&
        !(step.toolId === BOARD_TOOL && step.groupId === first.groupId),
    )
  ) {
    return null;
  }
  const groupId = crypto.randomUUID();
  const moving = photo.steps.filter((step) => picked.has(step.id));
  const last = photo.steps.findLastIndex((step) => picked.has(step.id));
  const top = photo.steps[last];
  const topLayer = outer.find((group) => inGroup(photo, top, group.id));
  // The layer the topmost was in.
  const level = topLayer
    ? parentOf(photo.groups, topLayer.id)
    : levelOf(photo, { step: top });
  const own = toolStep(board, undefined, [], groupId);
  const steps = photo.steps.flatMap((step, index) => {
    if (index === last) {
      return [
        own,
        ...moving.map((each) => (inPicked(each) ? each : { ...each, groupId })),
      ];
    }
    return picked.has(step.id) ? [] : [step];
  });
  const groups: Record<string, StepGroup> = { ...photo.groups };
  for (const group of outer) groups[group.id] = { ...group, parent: groupId };
  groups[groupId] = {
    id: groupId,
    name,
    enabled: true,
    board: true,
    ...(level ? { parent: level } : {}),
  };
  return {
    label: `Group into ${name}`,
    steps,
    groups,
    selection: { kind: 'step', stepId: own.id },
    result: undefined,
  };
}

/** Fresh ids for the groups `steps` are on, and fresh copies of the steps on them, a mask that names one of them naming its copy. */
export function copiesOf(steps: Step[], ids: Map<string, string>): Step[] {
  const named = new Map<string, string>();
  const copies = steps.map((step) => {
    const { groupId: old, ...rest } = structuredClone(step);
    if (old && !ids.has(old)) ids.set(old, crypto.randomUUID());
    const groupId = old ? ids.get(old) : undefined;
    const id = crypto.randomUUID();
    named.set(step.id, id);
    return {
      ...rest,
      id,
      ...(groupId ? { groupId } : {}),
    };
  });
  for (const [old, id] of ids) named.set(old, id);
  return copies.map((step) => relinked(step, named));
}

/**
 * Gives a photo (`to`) a copy of another's layer as it is now, what is on
 * it (the layers in it too) and its settings included.
 */
export function cloneGroup(
  from: PhotoDocument,
  groupId: string,
  to: PhotoDocument,
): Edit | null {
  const group = from.groups[groupId];
  if (!group) return null;
  const ids = new Map([[groupId, crypto.randomUUID()]]);
  const copies = copiesOf(groupSteps(from, groupId), ids);
  return {
    label: `Apply ${group.name}`,
    steps: [...to.steps, ...copies],
    groups: { ...to.groups, ...renamedGroups(from.groups, ids, true) },
    selection: { kind: 'output' },
    result: undefined,
  };
}

/** A copy of a step, or of a whole group (the layers in it too), right above it. */
export function duplicate(
  photo: PhotoDocument,
  selection: Selection,
): Edit | null {
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    const step = photo.steps[index];
    if (!step) return null;
    // A layer's own step stands for the layer: copy the whole layer.
    if (step.toolId === BOARD_TOOL && step.groupId) {
      return duplicate(photo, { kind: 'group', groupId: step.groupId });
    }
    const whole = correctedAs(photo, step);
    if (whole) return duplicate(photo, { kind: 'group', groupId: whole });
    // The photo has one of its own on its side: a second is laid over it.
    const { groupId, photoSide: _side, ...rest } = structuredClone(step);
    const id = crypto.randomUUID();
    const copy: Step = relinked(
      { ...rest, id, ...(groupId ? { groupId } : {}) },
      // Where its mask looks at what it draws itself.
      new Map([[step.id, id]]),
    );
    const steps = [...photo.steps];
    steps.splice(index + 1, 0, copy);
    return {
      label: `Duplicate ${toolName(step.toolId)}`,
      steps,
      selection: { kind: 'step', stepId: copy.id },
      result: undefined,
    };
  }
  if (selection.kind !== 'group') return null;
  const group = photo.groups[selection.groupId];
  const span = groupSpan(photo, selection.groupId);
  if (!group || !span) return null;
  const id = crypto.randomUUID();
  const ids = new Map([[group.id, id]]);
  const copies = copiesOf(groupSteps(photo, group.id), ids);
  const steps = [...photo.steps];
  steps.splice(span.end + 1, 0, ...copies);
  const renamed = renamedGroups(photo.groups, ids);
  const groups = {
    ...photo.groups,
    ...renamed,
    [id]: { ...renamed[id], name: `${group.name} copy` },
  };
  const own = copies.find((s) => s.groupId === id && s.toolId === BOARD_TOOL);
  return {
    label: `Duplicate ${group.name}`,
    steps,
    groups,
    selection:
      group.board && own
        ? { kind: 'step', stepId: own.id }
        : { kind: 'group', groupId: id },
    result: undefined,
  };
}

/** Bypasses or turns on every step of a group. */
export function toggleGroup(
  photo: PhotoDocument,
  groupId: string,
): Edit | null {
  const group = photo.groups[groupId];
  if (!group) return null;
  return {
    label: `${group.enabled ? 'Hide' : 'Show'} ${group.name}`,
    steps: photo.steps,
    selection: photo.selection,
    groups: {
      ...photo.groups,
      [groupId]: { ...group, enabled: !group.enabled },
    },
    result: undefined,
  };
}

/** Removes a group and all its steps. */
export function removeGroup(
  photo: PhotoDocument,
  groupId: string,
): Edit | null {
  const group = photo.groups[groupId];
  if (!group) return null;
  return {
    label: `Remove ${group.name}`,
    // With the layers on it, and in it.
    steps: photo.steps.filter((step) => !inGroup(photo, step, groupId)),
    selection: photo.selection,
    result: undefined,
  };
}

/**
 * Keeps the steps and drops the group around them, one level: a layer's
 * things, and the layers in it, go where the layer was, in the layer it
 * was in; its own step goes.
 */
export function ungroup(photo: PhotoDocument, groupId: string): Edit | null {
  const group = photo.groups[groupId];
  if (!group) return null;
  const label = `Ungroup ${group.name}`;
  const outer = parentOf(photo.groups, groupId);
  const items = photo.steps.filter(
    (step) => inGroup(photo, step, groupId) && step.toolId !== BOARD_TOOL,
  );
  const groups: Record<string, StepGroup> = {};
  for (const [id, each] of Object.entries(photo.groups)) {
    if (each.parent !== groupId) groups[id] = each;
    else {
      const { parent: _, ...rest } = each;
      groups[id] = outer ? { ...rest, parent: outer } : rest;
    }
  }
  return {
    label,
    groups,
    steps: photo.steps.flatMap((step): Step[] => {
      if (step.groupId !== groupId) return [step];
      if (step.toolId === BOARD_TOOL) return [];
      return [withGroup(step, outer ?? null)];
    }),
    selection: items[0]
      ? { kind: 'step', stepId: items.at(-1)?.id ?? items[0].id }
      : { kind: 'output' },
    result: undefined,
  };
}

/**
 * Moves a whole group one row up (-1) or down (1) among the things of the
 * layer it is in. Past the top (or the bottom) of that layer it leaves it,
 * right above (or below) it in the layer that one is in.
 */
export function moveGroup(
  photo: PhotoDocument,
  groupId: string,
  direction: -1 | 1,
): Edit | null {
  const group = photo.groups[groupId];
  if (!group) return null;
  const level = parentOf(photo.groups, groupId);
  const span = level ? groupSpan(photo, level) : null;
  // A layer's rows start after its own step.
  const start = span ? span.start + 1 : 0;
  const end = span ? span.end + 1 : photo.steps.length;
  const rows = stepRows(photo, start, end, level);
  const from = rows.findIndex(
    (row) => row.kind === 'group' && row.group.id === groupId,
  );
  if (from < 0) return null;
  const to = from + direction;
  const label = `Move ${group.name}`;
  if (to < 0 || to >= rows.length) {
    if (!level || !span) return null;
    const own = groupSpan(photo, groupId);
    if (!own) return null;
    const block = photo.steps.slice(own.start, own.end + 1);
    const rest = photo.steps.filter((_, i) => i < own.start || i > own.end);
    rest.splice(
      direction > 0 ? span.end + 1 - block.length : span.start,
      0,
      ...block,
    );
    return {
      label,
      steps: rest,
      groups: {
        ...photo.groups,
        [groupId]: withParent(group, parentOf(photo.groups, level)),
      },
      selection: photo.selection,
      result: undefined,
    };
  }
  const next = [...rows];
  [next[from], next[to]] = [next[to], next[from]];
  return {
    label,
    steps: [
      ...photo.steps.slice(0, start),
      ...next.flatMap((row) =>
        row.kind === 'step'
          ? [row.step]
          : photo.steps.slice(row.start, row.end + 1),
      ),
      ...photo.steps.slice(end),
    ],
    selection: photo.selection,
    result: undefined,
  };
}

/** A group in layer `parent`, or at the top of the stack. */
function withParent(group: StepGroup, parent: string | undefined): StepGroup {
  const { parent: _, ...rest } = group;
  return parent ? { ...rest, parent } : rest;
}

/** A step on layer `groupId`, or on none. */
function withGroup(step: Step, groupId: string | null): Step {
  const { groupId: _, ...rest } = step;
  return groupId ? { ...rest, groupId } : rest;
}

/**
 * Moves a whole group (the layers in it too) so it starts at step index
 * `at` (as before the move). Dropped among the things of a layer, it goes
 * in that layer (a layer in a layer); between layers, it stays out of them.
 */
export function moveGroupTo(
  photo: PhotoDocument,
  groupId: string,
  at: number,
): Edit | null {
  const group = photo.groups[groupId];
  const span = groupSpan(photo, groupId);
  if (!group || !span) return null;
  if (at >= span.start && at <= span.end + 1) return null;
  // Every member moves; canvas and export ones go back to their zones.
  const moves = (step: Step) => inGroup(photo, step, groupId);
  const block = photo.steps.filter(moves);
  const rest = photo.steps.filter((step) => !moves(step));
  const down = at > span.end;
  const before = photo.steps.slice(0, at).filter(moves).length;
  const place = at - before;
  // The layer it lands in: the one around both its neighbours.
  const around = commonGroup(photo, rest[place - 1], rest[place]);
  const into = around && photo.groups[around]?.board ? around : undefined;
  const target = landing(photo, rest, place, down, into);
  rest.splice(target, 0, ...block);
  return {
    label: `Move ${group.name}`,
    steps: rest,
    groups: { ...photo.groups, [groupId]: withParent(group, into) },
    selection: photo.selection,
    result: undefined,
  };
}

/**
 * Moves a step, or a whole layer (its group id, or its own step's id),
 * into layer `into`, on top of what is on it; or out of any layer, on top
 * of the stack (`into` null). As dragging into and out of Photoshop's
 * groups. Null when it is there already, or `into` is in what moves.
 */
export function moveIntoBoard(
  photo: PhotoDocument,
  id: string,
  into: string | null,
): Edit | null {
  if (into && !photo.groups[into]?.board) return null;
  const step = photo.steps.find((each) => each.id === id);
  const groupId =
    step?.toolId === BOARD_TOOL ? step.groupId : step ? undefined : id;
  const group = groupId ? photo.groups[groupId] : undefined;
  if (!group && (!step || !isLayer(step))) return null;
  const level = group
    ? parentOf(photo.groups, group.id)
    : step
      ? levelOf(photo, { step })
      : undefined;
  if ((level ?? null) === into) return null;
  if (group && into && groupWithin(photo, into, group.id)) return null;
  const moves = (each: Step) =>
    group ? inGroup(photo, each, group.id) : each.id === step?.id;
  const block = photo.steps.filter(moves);
  if (!block.length) return null;
  const rest = photo.steps.filter((each) => !moves(each));
  const span = into ? groupSpan({ ...photo, steps: rest }, into) : null;
  rest.splice(
    span ? span.end + 1 : zoneSpans({ steps: rest }).layer[1],
    0,
    ...(group ? block : block.map((each) => withGroup(each, into))),
  );
  return {
    label: `Move ${group ? group.name : toolName(block[0].toolId)}`,
    steps: rest,
    ...(group
      ? {
          groups: {
            ...photo.groups,
            [group.id]: withParent(group, into ?? undefined),
          },
        }
      : {}),
    selection: photo.selection,
    result: undefined,
  };
}

/**
 * `next`, the step with new values: when its box moved and its mask did
 * not change, the mask over the whole picture goes with the box
 * (`placeBox`), `frame` the picture in pixels.
 */
function boxValues(step: Step, next: Step, frame?: Size): Step {
  const before = placedBox(step);
  const after = placedBox(next);
  if (!before || !after || before.path !== after.path) return next;
  if (stableStringify(before.box) === stableStringify(after.box)) return next;
  const tool = getTool(step.toolId);
  const [was] = tool ? materialize(tool, step) : [];
  const [now] = tool ? materialize(tool, next) : [];
  const maskOf = (props: Record<string, unknown> | undefined) =>
    stableStringify(
      Object.fromEntries(
        Object.entries(props ?? {}).filter(([key]) => key.startsWith('mask')),
      ),
    );
  if (!was || !now || maskOf(was.props) !== maskOf(now.props)) return next;
  return placeBox(next, after.path, before.box, after.box, frame);
}

/**
 * Replaces a step's form values, as the tool form edits them (and an
 * agent's `set_values`). A box set anew keeps its mirror, slant and bend
 * unless it says them (`reshape` changes them); another picture then
 * comes in unbent.
 */
export function updateStepValues(
  photo: PhotoDocument,
  stepId: string,
  values: FormValues,
  frame?: Size,
): Edit | null {
  const step = photo.steps.find((s) => s.id === stepId);
  if (!step) return null;
  const next = boxValues(
    step,
    {
      ...step,
      values: unbentForNewPicture(step, withExtras(step, values), frame),
    },
    frame,
  );
  return {
    label: `${toolName(step.toolId)} settings`,
    steps: followed(
      photo,
      photo.steps.map((s) => (s.id === stepId ? next : s)),
      frame,
    ),
    selection: photo.selection,
    key: `values:${stepId}`,
    live: true,
    result: undefined,
  };
}

/** Each box set anew with the old box's mirror, slant and bend under it. */
function withExtras(step: Step, values: FormValues): FormValues {
  const tool = getTool(step.toolId);
  if (!tool) return values;
  let out = values;
  for (const key of Object.keys(tool.fields)) {
    const old = step.values[key];
    if (fieldSpec(tool, key).type !== 'transform' || !old) continue;
    if (!values[key] || values[key] === old) continue;
    out = {
      ...out,
      [key]: {
        ...placementExtras(old as Placement),
        ...(values[key] as Placement),
      },
    };
  }
  return out;
}

/**
 * Another picture (its `photos` or `asset` changed) comes in without the
 * old one's perspective and warp, fitted to its shape; its mirror and slant
 * stay (RT-28). A box left as it was goes back to the box before its warp;
 * one set anew is the box.
 */
function unbentForNewPicture(
  step: Step,
  values: FormValues,
  frame: Size = { width: 1, height: 1 },
): FormValues {
  const tool = getTool(step.toolId);
  if (!tool) return values;
  const keys = Object.keys(tool.fields);
  const swapped = keys.some(
    (key) =>
      ['photos', 'asset'].includes(fieldSpec(tool, key).type) &&
      stableStringify(values[key]) !== stableStringify(step.values[key]),
  );
  if (!swapped) return values;
  let out = values;
  for (const key of keys) {
    if (fieldSpec(tool, key).type !== 'transform') continue;
    const box = values[key] as Placement | undefined;
    if (!box?.corners && !box?.warp) continue;
    const kept = stableStringify(box) === stableStringify(step.values[key]);
    const {
      corners: _c,
      warp: _w,
      ...flat
    } = kept ? unwarped(box, frame) : box;
    out = { ...out, [key]: flat };
  }
  return out;
}

/**
 * A prop of the step set: its box moved takes the layer's mask over the
 * whole picture with it (`placeBox`), `frame` the picture in pixels.
 */
function setProp(step: Step, path: string, value: unknown, frame?: Size) {
  const tool = getTool(step.toolId);
  if (!tool) return step;
  const placed = placedBox(step);
  return placed?.path === path
    ? placeBox(step, path, placed.box, value as Placement, frame)
    : { ...step, ...editRequest(tool, step, path, value) };
}

/**
 * Sets one layer prop (`<layerId>.<prop>`) of a step, e.g. from the stage's
 * handles. Edits of the same prop one after another merge into one undo;
 * `separate` keeps this one on its own, e.g. a brush stroke.
 */
export function editStepProp(
  photo: PhotoDocument,
  stepId: string,
  path: string,
  value: unknown,
  options: { separate?: boolean; frame?: Size } = {},
): Edit | null {
  const step = photo.steps.find((s) => s.id === stepId);
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool) return null;
  return {
    label: `${tool.name} settings`,
    steps: followed(
      photo,
      photo.steps.map((s) =>
        s.id === stepId ? setProp(s, path, value, options.frame) : s,
      ),
      options.frame,
    ),
    selection: photo.selection,
    key: options.separate ? undefined : `prop:${stepId}:${path}`,
    live: true,
    result: undefined,
  };
}

/**
 * Sets a layer prop of the photo's own step of a tool (`ownStep`), adding
 * the step (with the value) when the photo has none, in its place among
 * the photo's own (`ownIndex`) or at `index`: a slider that adds its tool
 * on the first move, the selection as it was. Adding and moving share a
 * key, so one drag is one undo.
 */
export function setToolProp(
  photo: PhotoDocument,
  {
    toolId,
    path,
    value,
    values,
    index = ownIndex(photo, toolId),
    others,
  }: {
    toolId: string;
    path: string;
    value: unknown;
    /** What a new step has besides, where it isn't its layer's default. */
    values?: FormValues;
    index?: number;
    others: string[];
  },
): Edit<string> | null {
  const key = `tool-prop:${toolId}:${path}`;
  const found = ownStep(photo, toolId);
  if (found) {
    const set = editStepProp(photo, found.id, path, value);
    return set && { ...set, key, result: found.id };
  }
  // The photo's own: never joining a layer that is selected.
  const added = insertStep(
    { ...photo, selection: { kind: 'output' } },
    { toolId, values, index, others },
  );
  if (!added) return null;
  const now = {
    ...photo,
    steps: added.steps,
    groups: added.groups ?? photo.groups,
    selection: added.selection,
  };
  const set = editStepProp(now, added.result, path, value);
  // A slider: what was selected stays, so the next tool is the photo's own
  // too rather than joining this one in a layer.
  return (
    set && {
      ...added,
      steps: set.steps,
      selection: photo.selection,
      key,
      live: true,
    }
  );
}

/** Sets several layer props as one edit, e.g. text becoming free where it was. */
export function editStepProps(
  photo: PhotoDocument,
  stepId: string,
  edits: [path: string, value: unknown][],
  frame?: Size,
): Edit | null {
  const step = photo.steps.find((s) => s.id === stepId);
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool || !edits.length) return null;
  return {
    label: `${tool.name} settings`,
    steps: followed(
      photo,
      photo.steps.map((s) => {
        if (s.id !== stepId) return s;
        // A mask set in the same edit is where it is meant to be.
        const masked = new Set(
          edits
            .filter(([path]) => /^[^.]+\.mask/.test(path))
            .map(([path]) => path.split('.')[0]),
        );
        let next = s;
        for (const [path, value] of edits) {
          next = masked.has(path.split('.')[0])
            ? { ...next, ...editRequest(tool, next, path, value) }
            : setProp(next, path, value, frame);
        }
        return next;
      }),
      frame,
    ),
    selection: photo.selection,
    key: `props:${stepId}:${edits.map(([path]) => path).join(',')}`,
    live: true,
    result: undefined,
  };
}

/** Moves the step at index `from` to index `to`. */
export function moveStep(
  photo: PhotoDocument,
  from: number,
  to: number,
): Edit | null {
  if (from === to || to < 0 || to >= photo.steps.length) return null;
  const label = `Move ${toolName(photo.steps[from].toolId)}`;
  const steps = [...photo.steps];
  const [moved] = steps.splice(from, 1);
  let at = to;
  const onBoard = (step: Step | undefined) =>
    step?.groupId && photo.groups[step.groupId]?.board
      ? step.groupId
      : undefined;
  if (onBoard(moved) && moved.toolId !== BOARD_TOOL) {
    // As in Photoshop, what is on a layer moves to the layer it is
    // dropped on: over that layer's items, or off any layer.
    const below = onBoard(steps[at - 1]);
    const above =
      steps[at]?.toolId === BOARD_TOOL ? undefined : onBoard(steps[at]);
    const groupId = below ?? above;
    const next: Step = { ...moved, groupId };
    if (!groupId) {
      delete next.groupId;
      // Not into the middle of another group, e.g. a recipe.
      at = landing(photo, steps, at, to > from);
    }
    steps.splice(at, 0, next);
    return { label, steps, selection: photo.selection, result: undefined };
  }
  if (moved.groupId) {
    // A step in a group stays in its group.
    const first = steps.findIndex((s) => s.groupId === moved.groupId);
    if (first >= 0) {
      let last = first;
      while (steps[last + 1]?.groupId === moved.groupId) last++;
      at = Math.min(Math.max(at, first), last + 1);
    }
  } else {
    at = landing(photo, steps, at, to > from);
  }
  steps.splice(at, 0, moved);
  return { label, steps, selection: photo.selection, result: undefined };
}

/** Removes the step at `index`, what corrects it alone with it. The selection moves to the step before it. */
export function removeStep(photo: PhotoDocument, index: number): Edit | null {
  const step = photo.steps[index];
  if (!step) return null;
  const whole = correctedAs(photo, step);
  if (whole) return removeGroup(photo, whole);
  const steps = photo.steps.filter((_, i) => i !== index);
  const previous = steps[index - 1];
  const wasSelected =
    photo.selection.kind === 'step' && photo.selection.stepId === step.id;
  const selection: Selection = !wasSelected
    ? photo.selection
    : previous
      ? { kind: 'step', stepId: previous.id }
      : { kind: 'output' };
  return {
    label: `Remove ${toolName(step.toolId)}`,
    steps,
    selection,
    result: undefined,
  };
}

/** Bypasses the step at `index`, or turns it back on. */
export function toggleStep(photo: PhotoDocument, index: number): Edit | null {
  const step = photo.steps[index];
  if (!step) return null;
  return {
    label: `${step.enabled ? 'Hide' : 'Show'} ${toolName(step.toolId)}`,
    steps: photo.steps.map((s, i) =>
      i === index ? { ...s, enabled: !s.enabled } : s,
    ),
    selection: photo.selection,
    result: undefined,
  };
}

/** Locks or unlocks a step, or a whole group (a layer, a recipe). */
export function toggleLock(
  photo: PhotoDocument,
  target: { stepId: string } | { groupId: string },
): Edit | null {
  if ('groupId' in target) {
    const group = photo.groups[target.groupId];
    if (!group) return null;
    return {
      label: `${group.locked ? 'Unlock' : 'Lock'} ${group.name}`,
      steps: photo.steps,
      groups: {
        ...photo.groups,
        [group.id]: { ...group, locked: !group.locked },
      },
      selection: photo.selection,
      result: undefined,
    };
  }
  const step = photo.steps.find((s) => s.id === target.stepId);
  if (!step) return null;
  return {
    label: `${step.locked ? 'Unlock' : 'Lock'} ${toolName(step.toolId)}`,
    steps: photo.steps.map((s) =>
      s.id === step.id ? { ...s, locked: !s.locked } : s,
    ),
    selection: photo.selection,
    result: undefined,
  };
}
