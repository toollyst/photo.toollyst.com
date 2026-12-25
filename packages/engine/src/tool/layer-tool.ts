import { getLayerSpec } from '../layers';
import { layerSchema, type StagePlace } from '../layers/define';
import type { AnyTool, BoundField, ToolDefinition } from './define';
import { boundKey } from './materialize';

const LAYER_TOOL_PREFIX = 'layer:';
const cache = new Map<string, AnyTool>();

/**
 * An engine layer as a step's form, every prop a field. Its step is
 * `{ toolId: 'layer:<kind>', values: <props> }`.
 */
export function layerTool(
  kind: string,
  icon: ToolDefinition['icon'],
  look: Partial<Pick<AnyTool, 'name' | 'summarize'>> = {},
): AnyTool | undefined {
  const cached = cache.get(kind);
  if (cached) return cached;
  const spec = getLayerSpec(kind);
  if (!spec) return undefined;
  const fields: Record<string, BoundField> = {};
  for (const key of Object.keys(layerSchema(spec))) {
    fields[key] = { bind: `layer.${key}` };
  }
  const tool: AnyTool = {
    id: `${LAYER_TOOL_PREFIX}${kind}`,
    name: look.name ?? spec.label,
    description: spec.description,
    icon,
    layers: [{ id: 'layer', kind }],
    fields,
    summarize:
      look.summarize ??
      ((_values, t) => t('{label} layer', { label: t(spec.label) })),
  };
  cache.set(kind, tool);
  return tool;
}

export const layerKindOf = (toolId: string) =>
  toolId.startsWith(LAYER_TOOL_PREFIX)
    ? toolId.slice(LAYER_TOOL_PREFIX.length)
    : null;

/** On-canvas handles for a tool: its first layer's, when that layer has any. */
export function toolHandles(tool: AnyTool) {
  const first = tool.layers[0];
  const handles = first ? getLayerSpec(first.kind)?.handles : undefined;
  if (!first || !handles || handles.type === 'points') return null;
  const path = `${first.id}.${handles.prop}`;
  return {
    type: handles.type,
    path,
    aspectPath:
      handles.type === 'rect' && handles.aspect
        ? `${first.id}.${handles.aspect}`
        : undefined,
    shapeOfPath:
      handles.type === 'transform' && handles.shapeOf
        ? `${first.id}.${handles.shapeOf}`
        : undefined,
    fitPath: `${first.id}.fit`,
    layerId: first.id,
    /** Width / height of what the layer draws in its box, from its props. */
    aspect: handles.type === 'transform' ? handles.aspect : undefined,
    /** Where the layer sits while not placed by hand, e.g. text at the bottom. */
    anchor:
      handles.type === 'transform' && handles.anchor
        ? {
            path: `${first.id}.${handles.anchor.prop}`,
            free: handles.anchor.free,
            box: handles.anchor.box,
          }
        : undefined,
    /** A field owns the prop, so the user may drag it. */
    editable: boundKey(tool, path) !== undefined,
  };
}

/** What a tool's first layer lets be dragged on the picture besides a frame or a box. */
export function toolPlaces(
  tool: AnyTool,
): { layerId: string; places: readonly StagePlace[] } | null {
  const first = tool.layers[0];
  const spec = first ? getLayerSpec(first.kind) : undefined;
  if (!first || !spec) return null;
  const { handles, places = [] } = spec;
  const points =
    handles?.type === 'points'
      ? handles.points.map(
          (point): StagePlace => ({ type: 'point', within: true, ...point }),
        )
      : [];
  return points.length || places.length
    ? { layerId: first.id, places: [...points, ...places] }
    : null;
}
