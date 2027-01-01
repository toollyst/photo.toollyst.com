import type { Zone } from '@photo/engine-tools';

import type { PhotoDocument, Step, StepGroup } from './document';
import { keptIndex, keptOf, setIndex } from './document-index';
import { isThingStep } from './layers/thing-step';
import { isGrayedOut } from './photo/own-steps';
import { photoSideRank, placedCanvas } from './photo/photo-side';
import { stepZone } from './zone';

export { stepZone } from './zone';

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The tool of a board's own step, which holds its opacity, blend and mask. */
export const BOARD_TOOL = 'layer:board';

/** The path layer's tool: what outlines become (Convert to path and the like). */
export const PATH_TOOL = 'layer:path';

/** The shape layer's tool. */
export const SHAPE_TOOL = 'layer:shape';
export const TEXT_TOOL = 'layer:text';

/** Camera RAW's tool: the photo developed from its camera data, under everything. */
export const RAW_TOOL = 'layer:raw';

/** Where step `id` is in the photo's steps; −1 when it is not there. */
export const stepIndex = (photo: Pick<PhotoDocument, 'steps'>, id: string) => {
  const index = keptIndex(photo.steps);
  return index
    ? (index.at.get(id) ?? -1)
    : photo.steps.findIndex((step) => step.id === id);
};

/** Step `id`, when it is there. */
export const stepOf = (
  photo: Pick<PhotoDocument, 'steps'>,
  id: string,
): Step | undefined => photo.steps[stepIndex(photo, id)];

/**
 * What Layers counts as layers: the stack's steps, without canvas and export
 * steps (the Output's) or the layers' own settings steps.
 */
export function layerCount(photo: Steps): { shown: number; all: number } {
  const layers = photo.steps.filter(
    (step) => stepZone(step) === 'layer' && step.toolId !== BOARD_TOOL,
  );
  return {
    shown: layers.filter((step) => isStepOn(photo, step)).length,
    all: layers.length,
  };
}

const ZONE_ORDER: Record<Zone, number> = { canvas: 0, layer: 1, export: 2 };

/**
 * Steps in zone order, canvas first and export last, each zone keeping its
 * own order, Camera RAW before all and what is on the photo's side after
 * it (`photo-side.ts`): they draw the picture a turn or a crop starts
 * from. A group's steps in one zone stay next to each other.
 */
export const inZoneOrder = <T extends Pick<Step, 'toolId' | 'photoSide'>>(
  steps: T[],
): T[] =>
  steps
    .map((step, index) => ({
      step,
      index,
      zone: photoSideRank(step) || ZONE_ORDER[stepZone(step)],
    }))
    .sort((a, b) => a.zone - b.zone || a.index - b.index)
    .map(({ step }) => step);

/**
 * The same, with the perspective crop, the turn and the crop that weren't
 * among `before` at their place in the order (`placedCanvas`).
 */
export function inPhotoOrder(steps: Step[], before: readonly Step[]): Step[] {
  const ordered = inZoneOrder(steps);
  const end = zoneSpans({ steps: ordered }).canvas[1];
  const had = new Set(before.map(({ id }) => id));
  return [
    ...placedCanvas(ordered.slice(0, end), ({ id }) => had.has(id)),
    ...ordered.slice(end),
  ];
}

/** Index range `[start, end)` of each zone in the photo's steps. */
export function zoneSpans(
  photo: Pick<PhotoDocument, 'steps'>,
): Record<Zone, [number, number]> {
  const index = keptIndex(photo.steps);
  if (index) return index.zones;
  const zones = photo.steps.map(stepZone);
  const canvas = zones.findIndex((zone) => zone !== 'canvas');
  const layersEnd = zones.indexOf('export');
  const count = zones.length;
  const start = canvas < 0 ? count : canvas;
  const end = layersEnd < 0 ? count : layersEnd;
  return { canvas: [0, start], layer: [start, end], export: [end, count] };
}

/* Layers in layers */

/**
 * The board a board is on (a layer in a layer, as Photoshop's groups in
 * groups and Illustrator's sublayers), when that board is there.
 */
export function parentOf(
  groups: PhotoDocument['groups'],
  groupId: string | undefined,
): string | undefined {
  const parent = groupId ? groups[groupId]?.parent : undefined;
  return parent && parent !== groupId && groups[parent]?.board
    ? parent
    : undefined;
}

/**
 * A group and the boards it is on, innermost first: `groupId`, its parent,
 * its parent's parent … Empty for none; a loop ends where it closes.
 */
