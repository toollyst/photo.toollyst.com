import {
  boundKey,
  isFieldVisible,
  materialize,
  parseAspect,
  type Rect,
  readPath,
  type ToolRequest,
  toolHandles,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/tools';

/** On-canvas handles for a step, when its tool has any the user may drag. Lab shows them all. */
export function stepHandles(step: ToolRequest, lab = false) {
  const tool = getTool(step.toolId);
  const handles = tool ? toolHandles(tool) : null;
  if (!tool || !handles) return null;
  const layers = materialize(tool, step);
  const key = boundKey(tool, handles.path);
  const visible =
    key !== undefined &&
    isFieldVisible(tool, key, valuesOf(tool, step), layers);
  if (!visible && !lab) return null;
  // The picture an overlay's box takes the shape of, while drawn whole.
  const pictures = handles.shapeOfPath
    ? (readPath(layers, handles.shapeOfPath) as string[])
    : [];
  const whole = readPath(layers, handles.fitPath) === 'contain';
  const layer = layers.find((l) => l.id === handles.layerId);
  return {
    type: handles.type,
    path: handles.path,
    shapeOf: whole ? pictures[0] : undefined,
    // The shape of what the box holds when its props tell, e.g. text.
    measured: layer && handles.aspect ? handles.aspect(layer.props) : 0,
    value: readPath(layers, handles.path),
    rect: readPath(layers, handles.path) as Rect,
    aspect: handles.aspectPath
      ? parseAspect(readPath(layers, handles.aspectPath))
      : 0,
    label: `${tool.name} frame`,
  };
}
