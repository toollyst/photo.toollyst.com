import { readPath, splitPath, writePath } from '../core/path';
import type { LayerData } from '../core/types';
import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import { normalizeProps, type PropSpec } from '../schema';
import type {
  AnyTool,
  BoundField,
  FormValues,
  ToolField,
  ToolRequest,
} from './define';

export const isBound = (field: ToolField): field is BoundField =>
  'bind' in field;

function templateOf(tool: AnyTool, layerId: string) {
  const template = tool.layers.find((layer) => layer.id === layerId);
  const spec = template && getLayerSpec(template.kind);
  if (!template || !spec) {
    throw new Error(`Tool "${tool.id}" has no valid layer "${layerId}".`);
  }
  return { template, spec };
}

/** The spec of the prop at `<layerId>.<prop>` in a tool's layers. */
export function propAt(tool: AnyTool, path: string): PropSpec {
  const [layerId, key] = splitPath(path);
  const { spec } = templateOf(tool, layerId);
  const prop = layerSchema(spec)[key];
  if (!prop) throw new Error(`Layer "${spec.kind}" has no prop "${key}".`);
  return prop;
}

/** The control a field shows: its prop spec with the field's overrides applied. */
export function fieldSpec(tool: AnyTool, key: string): PropSpec {
  const field = tool.fields[key];
  if (!isBound(field)) return field.prop;
  const base = propAt(tool, field.bind);
  const spec = {
    ...base,
    label: field.label ?? base.label,
    hint: field.hint ?? base.hint,
  } as PropSpec;
  if (spec.type === 'select' && field.options) spec.options = field.options;
  if (spec.type === 'number') {
    spec.min = field.min ?? spec.min;
    spec.max = field.max ?? spec.max;
    spec.step = field.step ?? spec.step;
  }
  return spec;
}

/** The layers exactly as the tool sets them up, before any field is applied. */
function baseLayers(tool: AnyTool): LayerData[] {
  return tool.layers.map((template) => {
    const { spec } = templateOf(tool, template.id);
    return {
      id: template.id,
      kind: template.kind,
      props: normalizeProps(layerSchema(spec), template.props ?? {}),
    };
  });
}

export function defaultValues(tool: AnyTool): FormValues {
  const layers = baseLayers(tool);
  const values: FormValues = {};
  for (const [key, field] of Object.entries(tool.fields)) {
    values[key] = isBound(field)
      ? readPath(layers, field.bind)
      : field.prop.default;
  }
  return values;
}

/** The full form of a request: its values over the tool's defaults. */
export const valuesOf = (tool: AnyTool, request: ToolRequest): FormValues => ({
  ...defaultValues(tool),
  ...request.values,
});

/** Turns a request into the layers the engine renders. */
export function materialize(tool: AnyTool, request: ToolRequest): LayerData[] {
  const layers = baseLayers(tool);
  const set = (path: string, value: unknown) => writePath(layers, path, value);
  const values = valuesOf(tool, request);
  const fields = Object.entries(tool.fields);
  // Computed fields go second, so a preset can override what a bound field set.
  for (const [key, field] of fields) {
    if (isBound(field)) set(field.bind, values[key]);
  }
  for (const [key, field] of fields) {
    if (!isBound(field)) field.apply(values[key], set, values);
  }
  for (const [path, value] of Object.entries(request.overrides ?? {})) {
    set(path, value);
  }
  for (const layer of layers) {
    const spec = getLayerSpec(layer.kind);
    if (spec) layer.props = normalizeProps(layerSchema(spec), layer.props);
  }
  return layers;
}

/** Whether a field's control shows, given the form and the layers it produced. */
export function isFieldVisible(
  tool: AnyTool,
  key: string,
  values: FormValues,
  layers: LayerData[],
): boolean {
  const field = tool.fields[key];
  if (field.visible) return field.visible(values);
  if (!isBound(field)) return true;
  const spec = propAt(tool, field.bind);
  if (!spec.visible) return true;
  const [layerId] = splitPath(field.bind);
  const layer = layers.find((l) => l.id === layerId);
  return layer ? spec.visible(layer.props) : true;
}

/**
 * Writes one prop edit into a request. A bound field takes it, so the form
 * stays in sync; anything else is kept as an override.
 */
export function editRequest(
  tool: AnyTool,
  request: ToolRequest,
  path: string,
  value: unknown,
): ToolRequest {
  const key = boundKey(tool, path);
  if (key) return { ...request, values: { ...request.values, [key]: value } };
  return {
    ...request,
    overrides: { ...request.overrides, [path]: value },
  };
}

/** The field bound to this path, if any. */
export const boundKey = (tool: AnyTool, path: string) =>
  Object.keys(tool.fields).find((k) => {
    const field = tool.fields[k];
    return isBound(field) && field.bind === path;
  });
