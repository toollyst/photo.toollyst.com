import { leaningMask, stepLayers } from '@photo/doc';
import {
  type Area,
  boundKey,
  getLayerSpec,
  isFieldVisible,
  isMaskable,
  type Line,
  type Placement,
  type Rect,
  readPath,
  type Size,
  type Stroke,
  type ToolRequest,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

/** The prop each mask kind is shaped by on the canvas. A subject mask has none. */
const SHAPED_BY: Partial<Record<string, string>> = {
  rect: 'maskArea',
  ellipse: 'maskArea',
  linear: 'maskLine',
  brush: 'maskStrokes',
  area: 'maskSelection',
};

/** How the mask looks beyond its shape, for drawing it over the photo. */
type MaskLook = { feather: number; invert: boolean };

export type MaskHandles = MaskLook &
  (
    | { kind: 'rect' | 'ellipse'; path: string; value: Rect }
    | { kind: 'linear'; path: string; value: Line }
    | { kind: 'brush'; path: string; value: Stroke[] }
    /** A rectangle or an ellipse that leans, the photo straightened under it: a turned box. */
    | {
        kind: 'leaning';
        path: string;
        value: Placement;
        shape: 'rect' | 'ellipse';
        area: Area;
      }
  );

/**
 * The mask of a step's first layer, when the user can shape it on the canvas:
 * a frame to drag, gradient points, or strokes to paint. `frame` is the
 * picture it is on.
 */
export function maskHandles(
  step: ToolRequest,
  frame: Size,
): MaskHandles | null {
  const tool = getTool(step.toolId);
  const first = tool?.layers[0];
  const spec = first ? getLayerSpec(first.kind) : undefined;
  if (!tool || !first || !spec || !isMaskable(spec)) return null;
  const layers = stepLayers(step) ?? [];
  const kind = String(readPath(layers, `${first.id}.mask`));
  const prop = SHAPED_BY[kind];
  if (!prop) return null;
  const path = `${first.id}.${prop}`;
  const key = boundKey(tool, path);
  if (
    key === undefined ||
    !isFieldVisible(tool, key, valuesOf(tool, step), layers)
  ) {
    return null;
  }
  const look: MaskLook = {
    feather: Number(readPath(layers, `${first.id}.maskFeather`)) || 0,
    invert: readPath(layers, `${first.id}.maskInvert`) === true,
  };
  if (kind === 'area') {
    const area = readPath(layers, path) as Area | null;
    const leaning = leaningMask(area, frame);
    return area && leaning
      ? {
          ...look,
          kind: 'leaning',
          path,
          value: leaning.placement,
          shape: leaning.shape,
          area,
        }
      : null;
  }
  return { ...look, kind, path, value: readPath(layers, path) } as MaskHandles;
}
