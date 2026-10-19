import { editRequest, type FormValues } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Selection, Step } from './document';
import { type Edit, landing, photoFields, toolName, toolStep } from './edit';
import {
  BOARD_TOOL,
  groupSpan,
  insertionIndex,
  selectedBoard,
  stepRows,
  stepZone,
} from './read';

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
 * wherever `index` is. Selects it. The result is the new step's id.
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
  // Inside a group, or right after a selected step of one, it joins that group.
  const previous = steps[at - 1];
  const selected =
    photo.selection.kind === 'step' && photo.selection.stepId === previous?.id;
  // Only a layer joins: canvas and export steps go to their own zone.
  const joined =
    into && stepZone({ toolId }) === 'layer'
      ? into
      : previous?.groupId &&
          stepZone(previous) === 'layer' &&
          stepZone({ toolId }) === 'layer' &&
          (steps[at]?.groupId === previous.groupId || selected)
        ? previous.groupId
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
 * Adds a layer (a board) above the selection, or above the board it is in,
 * with `contents` drawn on it and its own `values` (opacity, blend, mask,
 * style) when given. Selects the first content, or the board. The result
 * is the selected step's id.
 */
export function addBoard(
  photo: PhotoDocument,
  {
    name,
    values,
    contents = [],
    others,
  }: {
    name: string;
    values?: FormValues;
    contents?: { toolId: string; values?: FormValues }[];
    others: string[];
  },
): Edit<string> | null {
  const board = getTool(BOARD_TOOL);
  if (!board) return null;
  const groupId = crypto.randomUUID();
  const steps = [...photo.steps];
  // Above the selection; above the whole board when it is on one.
  const around = selectedBoard(photo);
  const span = around ? groupSpan(photo, around.id) : null;
  const at = span ? span.end + 1 : landing(steps, insertionIndex(photo), true);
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
      [groupId]: { id: groupId, name, enabled: true, board: true },
    },
    selection: { kind: 'step', stepId: selected },
    result: selected,
  };
}

/**
 * Another photo's steps in place of this one's, as fresh copies. Steps that
 * combine photos (collages) are left out. `name` is the photo they come from.
 */
export function copySteps(from: PhotoDocument, name: string): Edit {
  const groupIds = new Map<string, string>();
  const steps = from.steps.flatMap((step): Step[] => {
    const tool = getTool(step.toolId);
    if (tool && photoFields(tool).length) return [];
    const { groupId: oldGroup, ...rest } = structuredClone(step);
    const copy: Step = { ...rest, id: crypto.randomUUID() };
    if (oldGroup && from.groups[oldGroup]) {
      if (!groupIds.has(oldGroup)) {
        groupIds.set(oldGroup, crypto.randomUUID());
      }
      copy.groupId = groupIds.get(oldGroup);
    }
    return [copy];
  });
  const groups = Object.fromEntries(
    [...groupIds].map(([oldGroup, id]) => [
      id,
      { ...from.groups[oldGroup], id },
    ]),
  );
  return {
    label: `Copy steps from ${name}`,
    steps,
    groups,
    selection: { kind: 'output' },
    result: undefined,
  };
}

/** Names a group, e.g. a layer. Typing in a row merges into one undo. */
export function renameGroup(
  photo: PhotoDocument,
  groupId: string,
  name: string,
): Edit | null {
  const group = photo.groups[groupId];
  const clean = name.slice(0, 80);
  if (!group || group.name === clean) return null;
  return {
    label: `Rename ${group.name}`,
    steps: photo.steps,
    groups: { ...photo.groups, [groupId]: { ...group, name: clean } },
    selection: photo.selection,
    key: `name:${groupId}`,
    result: undefined,
  };
}

/**
 * Puts steps together on a new layer, where the topmost of them was, in
 * their order. Steps already on a layer leave it.
 */
