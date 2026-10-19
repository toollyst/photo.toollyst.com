import {
  editRequest,
  type FormValues,
  type Knobs,
  type PresetStep,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Selection, Step, StepGroup } from './document';
import { type Edit, landing, photoFields, toolName, toolSteps } from './edit';
import {
  BOARD_TOOL,
  groupSpan,
  inGroup,
  insertionIndex,
  outerGroupId,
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

/** The group a new step's tool makes for itself and its companions. */
const toolGroup = (id: string, tool: { id: string; name: string }) => ({
  id,
  enabled: true,
  name: tool.name,
  toolId: tool.id,
});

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
    !host?.board &&
    !host?.toolId
      ? crypto.randomUUID()
      : undefined;
  if (wrap && board) {
    const own = toolSteps(board, undefined, undefined, others, wrap);
    steps.splice(at - 1, 1, ...own, { ...previous, groupId: wrap });
    const added = toolSteps(tool, values, undefined, others, wrap);
    steps.splice(at + own.length, 0, ...added);
    return {
      label,
      steps,
      selection: { kind: 'step', stepId: added[0].id },
      groups: {
        ...photo.groups,
        [wrap]: {
          id: wrap,
          enabled: true,
          name: getTool(previous.toolId)?.name ?? tool.name,
          board: true,
          adjusts: true,
          ...(host ? { parentId: host.id } : {}),
        },
      },
      result: added[0].id,
    };
  }
  // A tool with companions comes as a group of its own, named for it.
  const own = !joined && tool.companions ? crypto.randomUUID() : undefined;
  const added = toolSteps(tool, values, undefined, others, joined ?? own);
  steps.splice(at, 0, ...added);
  return {
    label,
    steps,
    selection: { kind: 'step', stepId: added[0].id },
    ...(own
      ? { groups: { ...photo.groups, [own]: toolGroup(own, tool) } }
      : {}),
    result: added[0].id,
  };
}

/**
 * Adds a tool at the end of a photo just opened, e.g. from a tool page: in
 * the group given (a one-step Quick recipe), or in a group of its own when it
 * has companions. A Quick group leaves the output selected.
 */
