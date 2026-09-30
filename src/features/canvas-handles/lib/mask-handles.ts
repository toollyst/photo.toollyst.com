import {
  boundKey,
  getLayerSpec,
  isFieldVisible,
  isMaskable,
  type Line,
  materialize,
  type Rect,
  readPath,
  type Stroke,
  type ToolRequest,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/tools';

/** The prop each mask kind is shaped by on the canvas. A subject mask has none. */
const SHAPED_BY: Partial<Record<string, string>> = {
  rect: 'maskArea',
  ellipse: 'maskArea',
  linear: 'maskLine',
  brush: 'maskStrokes',
};

export type MaskHandles =
  | { kind: 'rect' | 'ellipse'; path: string; value: Rect }
  | { kind: 'linear'; path: string; value: Line }
  | { kind: 'brush'; path: string; value: Stroke[] };

/**
 * The mask of a step's first layer, when the user can shape it on the canvas:
 * a frame to drag, gradient points, or strokes to paint.
 */
export function maskHandles(step: ToolRequest): MaskHandles | null {
  const tool = getTool(step.toolId);
  const first = tool?.layers[0];
  const spec = first ? getLayerSpec(first.kind) : undefined;
  if (!tool || !first || !spec || !isMaskable(spec)) return null;
  const layers = materialize(tool, step);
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
  return { kind, path, value: readPath(layers, path) } as MaskHandles;
}