export function groupIntoBoard(
  photo: PhotoDocument,
  stepIds: string[],
  name: string,
): Edit | null {
  const board = getTool(BOARD_TOOL);
  if (!board) return null;
  const picked = new Set(
    photo.steps
      .filter(
        (step) =>
          stepIds.includes(step.id) &&
          step.toolId !== BOARD_TOOL &&
          stepZone(step) === 'layer',
      )
      .map((step) => step.id),
  );
  if (!picked.size) return null;
  const first = photo.steps.find((step) => picked.has(step.id));
  // One step already alone on a layer: that layer is the group.
  if (
    picked.size === 1 &&
    first?.groupId &&
    photo.groups[first.groupId]?.board
  ) {
    return null;
  }
  const groupId = crypto.randomUUID();
  const moving = photo.steps.filter((step) => picked.has(step.id));
  const last = photo.steps.findLastIndex((step) => picked.has(step.id));
  const own = toolStep(board, undefined, [], groupId);
  const steps = photo.steps.flatMap((step, index) => {
    if (index === last) {
      return [own, ...moving.map((s) => ({ ...s, groupId }))];
    }
    return picked.has(step.id) ? [] : [step];
  });
  return {
    label: `Group into ${name}`,
    steps,
    groups: {
      ...photo.groups,
      [groupId]: {
        id: groupId,
        name,
        enabled: true,
        board: true,
      },
    },
    selection: { kind: 'step', stepId: own.id },
    result: undefined,
  };
}

/**
 * Gives a photo (`to`) a copy of another's layer as it is now, what is on
 * it and its settings included.
 */
export function cloneGroup(
  from: PhotoDocument,
  groupId: string,
  to: PhotoDocument,
): Edit | null {
  const group = from.groups[groupId];
  if (!group) return null;
  const id = crypto.randomUUID();
  const copies: Step[] = from.steps
    .filter((step) => step.groupId === groupId)
    .map((step) => ({
      ...structuredClone(step),
      id: crypto.randomUUID(),
      groupId: id,
    }));
  return {
    label: `Apply ${group.name}`,
    steps: [...to.steps, ...copies],
    groups: { ...to.groups, [id]: { ...group, id } },
    selection: { kind: 'output' },
    result: undefined,
  };
}

/** A copy of a step, or of a whole group, right above it. */
export function duplicate(
  photo: PhotoDocument,
  selection: Selection,
): Edit | null {
  const fresh = (step: Step, groupId?: string): Step => {
    const { groupId: _, ...rest } = structuredClone(step);
    return {
      ...rest,
      id: crypto.randomUUID(),
      ...(groupId ? { groupId } : {}),
    };
  };
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    const step = photo.steps[index];
    if (!step) return null;
    // A layer's own step stands for the layer: copy the whole layer.
    if (step.toolId === BOARD_TOOL && step.groupId) {
      return duplicate(photo, { kind: 'group', groupId: step.groupId });
    }
    const copy = fresh(step, step.groupId);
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
  if (!group) return null;
  const id = crypto.randomUUID();
  const members = photo.steps.filter((s) => s.groupId === group.id);
  const copies = members.map((s) => fresh(s, id));
  const last = photo.steps.findLastIndex((s) => s.groupId === group.id);
  const steps = [...photo.steps];
  steps.splice(last + 1, 0, ...copies);
  const groups = {
    ...photo.groups,
    [id]: { ...group, id, name: `${group.name} copy` },
  };
  const own = copies.find((s) => s.toolId === BOARD_TOOL);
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
    // With the layers on it.
    steps: photo.steps.filter((step) => step.groupId !== groupId),
    selection: photo.selection,
    result: undefined,
  };
}

/**
 * Keeps the steps and drops the group around them. A layer's things go where
 * the layer was (in its recipe, if it was in one); its own step goes.
 */
export function ungroup(photo: PhotoDocument, groupId: string): Edit | null {
  const group = photo.groups[groupId];
  if (!group) return null;
  const label = `Ungroup ${group.name}`;
  const items = photo.steps.filter(
    (step) => step.groupId === groupId && step.toolId !== BOARD_TOOL,
  );
  return {
    label,
    steps: photo.steps.flatMap((step): Step[] => {
      if (step.groupId !== groupId) return [step];
      if (step.toolId === BOARD_TOOL) return [];
      const { groupId: _, ...rest } = step;
      return [rest];
    }),
    selection: items[0]
      ? { kind: 'step', stepId: items.at(-1)?.id ?? items[0].id }
      : { kind: 'output' },
    result: undefined,
  };
}

/** Moves a whole group one row up (-1) or down (1). */
export function moveGroup(
  photo: PhotoDocument,
  groupId: string,
  direction: -1 | 1,
): Edit | null {
  const group = photo.groups[groupId];
  if (!group) return null;
  const rows = stepRows(photo);
  const from = rows.findIndex(
    (row) => row.kind === 'group' && row.group.id === groupId,
  );
  const to = from + direction;
  if (from < 0 || to < 0 || to >= rows.length) return null;
  const next = [...rows];
  [next[from], next[to]] = [next[to], next[from]];
  return {
    label: `Move ${group.name}`,
    steps: next.flatMap((row) =>
      row.kind === 'step'
        ? [row.step]
        : photo.steps.slice(row.start, row.end + 1),
    ),
    selection: photo.selection,
    result: undefined,
  };
}

