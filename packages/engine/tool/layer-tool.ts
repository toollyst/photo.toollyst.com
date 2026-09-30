import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import type { AnyTool, BoundField, ToolDefinition } from './define';
import { boundKey } from './materialize';

const LAYER_TOOL_PREFIX = 'layer:';
const cache = new Map<string, AnyTool>();

/**
 * A raw engine layer as a tool whose form is every prop. Lab mode lists these
 * so tools can be assembled and tried before they get a proper form.
 */
export function layerTool(
  kind: string,
  icon: ToolDefinition['icon'],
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
    slug: `layer-${kind}`,
    name: spec.label,
    description: spec.description,
    category: 'edit',
    icon,
    layers: [{ id: 'layer', kind }],
    fields,
    summarize: () => `${spec.label} layer`,
    lab: true,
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
  if (!first || !handles) return null;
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
    /** A field owns the prop, so the user may drag it. */
    editable: boundKey(tool, path) !== undefined,
  };
}