export function groupChain(
  groups: PhotoDocument['groups'],
  groupId: string | undefined,
): string[] {
  const chain: string[] = [];
  let id = groupId && groups[groupId] ? groupId : undefined;
  while (id && !chain.includes(id)) {
    chain.push(id);
    id = parentOf(groups, id);
  }
  return chain;
}

/** Whether a step is in group `groupId`: on it, or on a layer inside it. */
export const inGroup = (
  photo: Pick<PhotoDocument, 'groups'>,
  step: Pick<Step, 'groupId'> | undefined,
  groupId: string,
): boolean =>
  !!step?.groupId &&
  (step.groupId === groupId ||
    groupChain(photo.groups, step.groupId).includes(groupId));

/** Whether group `inner` is `outer`, or on a layer inside it. */
export const groupWithin = (
  photo: Pick<PhotoDocument, 'groups'>,
  inner: string,
  outer: string,
): boolean =>
  inner === outer || groupChain(photo.groups, inner).includes(outer);

/** How many layers a group is inside: 0 for one at the top. */
export const groupDepth = (
  photo: Pick<PhotoDocument, 'groups'>,
  groupId: string,
): number => Math.max(0, groupChain(photo.groups, groupId).length - 1);

/**
 * The boards a step is drawn on, outermost first. `below` keeps only the
 * boards inside that one, as when that board is drawn alone.
 */
export function boardPath(
  photo: Pick<PhotoDocument, 'groups'>,
  step: Pick<Step, 'groupId'>,
  below?: string,
): string[] {
  const chain = groupChain(photo.groups, step.groupId)
    .filter((id) => photo.groups[id]?.board)
    .reverse();
  const cut = below ? chain.indexOf(below) : -1;
  return cut >= 0 ? chain.slice(cut + 1) : chain;
}

/**
 * The layer a step sits in as seen from `within` (a board; the stack when
 * none): the group right inside `within` that holds it, or none when the
 * step sits on `within` itself.
 */
export function rowKey(
  photo: Pick<PhotoDocument, 'groups'>,
  step: Pick<Step, 'groupId'>,
  within?: string,
): string | undefined {
  if (step.groupId === within) return undefined;
  const chain = groupChain(photo.groups, step.groupId);
  const at = within ? chain.indexOf(within) : -1;
  return at > 0 ? chain[at - 1] : chain.at(-1);
}

/** A board's own step: the first on it, holding its opacity, blend and mask. */
export const ownStepOf = (
  photo: Pick<PhotoDocument, 'steps'>,
  groupId: string,
): Step | undefined => {
  const index = keptIndex(photo.steps);
  return index
    ? index.own.get(groupId)
    : photo.steps.find(
        (step) => step.groupId === groupId && step.toolId === BOARD_TOOL,
      );
};

/**
 * The layer a step or a layer is in: the board a step is on, or the board
 * a layer (`groupId`) is on. None at the top of the stack.
 */
export function levelOf(
  photo: Pick<PhotoDocument, 'groups'>,
  target: { step: Pick<Step, 'groupId' | 'toolId'> } | { groupId: string },
): string | undefined {
  if ('groupId' in target) return parentOf(photo.groups, target.groupId);
  const { step } = target;
  // A layer's own step stands for the layer.
  if (step.toolId === BOARD_TOOL) return parentOf(photo.groups, step.groupId);
  return step.groupId && photo.groups[step.groupId]?.board
    ? step.groupId
    : undefined;
}

/** A row in the Layers list: one step, or a group of adjacent steps. */
export type StepRow =
  | { kind: 'step'; index: number; step: Step }
  | { kind: 'group'; group: StepGroup; start: number; end: number };

/**
 * Rows for steps `from` to `to` (exclusive); the whole list by default.
 * Inside a group (`within`), each step on it is a row, and each layer
 * inside it one row.
 */
export function stepRows(
  photo: Steps,
  from = 0,
  to = photo.steps.length,
  within?: string,
): StepRow[] {
  const keyOf = (step: Step) => rowKey(photo, step, within);
  const rows: StepRow[] = [];
  for (let i = from; i < to; i++) {
    const step = photo.steps[i];
    const key = keyOf(step);
    const group = key ? photo.groups[key] : undefined;
    if (!group) {
      rows.push({ kind: 'step', index: i, step });
      continue;
    }
    let end = i;
    while (end + 1 < to && keyOf(photo.steps[end + 1]) === group.id) end++;
    rows.push({ kind: 'group', group, start: i, end });
    i = end;
  }
  return rows;
}

/**
 * First and last step index of a group, the layers inside it with it, or
 * null when it has none.
 */
