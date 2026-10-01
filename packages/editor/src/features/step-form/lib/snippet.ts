import {
  type AnyTool,
  defaultsOf,
  getLayerSpec,
  type LayerTemplate,
  layerSchema,
  materialize,
  stableStringify,
  type ToolRequest,
} from '@photo/engine';

/** Only the props that differ from the layer's defaults. */
function changedProps(kind: string, props: Record<string, unknown>) {
  const spec = getLayerSpec(kind);
  if (!spec) return props;
  const defaults: Record<string, unknown> = defaultsOf(layerSchema(spec));
  const changed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (stableStringify(value) !== stableStringify(defaults[key])) {
      changed[key] = value;
    }
  }
  return changed;
}

/**
 * A `defineTool` call that reproduces these steps as one tool, to paste into
 * `tools/<slug>/index.ts` and give fields. Layer ids are kept unique.
 */
export function toolSnippet(
  steps: { tool: AnyTool; request: ToolRequest }[],
): string {
  const used = new Set<string>();
  const layers: LayerTemplate[] = [];
  for (const { tool, request } of steps) {
    for (const layer of materialize(tool, request)) {
      let id = layer.id;
      for (let n = 2; used.has(id); n++) id = `${layer.id}${n}`;
      used.add(id);
      const props = changedProps(layer.kind, layer.props);
      layers.push(
        Object.keys(props).length
          ? { id, kind: layer.kind, props }
          : { id, kind: layer.kind },
      );
    }
  }
  return `export const newTool = defineTool({
  id: 'new-tool',
  slug: 'new-tool',
  name: 'New Tool',
  description: '',
  category: 'edit',
  icon: WrenchIcon,
  layers: ${JSON.stringify(layers, null, 2).replaceAll('\n', '\n  ')},
  fields: {
    // name: { bind: '<layerId>.<prop>' },
  },
  summarize: () => '',
});
`;
}
