import { editRequest, getLayerSpec, materialize } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { isStepLocked } from '../read';

/*
 * Illustrator's Effect › 3D and Materials on a shape or path: its 3D values
 * (`threeD` and those named `threeD…`, the engine's `threeDProps`) set at
 * once, or taken off. The object stays its outline with values, changed by
 * hand like any other. Pure; one undo.
 */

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