export function groupSpan(
  photo: Steps,
  groupId: string,
): { start: number; end: number } | null {
  const index = keptOf(photo);
  if (index) return index.spans.get(groupId) ?? null;
  const start = photo.steps.findIndex((step) => inGroup(photo, step, groupId));
  if (start < 0) return null;
  let end = start;
  while (inGroup(photo, photo.steps[end + 1], groupId)) end++;
  return { start, end };
}

/** The steps of a group, the layers inside it with it, in order. */
export const groupSteps = (photo: Steps, groupId: string): Step[] => {
  const index = keptOf(photo);
  if (index) {
    const span = index.spans.get(groupId);
    return span ? photo.steps.slice(span.start, span.end + 1) : [];
  }
  return photo.steps.filter((step) => inGroup(photo, step, groupId));
};

/** The board (layer) group a step is on, if any: the innermost. */
export const boardOf = (
  photo: Pick<PhotoDocument, 'groups'>,
  step: Step | undefined,
) =>
  step?.groupId && photo.groups[step.groupId]?.board
    ? photo.groups[step.groupId]
    : undefined;

/** The board a selection is in: the board itself or a step on it. */
export function selectedBoard(photo: PhotoDocument): StepGroup | undefined {
  const { selection } = photo;
  if (selection.kind === 'group') {
    const group = photo.groups[selection.groupId];
    return group?.board ? group : undefined;
  }
  if (selection.kind !== 'step') return undefined;
  return boardOf(
    photo,
    photo.steps.find((step) => step.id === selection.stepId),
  );
}

/**
 * The only thing on a layer, if it holds just one: alone, or with nothing
 * but corrections of it (an adjustment put on that layer alone, a blur on a
 * layer of its own in it).
 */
export function onlyThingOn(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  groupId: string,
): Step | undefined {
  const index = photo.groups[groupId]?.board && keptOf(photo);
  if (index) return index.alone.get(groupId);
  const inside = Object.values(photo.groups).filter(
    (group) => group.parent === groupId,
  );
  const on = photo.steps.filter(
    (step) => step.groupId === groupId && step.toolId !== BOARD_TOOL,
  );
  if (on.length === 1 && !inside.length) return on[0];
  const group = photo.groups[groupId];
  if (group?.adjusts || group?.passThrough) return undefined;
  if (!inside.every((each) => each.adjusts)) return undefined;
  const things = on.filter(isThingStep);
  return things.length === 1 ? things[0] : undefined;
}

/** The things `ids` name: a layer that holds a single thing (by its own step or its group) is that thing. */
export const onlyThings = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  ids: readonly string[],
): string[] =>
  ids.map((id) => {
    const step = stepOf(photo, id);
    const layer = step?.toolId === BOARD_TOOL ? step.groupId : id;
    const thing = layer && photo.groups[layer] && onlyThingOn(photo, layer);
    return thing ? thing.id : id;
  });

const alone = new WeakMap<
  readonly Step[],
  { groups: PhotoDocument['groups']; found: ReadonlyMap<string, string> }
>();

/**
 * Every only thing on a layer (`onlyThingOn`) with that layer's id, in one
 * pass, kept for as long as the steps are.
 */
export function aloneThings({
  steps,
  groups,
}: Pick<PhotoDocument, 'steps' | 'groups'>): ReadonlyMap<string, string> {
  const before = alone.get(steps);
  if (before?.groups === groups) return before.found;
  const index = keptOf({ steps, groups });
  if (index) {
    const found = new Map(
      Array.from(index.alone, ([id, { id: only }]) => [only, id]),
    );
    alone.set(steps, { groups, found });
    return found;
  }
  type On = { steps: number; thing?: Step; things: number; first?: Step };
  const on = new Map<string, On>();
  const inside = new Map<string, { any: boolean; others: boolean }>();
  for (const { parent, adjusts } of Object.values(groups)) {
    if (!parent) continue;
    const was = inside.get(parent);
    inside.set(parent, { any: true, others: !!was?.others || !adjusts });
  }
  for (const step of steps) {
    if (!step.groupId || step.toolId === BOARD_TOOL) continue;
    const has = on.get(step.groupId) ?? { steps: 0, things: 0 };
    has.steps++;
    has.first ??= step;
    if (isThingStep(step)) {
      has.things++;
      has.thing ??= step;
    }
    on.set(step.groupId, has);
  }
  const found = new Map<string, string>();
  for (const [id, has] of on) {
    const group = groups[id];
    if (!group?.board) continue;
    const { any = false, others = false } = inside.get(id) ?? {};
    const only =
      has.steps === 1 && !any
        ? has.first
        : !group.adjusts && !group.passThrough && !others && has.things === 1
          ? has.thing
          : undefined;
    if (only) found.set(only.id, id);
  }
  alone.set(steps, { groups, found });
  return found;
}

