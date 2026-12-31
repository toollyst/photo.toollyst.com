import type { PhotoDocument, Step, StepGroup } from '../document';
import { chained, type Edit } from '../edit';
import { copiesOf, groupIntoBoard, renamedGroups } from '../edits';
import { clippedBy, clipTo, maskStepOf } from '../mask/clip';
import { type NotOnlyBelow, onlyBelow, setOnlyBelow } from '../mask/only-below';
import {
  BOARD_TOOL,
  groupSpan,
  groupWithin,
  inGroup,
  isStepLocked,
  listedAs,
  onlyThingOn,
  ownStepOf,
  stepIndex,
  zoneSpans,
} from '../read';
import { type Unit, unitLevel, unitOf, unitSteps } from '../retouch/bake';
import { drawsOwn, isThing } from './draws';
import { nameFor, ofLayers } from './layer-list';
import { type LayerNode, layerTree, nodePath } from './layer-tree';

/*
 * Layers moved as they are dragged in the list: several at once, over or
 * under another or into a layer, and dropped on one (together with it, only
 * inside it, or hiding it by how light they are).
 */

/** Where layers go: right over or under another in its layer, or on top of what is in a layer. */
export type LayerPlace = { at: 'over' | 'under' | 'in'; id: string };

/** The layers `ids` stand for, each once and the lowest first; what is in another of them goes with it. */
function unitsOf(photo: PhotoDocument, ids: readonly string[]): Unit[] {
  const listed = [...new Set(ids.map((id) => listedAs(photo, id)))];
  const units = listed.flatMap((id) => unitOf(photo, id) ?? []);
  const groups = units.flatMap((unit) =>
    unit.kind === 'group' ? [unit.group.id] : [],
  );
  const inAnother = (unit: Unit) =>
    groups.some((id) =>
      unit.kind === 'group'
        ? unit.group.id !== id && groupWithin(photo, unit.group.id, id)
        : inGroup(photo, unit.step, id),
    );
  return units
    .filter((unit) => !inAnother(unit))
    .sort(
      (a, b) =>
        stepIndex(photo, unitSteps(a)[0].id) -
        stepIndex(photo, unitSteps(b)[0].id),
    );
}

const idOf = (unit: Unit) =>
  unit.kind === 'group' ? unit.group.id : unit.step.id;

const maskStepOrOwn = (photo: PhotoDocument, id: string): Step | null =>
  photo.steps.find((step) => step.id === id) ??
  ownStepOf(photo, id) ??
  photo.steps.find((step) => step.groupId === id) ??
  null;

/** `steps` on layer `level`, or on none. */
const placedOn = (step: Step, level: string | undefined): Step => {
  const { groupId: _, ...rest } = step;
  return level ? { ...rest, groupId: level } : rest;
};

const parented = (group: StepGroup, level: string | undefined): StepGroup => {
  const { parent: _, ...rest } = group;
  return level ? { ...rest, parent: level } : rest;
};

/** Where in `steps`, and on which layer, a place is; null when it is no more. */
function spotOf(
  photo: PhotoDocument,
  { at, id }: LayerPlace,
): { index: number; level: string | undefined } | null {
  if (at === 'in') {
    const span = photo.groups[id]?.board && groupSpan(photo, id);
    return span ? { index: span.end + 1, level: id } : null;
  }
  const unit = unitOf(photo, id);
  const [first] = unit ? unitSteps(unit) : [];
  if (!unit || !first) return null;
  const start = stepIndex(photo, first.id);
  return {
    index: at === 'over' ? start + unitSteps(unit).length : start,
    level: unitLevel(photo, unit),
  };
}

/** The place an id says, by the layers the list has: `photo`'s own lowest place for the photo itself. */
function placeOf(photo: PhotoDocument, place: LayerPlace): LayerPlace | null {
  const [node] = nodePath(layerTree(photo), place.id).slice(-1);
  // Over or under a run of layers listed as one: its last, or its first.
  if (node?.gathers) {
    const edge = place.at === 'under' ? node.inside[0] : node.inside.at(-1);
    return edge ? { at: place.at, id: edge.id } : null;
  }
  return { at: place.at, id: listedAs(photo, place.id) };
}

/**
 * Puts layers (`ids`, steps or layers) somewhere else together, in the
 * order they are in: over or under another layer, in the layer that one is
 * in, or on top of what is in a layer. `copy` leaves them and puts copies
 * there. One undo; the result is the ids of what moved (of the copies).
 * Null when they are there already, or the place is in what moves.
 */