/** Moves a whole group so it starts at step index `at` (as before the move). */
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
  const block = photo.steps.filter((step) => step?.groupId === groupId);
  const rest = photo.steps.filter((step) => step.groupId !== groupId);
  const down = at > span.end;
  const before = photo.steps
    .slice(0, at)
    .filter((step) => step?.groupId === groupId).length;
  const target = landing(rest, at - before, down);
  rest.splice(target, 0, ...block);
  return {
    label: `Move ${group.name}`,
    steps: rest,
    selection: photo.selection,
    result: undefined,
  };
}

/** Replaces a step's form values, as the tool form edits them. */
export function updateStepValues(
  photo: PhotoDocument,
  stepId: string,
  values: FormValues,
): Edit | null {
  const step = photo.steps.find((s) => s.id === stepId);
  if (!step) return null;
  return {
    label: `${toolName(step.toolId)} settings`,
    steps: photo.steps.map((s) => (s.id === stepId ? { ...s, values } : s)),
    selection: photo.selection,
    key: `values:${stepId}`,
    live: true,
    result: undefined,
  };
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
  options: { separate?: boolean } = {},
): Edit | null {
  const step = photo.steps.find((s) => s.id === stepId);
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool) return null;
  return {
    label: `${tool.name} settings`,
    steps: photo.steps.map((s) =>
      s.id === stepId ? { ...s, ...editRequest(tool, s, path, value) } : s,
    ),
    selection: photo.selection,
    key: options.separate ? undefined : `prop:${stepId}:${path}`,
    live: true,
    result: undefined,
  };
}

/**
 * The photo's own step of a tool: one of its own, not in a look, a recipe
 * or a layer.
 */
export const ownStep = (
  photo: Pick<PhotoDocument, 'steps'>,
  toolId: string,
): Step | undefined =>
  photo.steps.find((step) => step.toolId === toolId && !step.groupId);

/**
 * Sets a layer prop of the photo's own step of a tool (`ownStep`), adding
 * the step at `index` (with the value) when the photo has none: a slider
 * that adds its tool on the first move, the selection as it was. Adding and
 * moving share a key, so one drag is one undo.
 */
export function setToolProp(
  photo: PhotoDocument,
  {
    toolId,
    path,
    value,
    index,
    others,
  }: {
    toolId: string;
    path: string;
    value: unknown;
    index: number;
    others: string[];
  },
): Edit<string> | null {
  const key = `tool-prop:${toolId}:${path}`;
  const found = ownStep(photo, toolId);
  if (found) {
    const set = editStepProp(photo, found.id, path, value);
    return set && { ...set, key, result: found.id };
  }
  const added = insertStep(photo, { toolId, index, others });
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
): Edit | null {
  const step = photo.steps.find((s) => s.id === stepId);
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool || !edits.length) return null;
  return {
    label: `${tool.name} settings`,
    steps: photo.steps.map((s) => {
      if (s.id !== stepId) return s;
      let next = s;
      for (const [path, value] of edits) {
        next = { ...next, ...editRequest(tool, next, path, value) };
      }
      return next;
    }),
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
      at = landing(steps, at, to > from);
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
    at = landing(steps, at, to > from);
  }
  steps.splice(at, 0, moved);
  return { label, steps, selection: photo.selection, result: undefined };
}

/** Removes the step at `index`. The selection moves to the step before it. */
export function removeStep(photo: PhotoDocument, index: number): Edit | null {
  const step = photo.steps[index];
  if (!step) return null;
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

/**
 * Removes the photo's own steps of these tools at once (one undo), reset
 * together; a look's or a layer's are left. The selection goes to the photo
 * when it was on one.
 */
export function removeTools(
  photo: PhotoDocument,
  toolIds: readonly string[],
  label = 'Reset',
): Edit | null {
  const steps = photo.steps.filter(
    (step) => step.groupId || !toolIds.includes(step.toolId),
  );
  if (steps.length === photo.steps.length) return null;
  const wasSelected =
    photo.selection.kind === 'step' &&
    !steps.some(
      (step) =>
        photo.selection.kind === 'step' && step.id === photo.selection.stepId,
    );
  return {
    label,
    steps,
    selection: wasSelected ? { kind: 'source' } : photo.selection,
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