/**
 * Keeps what the readers here ask of a document again and again, for one that
 * is shown: from then on neither its steps nor its groups may be changed in
 * place.
 */
export function keepIndex(photo: Pick<PhotoDocument, 'steps' | 'groups'>) {
  const { steps, groups } = photo;
  if (keptOf(photo)) return;
  const at = new Map<string, number>();
  const own = new Map<string, Step>();
  const spans = new Map<string, { start: number; end: number }>();
  const chains = new Map<string, string[]>();
  for (const [i, step] of steps.entries()) {
    const { id, groupId } = step;
    if (!at.has(id)) at.set(id, i);
    if (!groupId) continue;
    if (step.toolId === BOARD_TOOL && !own.has(groupId)) own.set(groupId, step);
    let chain = chains.get(groupId);
    if (!chain) {
      chain = groupChain(groups, groupId);
      if (!chain.length) chain = [groupId];
      chains.set(groupId, chain);
    }
    for (const each of chain) {
      const span = spans.get(each);
      if (!span) spans.set(each, { start: i, end: i });
      else if (span.end === i - 1) span.end = i;
      // A group in two places is read the long way.
      else return;
    }
  }
  const alone = new Map<string, Step>();
  for (const [id, groupId] of aloneThings(photo)) {
    alone.set(groupId, steps[at.get(id) ?? -1]);
  }
  setIndex(steps, { groups, zones: zoneSpans(photo), at, own, spans, alone });
}

/**
 * The layer an id stands for in the list: a layer's own step, and the only
 * thing on one, are that layer.
 */
export function listedAs(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
): string {
  const of = aloneThings(photo).get(id);
  if (of) return of;
  const own = photo.groups[id]
    ? undefined
    : photo.steps.find((step) => step.id === id && step.toolId === BOARD_TOOL);
  return own?.groupId && photo.groups[own.groupId]?.board ? own.groupId : id;
}

/** The corrections of the only thing on a layer (`onlyThingOn`), in their order: a step, or a layer in it by its own step. */
export function correctionsOn(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  groupId: string,
): Step[] {
  const thing = onlyThingOn(photo, groupId);
  if (!thing) return [];
  return photo.steps.filter(
    (step) =>
      step !== thing &&
      ((step.groupId === groupId && step.toolId !== BOARD_TOOL) ||
        (step.toolId === BOARD_TOOL &&
          !!step.groupId &&
          photo.groups[step.groupId]?.parent === groupId)),
  );
}

/** The layer a thing and its corrections are, when it is the only thing on it and has some: they are taken away, copied and moved up and down with it. */
export const correctedAs = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  { id, groupId }: Pick<Step, 'id' | 'groupId'>,
): string | null =>
  groupId &&
  onlyThingOn(photo, groupId)?.id === id &&
  correctionsOn(photo, groupId).length > 0
    ? groupId
    : null;

/**
 * What is selected, as people see it: a step (a text, a shape, an effect…),
 * `null` for the photo itself, `undefined` for nothing. A layer with one
 * thing on it is that thing.
 */
export function selectedThing(photo: PhotoDocument): Step | null | undefined {
  const { selection } = photo;
  if (selection.kind === 'source') return null;
  if (selection.kind === 'output') return undefined;
  const step =
    selection.kind === 'group'
      ? photo.groups[selection.groupId]?.board
        ? ownStepOf(photo, selection.groupId)
        : undefined
      : photo.steps.find((each) => each.id === selection.stepId);
  return step?.toolId === BOARD_TOOL && step.groupId
    ? (onlyThingOn(photo, step.groupId) ?? step)
    : step;
}

/**
 * Each board's own step first in its group, wherever a drag put it: the
 * worker reads the board's settings from its first step. Outer boards go
 * first, so a board inside one starts after the outer one's own step.
 */
export function boardsFirst(
  steps: Step[],
  groups: Record<string, StepGroup>,
): Step[] {
  // Each board's own step (its first, when it has several) goes where the
  // first thing on the board, or on a board inside it, is: one pass, so a
  // document of thousands of layers settles in time linear in its steps.
  const own = new Map<string, Step>();
  for (const step of steps) {
    const id = step.groupId;
    if (step.toolId === BOARD_TOOL && id && groups[id]?.board && !own.has(id)) {
      own.set(id, step);
    }
  }
  if (!own.size) return [...steps];
  const started = new Set<string>();
  const moved = new Set<Step>();
  const out: Step[] = [];
  for (const step of steps) {
    // Already put where its board starts.
    if (moved.has(step)) continue;
    if (step.groupId && groups[step.groupId]) {
      // The boards it is on, outermost first, each started by its own step.
      const chain = groupChain(groups, step.groupId);
      for (let i = chain.length - 1; i >= 0; i--) {
        const id = chain[i];
        if (started.has(id) || !groups[id]?.board) continue;
        started.add(id);
        const first = own.get(id);
        if (first && first !== step) {
          out.push(first);
          moved.add(first);
        }
      }
    }
    out.push(step);
  }
  return out;
}

