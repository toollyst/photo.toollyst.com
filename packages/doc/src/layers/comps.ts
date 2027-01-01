import {
  COMMON_PIXEL_PROPS,
  defaultValues,
  type FormValues,
  fieldSpec,
  layerKindOf,
  MASK_PROPS,
  type Placement,
  type PropSpec,
  STYLE_PROPS,
  sameData,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { LayerComp, PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { BOARD_TOOL, onlyThingOn, stepZone } from '../read';
import { KEPT_NAMES } from '../reset';
import { nameFor } from './layer-list';

/*
 * Layer comps (Photoshop's): snapshots of how the layers are shown, placed
 * and look, by name, to switch between versions of a design in one
 * document. A comp keeps all three and brings back those it `uses`;
 * layers made since stay as they are. Each edit one undo.
 *
 * How a layer looks is all that is set of it, its colors and adjustments
 * too (Photoshop's keep the layer style alone), but not what it is: its
 * words, pictures, strokes, path and mask are the same in every comp.
 */

/** Settings that are how a layer looks, by type; the rest are what it is, or where. */
const LOOK_TYPES: ReadonlySet<PropSpec['type']> = new Set([
  'number',
  'boolean',
  'select',
  'color',
  'curve',
  'stops',
  'lut',
  'appearance',
  'effects',
  'sets',
  'widths',
  'colors',
]);

/** Those by name that are a look all the same: what a fill or a line is painted with. */
const LOOK_NAMES: ReadonlySet<string> = new Set([
  'fillPatternImage',
  'fillPatternArt',
  'design',
  'brushArt',
  'brushOuterCorner',
  'brushInnerCorner',
  'brushStartTile',
  'brushEndTile',
  'threeDArt',
  'threeDSideArt',
  'colors',
  'variations',
]);

const isStyle = (key: string) => key in STYLE_PROPS;

/** What a comp from before keeps of a look: opacity, blend and the layer style. */
const OLD_KEYS = [
  ...Object.keys(COMMON_PIXEL_PROPS),
  ...Object.keys(STYLE_PROPS),
];

/** The settings of a kind of layer that are its look, each with what it starts as. */
const looks = new Map<string, FormValues>();
function lookOf(toolId: string): FormValues {
  const known = looks.get(toolId);
  if (known) return known;
  const tool = getTool(toolId);
  const kind = layerKindOf(toolId);
  const all = tool ? defaultValues(tool) : {};
  const look = Object.fromEntries(
    Object.entries(all).filter(([key]) => {
      if (!tool || key in MASK_PROPS) return false;
      if (isStyle(key) || LOOK_NAMES.has(key)) return true;
      return (
        LOOK_TYPES.has(fieldSpec(tool, key).type) &&
        !KEPT_NAMES.has(key) &&
        !KEPT_NAMES.has(`${kind}.${key}`)
      );
    }),
  );
  looks.set(toolId, look);
  return look;
}

export type CompUses = LayerComp['uses'];
const ALL_USES: CompUses = {
  visibility: true,
  position: true,
  appearance: true,
};

const compsOf = (photo: PhotoDocument) => photo.comps ?? [];

/** The canvas and the files are no layers: a comp says nothing of them. */
const layersOf = (photo: PhotoDocument) =>
  photo.steps.filter((step) => stepZone(step) === 'layer');

type Kept = Pick<
  LayerComp,
  'visibility' | 'position' | 'appearance' | 'whole' | 'names'
>;

/** Where a step is and how it looks, as a comp keeps them. */
function stepKept(step: Step) {
  const placement = step.values.placement;
  const look = Object.entries(lookOf(step.toolId)).flatMap(([key, start]) => {
    const value = step.values[key];
    return value === undefined || sameData(value, start)
      ? []
      : [[key, structuredClone(value)] as const];
  });
  return {
    placement:
      placement && typeof placement === 'object'
        ? structuredClone(placement as Placement)
        : null,
    look: look.length ? Object.fromEntries(look) : null,
  };
}

/** How the layers are now, as a comp keeps it. */
function captured(photo: PhotoDocument): Kept {
  const visibility: Record<string, boolean> = {};
  const position: Record<string, Placement> = {};
  const appearance: Record<string, Record<string, unknown>> = {};
  const names: Record<string, string> = {};
  for (const step of layersOf(photo)) {
    const { placement, look } = stepKept(step);
    visibility[step.id] = step.enabled;
    if (step.toolId !== BOARD_TOOL) names[step.id] = nameFor(photo, step.id);
    if (placement) position[step.id] = placement;
    if (look) appearance[step.id] = look;
  }
  for (const group of Object.values(photo.groups)) {
    visibility[group.id] = group.enabled;
    // A layer and the one thing on it are one in the list: the thing is told.
    const thing = onlyThingOn(photo, group.id);
    const name = nameFor(photo, group.id);
    names[thing?.id ?? group.id] = name;
  }
  return { visibility, position, appearance, whole: true, names };
}

const withComps = (
  photo: PhotoDocument,
  comps: LayerComp[],
  label: string,
): Omit<Edit<never>, 'result'> => ({
  label,
  steps: photo.steps,
  selection: photo.selection,
  comps,
});

/** A new comp of how the layers are now; its id. */
export function saveComp(
  photo: PhotoDocument,
  given: { name?: string; comment?: string; uses?: Partial<CompUses> } = {},
): Edit<string> {
  const comps = compsOf(photo);
  const id = crypto.randomUUID();
  const comp: LayerComp = {
    id,
    name: given.name || `Layer Comp ${comps.length + 1}`,
    ...(given.comment ? { comment: given.comment } : {}),
    uses: { ...ALL_USES, ...given.uses },
    ...captured(photo),
  };
  return {
    ...withComps(photo, [...comps, comp], 'New layer comp'),
    result: id,
  };
}

/**
 * A comp renamed, its note or what it brings back changed, or (`update`,
 * Photoshop's Update Layer Comp) made again from how the layers are now.
 */
export function changeComp(
  photo: PhotoDocument,
  id: string,
  change: {
    name?: string;
    comment?: string;
    uses?: Partial<CompUses>;
    update?: boolean;
  },
): Edit<true> | null {
  const comps = compsOf(photo);
  const comp = comps.find((each) => each.id === id);
  if (!comp) return null;
  const next: LayerComp = {
    ...comp,
    ...(change.name ? { name: change.name } : {}),
    ...(change.comment !== undefined ? { comment: change.comment } : {}),
    uses: { ...comp.uses, ...change.uses },
    ...(change.update ? captured(photo) : {}),
  };
  if (!next.comment) delete next.comment;
  if (JSON.stringify(next) === JSON.stringify(comp)) return null;
  return {
    ...withComps(
      photo,
      comps.map((each) => (each.id === id ? next : each)),
      change.update ? 'Update layer comp' : 'Change layer comp',
    ),
    result: true,
  };
}

/** A comp taken away; the layers stay as they are. */
export function removeComp(
  photo: PhotoDocument,
  id: string,
): Edit<true> | null {
  const comps = compsOf(photo);
  if (!comps.some((each) => each.id === id)) return null;
  return {
    ...withComps(
      photo,
      comps.filter((each) => each.id !== id),
      'Delete layer comp',
    ),
    result: true,
  };
}

/** A comp put at another place among them, 0 the first. */
export function moveComp(
  photo: PhotoDocument,
  id: string,
  to: number,
): Edit<true> | null {
  const comps = compsOf(photo);
  const from = comps.findIndex((each) => each.id === id);
  const at = Math.max(0, Math.min(comps.length - 1, to));
  if (from < 0 || from === at) return null;
  const moved = comps.toSpliced(from, 1).toSpliced(at, 0, comps[from]);
  return { ...withComps(photo, moved, 'Move layer comp'), result: true };
}

/** The comp the layers are as now: the first whose return would change nothing. */
export const compNow = (photo: PhotoDocument): string | null =>
  compsOf(photo).find((comp) => !applyComp(photo, comp.id))?.id ?? null;

/** How a step looks in a comp, as its values. */
function withLook(step: Step, comp: LayerComp): Step {
  const look = comp.appearance[step.id] ?? {};
  const starts = comp.whole ? lookOf(step.toolId) : {};
  const wanted: FormValues = { ...starts, ...look };
  const values: FormValues = { ...step.values };
  let changed = false;
  for (const key of Object.keys(values)) {
    // Style values it had none of then go back to none.
    if (!isStyle(key) || key in look) continue;
    if (key in starts && sameData(values[key], starts[key])) continue;
    delete values[key];
    changed = true;
  }
  for (const [key, value] of Object.entries(wanted)) {
    if (isStyle(key) && !(key in look)) continue;
    if (key in values ? sameData(values[key], value) : !(key in look)) continue;
    values[key] = structuredClone(value);
    changed = true;
  }
  return changed ? { ...step, values } : step;
}

/** A step as a comp has it: itself where it is so already. */
function asComp(step: Step, comp: LayerComp, uses = comp.uses): Step {
  let next = step;
  const shown = comp.visibility[step.id];
  if (shown === undefined) return step;
  if (uses.visibility && shown !== step.enabled) {
    next = { ...next, enabled: shown };
  }
  const placed = comp.position[step.id];
  if (uses.position && placed && !sameData(placed, step.values.placement)) {
    next = {
      ...next,
      values: { ...next.values, placement: structuredClone(placed) },
    };
  }
  if (uses.appearance) next = withLook(next, comp);
  return next === step || sameData(next, step) ? step : next;
}

/** What a comp remembers that the photo has no more, by name; layers of one from before, that kept no names, by none. */
export function compMissing(photo: PhotoDocument, comp: LayerComp): string[] {
  const there = new Set(photo.steps.map((step) => step.id));
  return Object.entries(comp.names ?? {}).flatMap(([id, name]) =>
    there.has(id) || photo.groups[id] ? [] : [name],
  );
}

/**
 * The comps on the photo's pixels when the picture under them moved, as
 * its layers are by `move`: each as if it were the one the photo shows.
 */
export function reframeComps(
  photo: PhotoDocument,
  move: (photo: PhotoDocument) => Step[],
): LayerComp[] | undefined {
  return photo.comps?.map((comp) => {
    const steps = photo.steps.map((step) => asComp(step, comp, ALL_USES));
    const moved = move({ ...photo, steps });
    const position = { ...comp.position };
    const appearance = { ...comp.appearance };
    for (const [i, step] of moved.entries()) {
      if (step === steps[i] || comp.visibility[step.id] === undefined) continue;
      const { placement, look } = stepKept(step);
      if (placement && comp.position[step.id]) position[step.id] = placement;
      if (comp.whole) {
        if (look) appearance[step.id] = look;
        else delete appearance[step.id];
        continue;
      }
      const old = comp.appearance[step.id];
      if (!old) continue;
      appearance[step.id] = Object.fromEntries(
        Object.keys(old).map((key) => [
          key,
          OLD_KEYS.includes(key) ? (step.values[key] ?? old[key]) : old[key],
        ]),
      );
    }
    return { ...comp, position, appearance };
  });
}

/** The layers as comp `id` has them: shown, placed and looking as then. Null when nothing changes. */
export function applyComp(photo: PhotoDocument, id: string): Edit<true> | null {
  const comp = compsOf(photo).find((each) => each.id === id);
  if (!comp) return null;
  const steps = photo.steps.map((step) =>
    stepZone(step) === 'layer' ? asComp(step, comp) : step,
  );
  let groupsChanged = false;
  const groups = Object.fromEntries(
    Object.entries(photo.groups).map(([key, group]) => {
      const shown = comp.visibility[key];
      if (
        !comp.uses.visibility ||
        shown === undefined ||
        shown === group.enabled
      ) {
        return [key, group];
      }
      groupsChanged = true;
      return [key, { ...group, enabled: shown }];
    }),
  );
  if (!groupsChanged && steps.every((step, i) => step === photo.steps[i])) {
    return null;
  }
  return {
    label: `Apply ${comp.name}`,
    overLocks: true,
    steps,
    groups,
    selection: photo.selection,
    result: true,
  };
}
