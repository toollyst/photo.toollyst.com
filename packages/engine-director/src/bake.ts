import {
  type AreaJob,
  assetRefs,
  COMMON_PIXEL_PROPS,
  type FormValues,
  getLayerSpec,
  layerKindOf,
  MASK_PROPS,
  materialize,
  type Placement,
  type StepJob,
  stableStringify,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step, StepGroup } from './document';
import { type Edit, toolName, toolSteps } from './edit';
import { jobOf } from './jobs';
import { nextLayerName } from './layers';
import {
  BOARD_TOOL,
  boardOf,
  inGroup,
  outerGroupId,
  stepRows,
  stepZone,
  zoneSpans,
} from './read';

/*
 * Baking: layers drawn into pixels of their own (an asset), as Photoshop's
 * Merge Layers (⌘E), Rasterize and Stamp Visible (⌥⇧⌘E) do. Each bake is
 * two pure steps around the render worker: `bakePlan` says what to draw,
 * the worker draws it and the editor keeps the pixels as an asset, then
 * `bakeLayers` puts a Pixels layer (`layer:bitmap`) with that asset's id in
 * place of what was drawn. One undo takes it back; the asset stays.
 */

/** The tool of a layer of kept pixels, drawn from an asset. */
export const BITMAP_TOOL = 'layer:bitmap';

/**
 * What to bake. Ids are step ids (a layer's own step stands for the layer)
 * or group ids.
 */
export type Bake =
  /** Two or more into one, where the topmost was; one id merges it down. */
  | { kind: 'merge'; ids: string[] }
  /** Text, shapes or a whole layer into pixels, in its place. */
  | { kind: 'rasterize'; id: string }
  /** Everything visible into a new layer on top. */
  | { kind: 'stamp' };

/** What the render worker draws for a bake (see `renderEngine.bake`). */
export type BakePlan = {
  /** The steps below: their result is drawn on, or gives the size. */
  under: StepJob[];
  draw: StepJob[];
  /** Draw on a clear picture the size of `under`'s result. */
  clear: boolean;
  /** Keep only what is inside this area (a copy of an area selection). */
  area?: AreaJob;
};

/** The pixels a bake made: the asset, its box on the frame, and the plan drawn. */
export type Baked = {
  assetId: string;
  placement: Placement;
  plan: BakePlan;
};

/** Asset ids the steps draw, hidden ones too: what the document needs kept. */
export function stepAssets(steps: Step[]): string[] {
  const ids = new Set<string>();
  for (const step of steps) {
    const tool = getTool(step.toolId);
    if (!tool) continue;
    for (const id of assetRefs(materialize(tool, step))) ids.add(id);
  }
  return [...ids];
}

/** A layer as the Layers window shows it: a group's layer steps, or one step. */
type Unit =
  | { kind: 'group'; group: StepGroup; steps: Step[] }
  | { kind: 'step'; step: Step };

const unitSteps = (unit: Unit) =>
  unit.kind === 'group' ? unit.steps : [unit.step];

function groupUnit(photo: PhotoDocument, group: StepGroup): Unit | null {
  const steps = photo.steps.filter(
    (step) =>
      inGroup(photo.groups, step, group.id) && stepZone(step) === 'layer',
  );
  return steps.length ? { kind: 'group', group, steps } : null;
}

function unitOf(photo: PhotoDocument, id: string): Unit | null {
  const step = photo.steps.find((each) => each.id === id);
  if (step) {
    const board = boardOf(photo, step);
    if (step.toolId === BOARD_TOOL && board) return groupUnit(photo, board);
    return stepZone(step) === 'layer' ? { kind: 'step', step } : null;
  }
  const group = photo.groups[id];
  return group ? groupUnit(photo, group) : null;
}

/** Whether the first layer of a step draws on top (text, shapes, images…). */
function drawsOnTop(step: Step): boolean {
  const tool = getTool(step.toolId);
  if (!tool) return false;
  const [first] = materialize(tool, step);
  return !!first && getLayerSpec(first.kind)?.overlay === true;
}