export function moveLayers(
  photo: PhotoDocument,
  ids: readonly string[],
  to: LayerPlace,
  { copy = false }: { copy?: boolean } = {},
): Edit<string[]> | null {
  const units = unitsOf(photo, ids);
  const place = placeOf(photo, to);
  if (!units.length || !place) return null;
  const moved = new Set(units.flatMap(unitSteps));
  const own = units.some((unit) => idOf(unit) === place.id);
  if (
    units.some(
      (unit) =>
        unit.kind === 'group' &&
        unit.group.id !== place.id &&
        (photo.groups[place.id]
          ? groupWithin(photo, place.id, unit.group.id)
          : inGroup(
              photo,
              photo.steps.find((step) => step.id === place.id),
              unit.group.id,
            )),
    ) ||
    (own && place.at === 'in')
  ) {
    return null;
  }
  const spot = spotOf(photo, place);
  if (!spot) return null;
  // Not under the canvas's steps, nor over the file's settings.
  const [first, last] = zoneSpans(photo).layer;
  const index = Math.min(Math.max(spot.index, first), last);
  const { level } = spot;

  const renamed = new Map<string, string>();
  let groups = photo.groups;
  let block: Step[];
  let result: string[];
  if (copy) {
    block = units.flatMap((unit) => {
      if (unit.kind === 'step') {
        return copiesOf([placedOn(unit.step, undefined)], new Map()).map(
          (step) => placedOn(step, level),
        );
      }
      renamed.set(unit.group.id, crypto.randomUUID());
      return copiesOf(unit.steps, renamed);
    });
    const made = renamedGroups(photo.groups, renamed);
    groups = { ...groups, ...made };
    for (const unit of units) {
      if (unit.kind !== 'group') continue;
      const id = renamed.get(unit.group.id) as string;
      groups[id] = parented(
        { ...made[id], name: `${unit.group.name} copy` },
        level,
      );
    }
    result = units.map((unit, at) =>
      unit.kind === 'group'
        ? (renamed.get(unit.group.id) as string)
        : block[
            units
              .slice(0, at)
              .reduce((count, each) => count + unitSteps(each).length, 0)
          ].id,
    );
  } else {
    block = units.flatMap((unit) =>
      unit.kind === 'step' ? [placedOn(unit.step, level)] : unit.steps,
    );
    groups = { ...groups };
    for (const unit of units) {
      if (unit.kind === 'group') {
        groups[unit.group.id] = parented(unit.group, level);
      }
    }
    result = units.map(idOf);
  }
  const steps = [
    ...photo.steps.slice(0, index).filter((step) => copy || !moved.has(step)),
    ...block,
    ...photo.steps.slice(index).filter((step) => copy || !moved.has(step)),
  ];
  if (
    !copy &&
    units.every((unit) => unitLevel(photo, unit) === level) &&
    steps.every((step, at) => step.id === photo.steps[at].id)
  ) {
    return null;
  }
  return {
    label: `${copy ? 'Duplicate' : 'Move'} ${ofLayers(photo, units.map(idOf))}`,
    steps,
    groups,
    selection: copy ? selectionOf(result.at(-1), steps) : photo.selection,
    result,
  };
}

const selectionOf = (id: string | undefined, steps: Step[]) => {
  const own =
    steps.find((step) => step.id === id) ??
    steps.find((step) => step.groupId === id && step.toolId === BOARD_TOOL);
  return own
    ? ({ kind: 'step', stepId: own.id } as const)
    : id
      ? ({ kind: 'group', groupId: id } as const)
      : ({ kind: 'output' } as const);
};

/** A layer's own siblings in the list, the lowest first, runs taken apart. */
function siblingsOf(photo: PhotoDocument, id: string): LayerNode[] {
  const tree = layerTree(photo);
  const flat = (nodes: LayerNode[]) =>
    nodes.flatMap((node) => (node.gathers ? node.inside : [node]));
  const path = nodePath(tree, id).filter((node) => !node.gathers);
  const on = path.at(-2);
  return flat(on ? on.inside : tree);
}

/**
 * Moves layers one up (1) or down (-1) in the list: over or under the next
 * one there, whatever that is, and past the last of the layer they are in,
 * out of it. Several go together, right after the one furthest that way.
 * Null at the end of the stack.
 */
export function moveLayersBy(
  photo: PhotoDocument,
  ids: readonly string[],
  by: 1 | -1,
): Edit<string[]> | null {
  const units = unitsOf(photo, ids);
  const edge = by > 0 ? units.at(-1) : units[0];
  if (!edge) return null;
  const picked = new Set(units.map(idOf));
  const siblings = siblingsOf(photo, idOf(edge));
  const from = siblings.findIndex((node) => node.id === idOf(edge));
  const next = siblings
    .slice(...(by > 0 ? [from + 1] : [0, Math.max(0, from)]))
    [by > 0 ? 'find' : 'findLast']((node) => !picked.has(node.id));
  const at = by > 0 ? 'over' : 'under';
  if (next) return moveLayers(photo, ids, { at, id: next.id });
  const level = unitLevel(photo, edge);
  return level ? moveLayers(photo, ids, { at, id: level }) : null;
}