/**
 * The steps with each layer's steps (the layers inside it's with them)
 * next to each other, where the first of them is: what an edit that moved
 * a step across layers leaves in order. Order is kept otherwise.
 */
export function boardsTogether(
  steps: Step[],
  groups: Record<string, StepGroup>,
): Step[] {
  type Node = { step?: Step; kids: Node[] };
  const root: Node = { kids: [] };
  const nodes = new Map<string, Node>();
  const nodeOf = (id: string): Node => {
    const known = nodes.get(id);
    if (known) return known;
    const node: Node = { kids: [] };
    nodes.set(id, node);
    // The chain stops at a loop, so this ends.
    const chain = groupChain(groups, id);
    const parent = chain[1];
    (parent ? nodeOf(parent) : root).kids.push(node);
    return node;
  };
  for (const step of steps) {
    const id = step.groupId && groups[step.groupId] ? step.groupId : undefined;
    (id ? nodeOf(id) : root).kids.push({ step, kids: [] });
  }
  const out: Step[] = [];
  const flatten = (node: Node) => {
    if (node.step) out.push(node.step);
    const { kids } = node;
    // What works on a layer as it shows is over all that is on it.
    const last = node === root ? [] : kids.filter((kid) => kid.step?.onShown);
    for (const kid of kids)
      if (!kid.step?.onShown || node === root) flatten(kid);
    for (const kid of last) flatten(kid);
  };
  flatten(root);
  return out;
}

/**
 * The groups with every `parent` naming a board that is there, without
 * loops: a layer whose parent went is on the one that parent was on.
 */
export function cleanParents(
  groups: Record<string, StepGroup>,
): Record<string, StepGroup> {
  let changed = false;
  const out: Record<string, StepGroup> = {};
  for (const [id, group] of Object.entries(groups)) {
    if (group.parent === undefined) {
      out[id] = group;
      continue;
    }
    const chain = groupChain(groups, id);
    const parent = chain[1];
    // A loop: the chain comes back round to a layer in it.
    const loops = !!parent && parentOf(groups, chain.at(-1)) !== undefined;
    if (parent === group.parent && !loops) {
      out[id] = group;
      continue;
    }
    changed = true;
    const { parent: _gone, ...rest } = group;
    out[id] = parent && !loops ? { ...rest, parent } : rest;
  }
  return changed ? out : groups;
}

/** Locked on its own, or in a locked layer (or a layer that one is in): it stays put on the canvas. */
export function isStepLocked(
  photo: Pick<PhotoDocument, 'groups'>,
  step: Step | undefined,
): boolean {
  if (!step) return false;
  if (step.locked) return true;
  return groupChain(photo.groups, step.groupId).some(
    (id) => photo.groups[id]?.locked,
  );
}

/**
 * A step runs only when it, its group and every layer that group is in are
 * on. `below` counts only the layers inside that one, as when it is drawn
 * alone. With the photo's `steps`, the photo's own colors over its Black &
 * white don't run either (`isGrayedOut`).
 */
export function isStepOn(
  photo: Pick<PhotoDocument, 'groups'> & Partial<Pick<PhotoDocument, 'steps'>>,
  step: Step,
  below?: string,
): boolean {
  if (!step.enabled) return false;
  if (!step.groupId) {
    return !(
      photo.steps &&
      isGrayedOut({ steps: photo.steps, groups: photo.groups }, step)
    );
  }
  if (!photo.groups[step.groupId]) return true;
  for (const id of groupChain(photo.groups, step.groupId)) {
    if (id === below) break;
    if (photo.groups[id]?.enabled === false) return false;
  }
  return true;
}

/** Where a new step goes: right after the selected step, else at the end. */
export function insertionIndex(photo: PhotoDocument): number {
  const { selection } = photo;
  if (selection.kind === 'source') return 0;
  if (selection.kind === 'group') {
    const span = groupSpan(photo, selection.groupId);
    if (span) return span.end + 1;
  }
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    if (index >= 0) return index + 1;
  }
  return photo.steps.length;
}