/** Whether a layer draws something of its own, rather than changing what is under it. */
function draws(unit: Unit): boolean {
  if (unit.kind === 'step') return drawsOnTop(unit.step);
  if (unit.group.board) return !unit.group.adjusts;
  return unit.steps.some(drawsOnTop);
}

const indexOf = (photo: PhotoDocument, step: Step) =>
  photo.steps.findIndex((each) => each.id === step.id);

/** The layer right under one, in the Layers window: on its layer, or in the stack. */
function unitBelow(photo: PhotoDocument, unit: Unit): Unit | null {
  const first = unitSteps(unit)[0];
  const at = indexOf(photo, first);
  const board = unit.kind === 'step' ? boardOf(photo, unit.step) : undefined;
  if (board) {
    for (let i = at - 1; i >= 0; i--) {
      const step = photo.steps[i];
      if (step.groupId !== board.id) return null;
      if (step.toolId !== BOARD_TOOL) return { kind: 'step', step };
    }
    return null;
  }
  // Inside a recipe, the layer under it in the same recipe.
  const parent = containerOf(photo, unit);
  const [start] = zoneSpans(photo).layer;
  const row = stepRows(photo, start, at, parent).at(-1);
  if (!row) return null;
  const below = row.kind === 'step' ? row.step : photo.steps[row.start];
  if (parent && !inGroup(photo.groups, below, parent)) return null;
  return row.kind === 'step'
    ? { kind: 'step', step: row.step }
    : groupUnit(photo, row.group);
}

/** The layers a merge takes, bottom first; null when it can't. */
function mergeUnits(photo: PhotoDocument, ids: string[]): Unit[] | null {
  const found: Unit[] = [];
  for (const id of ids) {
    const unit = unitOf(photo, id);
    if (unit) found.push(unit);
  }
  // A layer also picked with what is on it is taken whole.
  const groups = new Set(
    found.flatMap((unit) => (unit.kind === 'group' ? [unit.group.id] : [])),
  );
  const seen = new Set<string>();
  const units = found.filter((unit) => {
    const key = unit.kind === 'group' ? unit.group.id : unit.step.id;
    if (seen.has(key)) return false;
    seen.add(key);
    if (unit.kind === 'group') {
      return !(unit.group.parentId && groups.has(unit.group.parentId));
    }
    return ![...groups].some((id) => inGroup(photo.groups, unit.step, id));
  });
  if (units.length === 1) {
    const below = unitBelow(photo, units[0]);
    if (!below) return null;
    units.unshift(below);
  }
  if (units.length < 2) return null;
  units.sort(
    (a, b) => indexOf(photo, unitSteps(a)[0]) - indexOf(photo, unitSteps(b)[0]),
  );
  // Merged onto an adjustment, the pixels would lose what it did below.
  return draws(units[0]) ? units : null;
}

/** The layer to rasterize; null when it holds no drawing of its own. */
function rasterizeUnit(photo: PhotoDocument, id: string): Unit | null {
  const unit = unitOf(photo, id);
  if (!unit || !draws(unit)) return null;
  if (unit.kind === 'group') {
    if (!unit.group.board) return null;
    if (unit.steps.every((step) => step.toolId === BOARD_TOOL)) return null;
  }
  if (unit.kind === 'step' && unit.step.toolId === BITMAP_TOOL) return null;
  return unit;
}

/** Keys of how a pixel layer mixes with what is under it. */
const MIX_KEYS = [
  ...Object.keys(COMMON_PIXEL_PROPS),
  ...Object.keys(MASK_PROPS),
];

/** A manual layer's step drawn as it is, at full strength, without its mask. */
function unmixed(step: Step): Step {
  return {
    ...step,
    enabled: true,
    values: {
      ...step.values,
      opacity: 100,
      blend: 'source-over',
      mask: 'none',
    },
  };
}

/** How a manual layer mixes, to keep on the pixels it becomes. */
function mixOf(step: Step): FormValues {
  if (!layerKindOf(step.toolId)) return {};
  return Object.fromEntries(
    MIX_KEYS.filter((key) => key in step.values).map((key) => [
      key,
      structuredClone(step.values[key]),
    ]),
  );
}