/** What dropping layers on another does. */
export type LayerDrop =
  /** Both on a new layer. */
  | 'group'
  /** They show only inside it; a correction corrects only it. */
  | 'inside'
  /** They hide it by how light they are, and don't show themselves. */
  | 'hide';

/** Whether layers can be dropped on another, by each way; why not where that is known. */
export function dropsOn(
  photo: PhotoDocument,
  ids: readonly string[],
  on: string,
): Record<LayerDrop, true | NotOnlyBelow | false> {
  const units = unitsOf(photo, ids);
  const target = unitOf(photo, listedAs(photo, on));
  const none = { group: false, inside: false, hide: false } as const;
  if (!target || !units.length) return none;
  if (units.some((unit) => idOf(unit) === idOf(target))) return none;
  const step = maskStepOrOwn(photo, idOf(target));
  if (!step) return none;
  if (isStepLocked(photo, step)) {
    return { group: 'locked', inside: 'locked', hide: 'locked' };
  }
  const thing = isThing(photo, step);
  const [only] = units;
  const mover = only && maskStepOrOwn(photo, idOf(only));
  return {
    group: true,
    inside: thing
      ? units.every((unit) => insideWays(photo, unit, target))
      : 'correction',
    hide:
      units.length === 1 &&
      !!mover &&
      drawsOwn(photo, mover) &&
      !!clipTo(photo, {
        ids: [maskHolder(photo, target)],
        by: idOf(only),
        brightness: true,
      }),
  };
}

/** Where a layer's mask goes: the thing's own on a layer with that alone. */
const maskHolder = (photo: PhotoDocument, unit: Unit): string =>
  unit.kind === 'group'
    ? (onlyThingOn(photo, unit.group.id)?.id ?? unit.group.id)
    : unit.step.id;

/** Whether a layer can be only inside `target`: as it is once right over it. */
function insideWays(photo: PhotoDocument, unit: Unit, target: Unit): boolean {
  const step = maskStepOrOwn(photo, idOf(unit));
  if (!step) return false;
  if (isThing(photo, step)) {
    return !!maskStepOf(photo, maskHolder(photo, unit));
  }
  const made = inside(photo, idOf(unit), idOf(target));
  return !!made;
}

/** One layer put only inside another, wherever it was. */
function inside(photo: PhotoDocument, id: string, on: string): Edit | null {
  const over = (now: PhotoDocument) =>
    moveLayers(now, [id], { at: 'over', id: on });
  return chained(photo, [
    (now) => {
      // It was for another layer only: not any more.
      const was = onlyBelow(now, id);
      return was?.on && clippedBy(now, id) !== on
        ? setOnlyBelow(now, id, { on: false })
        : null;
    },
    over,
    (now) => {
      const unit = unitOf(now, listedAs(now, id));
      const step = unit && maskStepOrOwn(now, idOf(unit));
      if (!unit || !step) return null;
      return isThing(now, step)
        ? clipTo(now, { ids: [maskHolder(now, unit)], by: on })
        : (setOnlyBelow(now, id, { on: true }) as Edit | null);
    },
  ]);
}

/**
 * Layers dropped on another: put on a new layer together (`name`), kept
 * inside it, or hiding it by how light they are. One undo. Null when it
 * can't be (`dropsOn`).
 */
export function dropLayersOn(
  photo: PhotoDocument,
  ids: readonly string[],
  on: string,
  how: LayerDrop,
  name = 'Layer',
): Edit | null {
  if (dropsOn(photo, ids, on)[how] !== true) return null;
  const units = unitsOf(photo, ids).map(idOf);
  const target = listedAs(photo, on);
  if (how === 'group') {
    const made = chained(photo, [
      (now) => moveLayers(now, units, { at: 'over', id: target }),
      (now) => groupIntoBoard(now, [target, ...units], name),
    ]);
    return made && { ...made, label: `Group into ${name}` };
  }
  if (how === 'hide') {
    const holder = unitOf(photo, target);
    return (
      holder &&
      asDone(
        clipTo(photo, {
          ids: [maskHolder(photo, holder)],
          by: units[0],
          brightness: true,
          hide: true,
        }),
      )
    );
  }
  // Each right over it, so the highest goes last and stays the highest.
  const made = chained(
    photo,
    units.map((id) => (now) => inside(now, id, target)),
  );
  return (
    made && {
      ...made,
      label: `Keep inside ${nameFor(photo, target)}`,
      selection: photo.selection,
    }
  );
}

const asDone = (edit: Edit<unknown> | null): Edit | null =>
  edit && { ...edit, result: undefined };
