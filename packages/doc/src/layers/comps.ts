import { COMMON_PIXEL_PROPS, type Placement, STYLE_PROPS } from '@photo/engine';

import type { LayerComp, PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';

/*
 * Layer comps (Photoshop's): snapshots of how the layers are shown, placed
 * and look, by name, to switch between versions of a design in one
 * document. A comp keeps all three and brings back those it `uses`;
 * layers made since stay as they are. Each edit one undo.
 */

/** A layer's look a comp keeps: opacity, blend and its layer style. */
const LOOK_KEYS = [
  ...Object.keys(COMMON_PIXEL_PROPS),
  ...Object.keys(STYLE_PROPS),
];
const STYLE_KEYS = new Set(Object.keys(STYLE_PROPS));

export type CompUses = LayerComp['uses'];
const ALL_USES: CompUses = {
  visibility: true,
  position: true,
  appearance: true,
};

const compsOf = (photo: PhotoDocument) => photo.comps ?? [];

/** How the layers are now, as a comp keeps it. */
function captured(
  photo: PhotoDocument,
): Pick<LayerComp, 'visibility' | 'position' | 'appearance'> {
  const visibility: Record<string, boolean> = {};
  const position: Record<string, Placement> = {};
  const appearance: Record<string, Record<string, unknown>> = {};
  for (const step of photo.steps) {
    visibility[step.id] = step.enabled;
    const placement = step.values.placement;
    if (placement && typeof placement === 'object') {
      position[step.id] = structuredClone(placement as Placement);
    }
    const look = Object.fromEntries(
      LOOK_KEYS.filter((key) => key in step.values).map((key) => [
        key,
        structuredClone(step.values[key]),
      ]),
    );
    if (Object.keys(look).length) appearance[step.id] = look;
  }
  for (const group of Object.values(photo.groups)) {
    visibility[group.id] = group.enabled;
  }
  return { visibility, position, appearance };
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

/** A step as a comp has it. */
function asComp(step: Step, comp: LayerComp): Step {
  let next = step;
  const { uses } = comp;
  const shown = comp.visibility[step.id];
  if (uses.visibility && shown !== undefined && shown !== step.enabled) {
    next = { ...next, enabled: shown };
  }
  const placed = comp.position[step.id];
  if (uses.position && placed) {
    next = { ...next, values: { ...next.values, placement: placed } };
  }
  const look = comp.appearance[step.id];
  if (uses.appearance && step.id in comp.visibility) {
    // Style values it had none of then go back to none.
    const values = Object.fromEntries(
      Object.entries(next.values).filter(
        ([key]) => !STYLE_KEYS.has(key) || (look && key in look),
      ),
    );
    next = { ...next, values: { ...values, ...structuredClone(look ?? {}) } };
  }
  return JSON.stringify(next) === JSON.stringify(step) ? step : next;
}

/** The layers as comp `id` has them: shown, placed and looking as then. Null when nothing changes. */
export function applyComp(photo: PhotoDocument, id: string): Edit<true> | null {
  const comp = compsOf(photo).find((each) => each.id === id);
  if (!comp) return null;
  const steps = photo.steps.map((step) => asComp(step, comp));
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
    steps,
    groups,
    selection: photo.selection,
    result: true,
  };
}