/** Groups with this one and the recipe it is in shown, so hidden layers still draw. */
function shown(photo: PhotoDocument, group: StepGroup | undefined) {
  if (!group) return photo.groups;
  const groups = { ...photo.groups, [group.id]: { ...group, enabled: true } };
  const parent = group.parentId ? photo.groups[group.parentId] : undefined;
  if (parent) groups[parent.id] = { ...parent, enabled: true };
  return groups;
}

/** A job drawn on its own, not as part of a board. */
const loose = ({ board: _board, boardFrom: _from, ...job }: StepJob) => job;

/** What a bake draws, as the render worker takes it; null when it can't be done. */
export function bakePlan(photo: PhotoDocument, bake: Bake): BakePlan | null {
  const under = (end: number) =>
    photo.steps.slice(0, end).map((step) => jobOf(photo, step));
  if (bake.kind === 'stamp') {
    const [, end] = zoneSpans(photo).layer;
    return { under: under(end), draw: [], clear: false };
  }
  if (bake.kind === 'merge') {
    const units = mergeUnits(photo, bake.ids);
    if (!units) return null;
    const first = unitSteps(units[0])[0];
    return {
      under: under(indexOf(photo, first)),
      // A layer goes as a layer; a thing taken off its layer goes alone.
      draw: units.flatMap((unit) =>
        unit.kind === 'group'
          ? unit.steps.map((step) => jobOf(photo, step))
          : [loose(jobOf(photo, unit.step))],
      ),
      clear: true,
    };
  }
  const unit = rasterizeUnit(photo, bake.id);
  if (!unit) return null;
  if (unit.kind === 'group') {
    const groups = shown(photo, unit.group);
    const contents = unit.steps.filter((step) => step.toolId !== BOARD_TOOL);
    return {
      under: under(indexOf(photo, unit.steps[0])),
      draw: contents.map((step) =>
        loose(jobOf({ steps: photo.steps, groups }, step)),
      ),
      clear: true,
    };
  }
  const { step } = unit;
  const group = step.groupId ? photo.groups[step.groupId] : undefined;
  const drawn = layerKindOf(step.toolId)
    ? unmixed(step)
    : { ...step, enabled: true };
  return {
    under: under(indexOf(photo, step)),
    draw: [
      loose(jobOf({ steps: photo.steps, groups: shown(photo, group) }, drawn)),
    ],
    clear: true,
  };
}

/** A Pixels step drawing the asset, in `groupId`. */
function bitmapStep(baked: Baked, groupId?: string, mix: FormValues = {}) {
  const tool = getTool(BITMAP_TOOL);
  if (!tool) return null;
  const [step] = toolSteps(
    tool,
    { ...mix, asset: baked.assetId, placement: baked.placement },
    undefined,
    [],
    groupId,
  );
  return step;
}

/** A group's or a step's name, as its row reads. */
function unitName(photo: PhotoDocument, unit: Unit): string {
  if (unit.kind === 'group') return unit.group.name;
  return boardOf(photo, unit.step)?.name ?? toolName(unit.step.toolId);
}

/** The recipe a layer sits in, if any. */
function containerOf(photo: PhotoDocument, unit: Unit): string | undefined {
  if (unit.kind === 'group') return unit.group.parentId;
  const board = boardOf(photo, unit.step);
  return board ? board.parentId : outerGroupId(photo.groups, unit.step);
}

/**
 * Replaces what a bake drew with a Pixels layer drawing `baked`: merged
 * layers become one layer where the topmost was, a rasterized one stays in
 * its place (keeping how it mixes), a stamp goes on top of the layers. Null
 * when the layers changed since the plan was drawn. The result is the Pixels
 * step's id.
 */