export function appendTool(
  photo: PhotoDocument,
  {
    toolId,
    values,
    knobs,
    group: given,
    others,
  }: {
    toolId: string;
    values?: FormValues;
    knobs?: Knobs;
    group?: Pick<StepGroup, 'name' | 'presetId' | 'quick'>;
    others: string[];
  },
): Edit | null {
  const tool = getTool(toolId);
  if (!tool) return null;
  const group: StepGroup | undefined = given
    ? { id: crypto.randomUUID(), enabled: true, ...given }
    : tool.companions
      ? toolGroup(crypto.randomUUID(), tool)
      : undefined;
  const steps = toolSteps(tool, values, knobs, others, group?.id);
  return {
    label: `Add ${tool.name}`,
    steps: [...photo.steps, ...steps],
    ...(group ? { groups: { ...photo.groups, [group.id]: group } } : {}),
    // A Quick recipe shows its result, like one picked in Quick.
    selection: group?.quick
      ? { kind: 'output' }
      : { kind: 'step', stepId: steps[0].id },
    result: undefined,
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
  const at = span
    ? span.end + 1
    : landing(steps, insertionIndex(photo), true, photo.groups);
  const added = [
    ...toolSteps(board, values, undefined, others, groupId),
    ...contents.flatMap(({ toolId, values }) => {
      const tool = getTool(toolId);
      return tool ? toolSteps(tool, values, undefined, others, groupId) : [];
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
 * Adds several steps at once, e.g. a preset, after the selected step (or at
 * the end). Unknown tools are skipped. A Quick group (`group.quick`) replaces
 * the photo's last one, in its place, or goes last, and leaves the output
 * selected. `under` puts them first instead, right on the photo under every
 * layer (a look worn under the photo's text); a Quick group already there
 * keeps its place.
 */
export function applySteps(
  photo: PhotoDocument,
  {
    steps: list,
    label,
    group,
    others,
    under = false,
  }: {
    steps: PresetStep[];
    label: string;
    group?: Pick<StepGroup, 'name' | 'presetId' | 'quick' | 'strength'>;
    others: string[];
    under?: boolean;
  },
): Edit | null {
  const groupId = group ? crypto.randomUUID() : undefined;
  // Layers (boards) the steps name, inside the recipe's group.
  const boards = new Map<string, string>();
  const added: Step[] = list.flatMap(({ toolId, values, knobs, board }) => {
    const tool = getTool(toolId);
    if (!tool) return [];
    let target: string | undefined = groupId;
    if (board) {
      target = boards.get(board) ?? crypto.randomUUID();
      boards.set(board, target);
    }
    return toolSteps(tool, values, knobs, others, target);
  });
  if (!added.length) return null;
  // Every layer has its own step first, holding its settings.
  const own = getTool(BOARD_TOOL);
  for (const id of boards.values()) {
    const first = added.findIndex((step) => step.groupId === id);
    if (own && added[first]?.toolId !== BOARD_TOOL) {
      added.splice(
        first,
        0,
        ...toolSteps(own, undefined, undefined, others, id),
      );
    }
  }
  const boardGroups: Record<string, StepGroup> = Object.fromEntries(
    [...boards].map(([name, id]) => [
      id,
      {
        id,
        name,
        enabled: true,
        board: true,
        ...(groupId ? { parentId: groupId } : {}),
      },
    ]),
  );
  const steps = [...photo.steps];
  // A Quick group takes the place of the one before it, or goes last.
  const quick = group?.quick
    ? Object.values(photo.groups).find((g) => g.quick)
    : undefined;
  let at = under
    ? 0
    : landing(steps, insertionIndex(photo), true, photo.groups);
  let kept = steps;
  if (group?.quick) {
    // Its layers may sit apart from its canvas and export steps.
    // With the layers on it.
    const member = (s: Step) => !!quick && inGroup(photo.groups, s, quick.id);
    const first = steps.findIndex((s) => member(s) && stepZone(s) === 'layer');
    kept = steps.filter((s) => !member(s));
    at =
      first >= 0
        ? first - steps.slice(0, first).filter(member).length
        : under
          ? 0
          : kept.length;
  }
  kept.splice(at, 0, ...added);
  if (!groupId || !group) {
    return {
      label,
      steps: kept,
      groups: { ...photo.groups, ...boardGroups },
      selection: { kind: 'output' },
      result: undefined,
    };
  }
  return {
    label,
    steps: kept,
    groups: {
      ...photo.groups,
      ...boardGroups,
      [groupId]: { id: groupId, enabled: true, ...group },
    },
    selection: group.quick ? { kind: 'output' } : { kind: 'group', groupId },
    result: undefined,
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
  // The groups holding those groups too, e.g. the recipe of a layer.
  for (const oldGroup of [...groupIds.keys()]) {
    const parent = from.groups[oldGroup]?.parentId;
    if (parent && !groupIds.has(parent)) {
      groupIds.set(parent, crypto.randomUUID());
    }
  }
  const groups = Object.fromEntries(
    [...groupIds].map(([oldGroup, id]) => {
      const group = { ...from.groups[oldGroup], id };
      if (group.parentId) group.parentId = groupIds.get(group.parentId);
      return [id, group];
    }),
  );
  return {
    label: `Copy steps from ${name}`,
    steps,
    groups,
    selection: { kind: 'output' },
    result: undefined,
  };
}

/** How much of its look a group gives, 0–100, e.g. Quick's Strength. */
export function setGroupStrength(
  photo: PhotoDocument,
  groupId: string,
  strength: number,
): Edit | null {
  const group = photo.groups[groupId];
  if (!group) return null;
  const value = Math.max(0, Math.min(100, Math.round(strength)));
  return {
    label: `${group.name} strength`,
    steps: photo.steps,
    selection: photo.selection,
    groups: { ...photo.groups, [groupId]: { ...group, strength: value } },
    key: `strength:${groupId}`,
    live: true,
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
  // Inside a recipe when they all were.
  const parents = new Set(
    photo.steps
      .filter((step) => picked.has(step.id))
      .map((step) => outerGroupId(photo.groups, step)),
  );
  const [parentId] = parents.size === 1 ? [...parents] : [undefined];
  const moving = photo.steps.filter((step) => picked.has(step.id));
  const last = photo.steps.findLastIndex((step) => picked.has(step.id));
  const own = toolSteps(board, undefined, undefined, [], groupId);
  const steps = photo.steps.flatMap((step, index) => {
    if (index === last) {
      return [...own, ...moving.map((s) => ({ ...s, groupId }))];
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
        ...(parentId && parentId !== groupId ? { parentId } : {}),
      },
    },
    selection: { kind: 'step', stepId: own[0].id },
    result: undefined,
  };
}

/**
 * Gives a photo (`to`) a copy of another's group as it is now, its layers
 * and settings included. A Quick group replaces that photo's own.
 */
export function cloneGroup(
  from: PhotoDocument,
  groupId: string,
  to: PhotoDocument,
): Edit | null {
  const group = from.groups[groupId];
  if (!group) return null;
  const ids = new Map<string, string>([[groupId, crypto.randomUUID()]]);
  for (const inner of Object.values(from.groups)) {
    if (inner.parentId === groupId) ids.set(inner.id, crypto.randomUUID());
  }
  const copies: Step[] = from.steps
    .filter((step) => inGroup(from.groups, step, groupId))
    .map((step) => ({
      ...structuredClone(step),
      id: crypto.randomUUID(),
      groupId: ids.get(step.groupId ?? ''),
    }));
  const groups: Record<string, StepGroup> = {};
  for (const [oldId, id] of ids) {
    const source = from.groups[oldId];
    groups[id] = {
      ...source,
      id,
      ...(source.parentId ? { parentId: ids.get(source.parentId) } : {}),
    };
  }
  const quick = group.quick
    ? Object.values(to.groups).find((g) => g.quick)
    : undefined;
  const steps = to.steps.filter(
    (step) => !quick || !inGroup(to.groups, step, quick.id),
  );
  return {
    label: `Apply ${group.name}`,
    steps: [...steps, ...copies],
    groups: { ...to.groups, ...groups },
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
  // New ids for the group and any layers inside it.
  const ids = new Map<string, string>([[group.id, crypto.randomUUID()]]);
  for (const inner of Object.values(photo.groups)) {
    if (inner.parentId === group.id) ids.set(inner.id, crypto.randomUUID());
  }
  const members = photo.steps.filter((s) => inGroup(photo.groups, s, group.id));
  const copies = members.map((s) => fresh(s, ids.get(s.groupId ?? '')));
  const last = photo.steps.findLastIndex((s) =>
    inGroup(photo.groups, s, group.id),
  );
  const steps = [...photo.steps];
  steps.splice(last + 1, 0, ...copies);
  const groups = { ...photo.groups };
  for (const [oldId, id] of ids) {
    const source = photo.groups[oldId];
    groups[id] = {
      ...source,
      id,
      name: oldId === group.id ? `${source.name} copy` : source.name,
      ...(source.parentId
        ? { parentId: ids.get(source.parentId) ?? source.parentId }
        : {}),
    };
  }
  const own = copies.find((s) => s.toolId === BOARD_TOOL);
  return {
    label: `Duplicate ${group.name}`,
    steps,
    groups,
    selection:
      group.board && own
        ? { kind: 'step', stepId: own.id }
        : { kind: 'group', groupId: ids.get(group.id) as string },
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
    steps: photo.steps.filter((step) => !inGroup(photo.groups, step, groupId)),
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
  if (group.board) {
    const items = photo.steps.filter(
      (step) => step.groupId === groupId && step.toolId !== BOARD_TOOL,
    );
    return {
      label,
      steps: photo.steps.flatMap((step): Step[] => {
        if (step.groupId !== groupId) return [step];
        if (step.toolId === BOARD_TOOL) return [];
        const { groupId: _, ...rest } = step;
        return [group.parentId ? { ...rest, groupId: group.parentId } : rest];
      }),
      selection: items[0]
        ? { kind: 'step', stepId: items.at(-1)?.id ?? items[0].id }
        : { kind: 'output' },
      result: undefined,
    };
  }
  const first = photo.steps.find((step) => step.groupId === groupId);
  return {
    label,
    steps: photo.steps.map((step) => {
      if (step.groupId !== groupId) return step;
      const { groupId: _, ...rest } = step;
      return rest;
    }),
    // Its layers stay layers, no longer in it.
    groups: Object.fromEntries(
      Object.entries(photo.groups).map(([id, inner]) => {
        if (inner.parentId !== groupId) return [id, inner];
        const { parentId: _, ...rest } = inner;
        return [id, rest];
      }),
    ),
    selection:
      photo.selection.kind === 'group' && first
        ? { kind: 'step', stepId: first.id }
        : photo.selection,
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
  const block = photo.steps.filter((step) =>
    inGroup(photo.groups, step, groupId),
  );
  const rest = photo.steps.filter(
    (step) => !inGroup(photo.groups, step, groupId),
  );
  const down = at > span.end;
  const before = photo.steps
    .slice(0, at)
    .filter((step) => inGroup(photo.groups, step, groupId)).length;
  const target = landing(rest, at - before, down, photo.groups);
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

/** Sets the settings of a step pinned for Quick view; none unpins them all. */
export function setStepKnobs(
  photo: PhotoDocument,
  stepId: string,
  knobs: Knobs,
): Edit | null {
  const step = photo.steps.find((s) => s.id === stepId);
  if (!step) return null;
  return {
    label: `Pins on ${toolName(step.toolId)}`,
    steps: photo.steps.map((s) => {
      if (s.id !== stepId) return s;
      const { knobs: _old, ...rest } = s;
      return Object.keys(knobs).length ? { ...rest, knobs } : rest;
    }),
    selection: photo.selection,
    key: `knobs:${stepId}`,
    result: undefined,
  };
}

/**
 * Sets one layer prop (`<layerId>.<prop>`) of a step, from canvas handles or
 * the lab inspector. Quick edits of the same prop merge into one undo;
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
      at = landing(steps, at, to > from, photo.groups);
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
    at = landing(steps, at, to > from, photo.groups);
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
