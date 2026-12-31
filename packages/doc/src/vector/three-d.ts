import { editRequest, getLayerSpec, materialize } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { chained, type Edit } from '../edit';
import { toggleGroup } from '../edits';
import { layerName } from '../layers/layer-name';
import { groupSteps, inGroup, isStepLocked } from '../read';

/*
 * Illustrator's Effect › 3D and Materials on a shape or path: its 3D values
 * (`threeD` and those named `threeD…`, the engine's `threeDProps`) set at
 * once, or taken off. The object stays its outline with values, changed by
 * hand like any other. Pure; one undo.
 */

/** Whether a step can be a 3D object as it is: a shape or a path. */
export const takesThreeD = (step: Step | undefined): boolean => {
  const tool = step ? getTool(step.toolId) : undefined;
  return (
    !!step &&
    !!tool &&
    materialize(tool, step).some(
      ({ kind }) => !!getLayerSpec(kind)?.props.threeD,
    )
  );
};

/** 3D as set: the kind and any of its values, by their names without `threeD`. */
export type ThreeDChange = {
  kind: 'plane' | 'extrude' | 'revolve' | 'inflate';
} & Partial<
  Record<
    | 'Depth'
    | 'Volume'
    | 'Twist'
    | 'Taper'
    | 'BevelWidth'
    | 'BevelHeight'
    | 'ArtScale'
    | 'ArtX'
    | 'ArtY'
    | 'Side'
    | 'SideScale'
    | 'Revolve'
    | 'Offset'
    | 'RotateX'
    | 'RotateY'
    | 'RotateZ'
    | 'Perspective'
    | 'LightAngle'
    | 'LightHeight'
    | 'Intensity'
    | 'Ambient'
    | 'Highlight',
    number
  > & {
    Cap: boolean;
    BothSides: boolean;
    Bevel: 'none' | 'classic' | 'round' | 'cove' | 'step';
    BevelBoth: boolean;
    /** Map Art: the layer (step or layer id) laid on its front; "" for none. */
    Art: string;
    /** The layer laid on one side of an extrusion, `Side` which (1 the right one, on as a clock goes). */
    SideArt: string;
    Shade: string;
  }
>;

/**
 * Makes shape or path `stepId` a 3D object as `change` says (null takes
 * it off); null when it takes no 3D, is locked, or is so already.
 */
export function setThreeD(
  photo: PhotoDocument,
  stepId: string,
  change: ThreeDChange | null,
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool || isStepLocked(photo, step)) return null;
  const layer = materialize(tool, step).find(
    (each) => getLayerSpec(each.kind)?.props.threeD,
  );
  if (!layer) return null;
  const { kind, ...rest } = change ?? { kind: 'none' };
  const values: Record<string, unknown> = {
    threeD: kind,
    ...Object.fromEntries(
      Object.entries(rest).map(([key, value]) => [`threeD${key}`, value]),
    ),
  };
  const props = getLayerSpec(layer.kind)?.props ?? {};
  const changed = Object.entries(values).filter(
    ([key, value]) =>
      key in props &&
      JSON.stringify(layer.props[key]) !== JSON.stringify(value),
  );
  if (!changed.length) return null;
  let next = step;
  for (const [key, value] of changed) {
    next = { ...next, ...editRequest(tool, next, `${layer.id}.${key}`, value) };
  }
  return {
    label: change ? '3D' : 'Remove 3D',
    steps: photo.steps.map((each) => (each.id === stepId ? next : each)),
    selection: photo.selection,
    key: `three-d:${stepId}`,
    live: true,
    result: undefined,
  };
}

/** Where artwork lies on a 3D object: its front (a revolve: round it), or a side of an extrusion. */
export type ArtPlace = 'front' | 'side';

const ART = { front: 'Art', side: 'SideArt' } as const;

/**
 * The layers that can be laid on 3D object `stepId` (their ids and names,
 * the one on top first): every layer with something on it, but the one the
 * object is on. With no object, all of them.
 */
export function artworkFor(
  photo: PhotoDocument,
  stepId: string | null,
): { id: string; name: string }[] {
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step && stepId !== null) return [];
  const seen = new Set<string>();
  const found: { id: string; name: string }[] = [];
  for (const each of photo.steps) {
    const { groupId: id } = each;
    const group = id ? photo.groups[id] : undefined;
    if (!id || !group?.board || seen.has(id)) continue;
    seen.add(id);
    // Layers in it are on it too: the outermost says them all.
    if (group.parent && photo.groups[group.parent]?.board) continue;
    if (step && inGroup(photo, step, id)) continue;
    if (groupSteps(photo, id).length < 2) continue;
    found.unshift({ id, name: group.name ?? layerName(photo, each) });
  }
  return found;
}

/**
 * Lays a layer (`id`, a board's) on a 3D object, and hides it where it was:
 * it is on the object now. Null takes what is there off, and shows it again.
 * One undo.
 */
export function layArt(
  photo: PhotoDocument,
  stepId: string,
  place: ArtPlace,
  id: string | null,
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const kind = step?.values.threeD;
  if (typeof kind !== 'string' || kind === 'none') return null;
  const key = ART[place];
  const was = String(step?.values[`threeD${key}`] ?? '');
  const other = String(
    step?.values[`threeD${ART[place === 'front' ? 'side' : 'front']}`] ?? '',
  );
  const show = (now: PhotoDocument, group: string, shown: boolean) => {
    const found = now.groups[group];
    return found?.board && found.enabled !== shown && group !== other
      ? toggleGroup(now, group)
      : null;
  };
  const edit = chained(photo, [
    (now) =>
      setThreeD(now, stepId, {
        kind: kind as ThreeDChange['kind'],
        [key]: id ?? '',
      }),
    (now) => (was && was !== id ? show(now, was, true) : null),
    (now) => (id ? show(now, id, false) : null),
  ]);
  return (
    edit && {
      ...edit,
      label: id ? 'Put on the 3D object' : 'Take off the 3D object',
      selection: photo.selection,
    }
  );
}