export function bakeLayers(
  photo: PhotoDocument,
  bake: Bake,
  baked: Baked,
): Edit<string> | null {
  const plan = bakePlan(photo, bake);
  if (!plan || stableStringify(plan) !== stableStringify(baked.plan)) {
    return null;
  }
  const board = getTool(BOARD_TOOL);
  if (!board) return null;
  /** A new layer holding the pixels, right after step `after` (−1: first). */
  const newLayer = (
    name: string,
    replaced: Set<string>,
    after: number,
    parentId?: string,
  ): Edit<string> | null => {
    const groupId = crypto.randomUUID();
    const pixels = bitmapStep(baked, groupId);
    if (!pixels) return null;
    const own = toolSteps(board, undefined, undefined, [], groupId);
    const steps = photo.steps.flatMap((step, index) => {
      const kept = replaced.has(step.id) ? [] : [step];
      return index === after ? [...kept, ...own, pixels] : kept;
    });
    if (after < 0) steps.unshift(...own, pixels);
    return {
      label: '',
      steps,
      groups: {
        ...photo.groups,
        [groupId]: {
          id: groupId,
          name,
          enabled: true,
          board: true,
          ...(parentId ? { parentId } : {}),
        },
      },
      selection: { kind: 'step', stepId: pixels.id },
      result: pixels.id,
    };
  };

  if (bake.kind === 'stamp') {
    const [, end] = zoneSpans(photo).layer;
    const made = newLayer(nextLayerName(photo), new Set(), end - 1);
    return made && { ...made, label: 'Stamp visible' };
  }

  if (bake.kind === 'merge') {
    const units = mergeUnits(photo, bake.ids);
    if (!units) return null;
    const steps = units.flatMap(unitSteps);
    const replaced = new Set(steps.map((step) => step.id));
    const top = units[units.length - 1];
    const last = indexOf(photo, unitSteps(top).at(-1) as Step);
    const label = bake.ids.length === 1 ? 'Merge down' : 'Merge layers';
    // Things on one layer merge into one thing on it.
    const boards = new Set(
      units.map((unit) =>
        unit.kind === 'step' ? boardOf(photo, unit.step)?.id : undefined,
      ),
    );
    const [onBoard] = boards.size === 1 ? [...boards] : [undefined];
    if (onBoard) {
      const pixels = bitmapStep(baked, onBoard);
      if (!pixels) return null;
      return {
        label,
        steps: photo.steps.flatMap((step, index) =>
          index === last ? [pixels] : replaced.has(step.id) ? [] : [step],
        ),
        selection: { kind: 'step', stepId: pixels.id },
        result: pixels.id,
      };
    }
    const parents = new Set(units.map((unit) => containerOf(photo, unit)));
    const [parentId] = parents.size === 1 ? [...parents] : [undefined];
    const made = newLayer(unitName(photo, top), replaced, last, parentId);
    return made && { ...made, label };
  }

  const unit = rasterizeUnit(photo, bake.id);
  if (!unit) return null;
  const label = `Rasterize ${unitName(photo, unit)}`;
  if (unit.kind === 'group') {
    const contents = unit.steps.filter((step) => step.toolId !== BOARD_TOOL);
    const pixels = bitmapStep(baked, unit.group.id);
    if (!pixels) return null;
    const replaced = new Set(contents.map((step) => step.id));
    const last = indexOf(photo, contents.at(-1) as Step);
    return {
      label,
      steps: photo.steps.flatMap((step, index) =>
        index === last ? [pixels] : replaced.has(step.id) ? [] : [step],
      ),
      selection: { kind: 'step', stepId: pixels.id },
      result: pixels.id,
    };
  }
  const { step } = unit;
  const made = bitmapStep(baked, step.groupId, mixOf(step));
  if (!made) return null;
  const pixels: Step = {
    ...made,
    enabled: step.enabled,
    ...(step.locked ? { locked: true } : {}),
  };
  return {
    label,
    steps: photo.steps.map((each) => (each.id === step.id ? pixels : each)),
    selection: { kind: 'step', stepId: pixels.id },
    result: pixels.id,
  };
}

/** Whether a bake can be done on the photo as it is, e.g. to offer it in a menu. */
export const canBake = (photo: PhotoDocument, bake: Bake) =>
  bakePlan(photo, bake) !== null;
