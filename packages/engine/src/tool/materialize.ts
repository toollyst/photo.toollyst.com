import { splitPath } from '../core/path';
import type { LayerData } from '../core/types';
import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import { normalizeProps, normalizeValue, type PropSpec } from '../schema';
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

/**
 * What materializing a tool takes, worked out once per tool: its layers as
 * the tool sets them up (props normalized), its form's defaults, and where
 * each bound field writes. A document of tens of thousands of layers
 * materializes each of them; this keeps that to their own values.
 */
type Plan = {
  layers: readonly {
    id: string;
    kind: string;
    props: Readonly<Record<string, unknown>>;
  }[];
  defaults: Readonly<FormValues>;
  /** Each bound field by its key: the layer it writes, and the prop. */
  bound: ReadonlyMap<string, readonly [layer: number, prop: string]>;
  computed: readonly (readonly [key: string, field: ToolField])[];
};

const plans = new WeakMap<AnyTool, Plan>();

/**
 * A plan's values, frozen through: every layer it makes shares them, so
 * whoever wants another value makes a new one.
 */
function frozen<T>(value: T): T {
  if (
    typeof value === 'object' &&
    value !== null &&
    !ArrayBuffer.isView(value) &&
    !Object.isFrozen(value)
  ) {
    Object.freeze(value);
    for (const item of Object.values(value)) frozen(item);
  }
  return value;
}

function planOf(tool: AnyTool): Plan {
  const known = plans.get(tool);
  if (known) return known;
  const layers = tool.layers.map((template) => {
    const { spec } = templateOf(tool, template.id);
    const schema = layerSchema(spec);
    return {
      id: template.id,
      kind: template.kind,
      // Twice: a default kept as written (a path's points) is rounded the
      // second time, and then stays as it is.
      props: normalizeProps(
        schema,
        normalizeProps(schema, template.props ?? {}),
      ),
    };
  });
  const defaults: FormValues = {};
  const bound = new Map<string, [number, string]>();
  const computed: [string, ToolField][] = [];
  for (const [key, field] of Object.entries(tool.fields)) {
    if (!isBound(field)) {
      defaults[key] = field.prop.default;
      computed.push([key, field]);
      continue;
    }
    const [layerId, prop] = splitPath(field.bind);
    const index = layers.findIndex((layer) => layer.id === layerId);
    if (index < 0) {
      throw new Error(`No layer "${layerId}" for path "${field.bind}"`);
    }
    defaults[key] = layers[index].props[prop];
    bound.set(key, [index, prop]);
  }
  const plan: Plan = {
    layers: frozen(layers),
    defaults: frozen(defaults),
    bound,
    computed,
  };
  plans.set(tool, plan);
  return plan;
}

export function defaultValues(tool: AnyTool): FormValues {
  return { ...planOf(tool).defaults };
}

/**
 * What a tool's new step starts with: its defaults, or what a prop says a
 * new layer has in place of its (`fresh`). `having`: only for the values a
 * step has; one made before a prop was there is as that says it always was.
 */
export function startValues(tool: AnyTool, having?: FormValues): FormValues {
  const values = defaultValues(tool);
  for (const key of Object.keys(values)) {
    const { fresh } = fieldSpec(tool, key);
    if (fresh !== undefined && (!having || key in having)) values[key] = fresh;
  }
  return values;
}

/** The full form made last of a request's values: a step is never changed in place. */
const forms = new WeakMap<
  FormValues,
  { tool: AnyTool; all: Readonly<FormValues> }
>();

/** The full form of a request: its values over the tool's defaults. */
export function valuesOf(
  tool: AnyTool,
  { values }: ToolRequest,
): Readonly<FormValues> {
  const known = values && forms.get(values);
  if (known?.tool === tool) return known.all;
  const all = { ...planOf(tool).defaults, ...values };
  if (values) forms.set(values, { tool, all });
  return all;
}

/**
 * What was made last of a request's values. A step is never changed in
 * place, so the same values make the same layers: a screen asks for them
 * many times over at every move of a drag.
 */
const made = new WeakMap<
  object,
  {
    tool: AnyTool;
    overrides: ToolRequest['overrides'];
    layers: readonly LayerData[];
  }
>();

/**
 * The layers a request is, every prop normalized by its spec: those the
 * request, a computed field or an override sets, here; the rest are the
 * tool's own, normalized once. The same layers for the same request, for
 * all who ask: frozen, whoever wants other props makes a new layer.
 */
export function layersMade(
  tool: AnyTool,
  request: ToolRequest,
): readonly LayerData[] {
  const { values, overrides } = request;
  const known = values && made.get(values);
  if (known && known.tool === tool && known.overrides === overrides) {
    return known.layers;
  }
  const layers = layersOf(tool, request);
  for (const layer of layers) {
    Object.freeze(layer.props);
    Object.freeze(layer);
  }
  Object.freeze(layers);
  if (values) made.set(values, { tool, overrides, layers });
  return layers;
}

/** `layersMade`, the caller's to change; what a prop holds is not. */
export function materialize(tool: AnyTool, request: ToolRequest): LayerData[] {
  return layersMade(tool, request).map(({ id, kind, props }) => ({
    id,
    kind,
    props: { ...props },
  }));
}

function layersOf(tool: AnyTool, request: ToolRequest): LayerData[] {
  const plan = planOf(tool);
  const layers: LayerData[] = plan.layers.map((layer) => ({
    id: layer.id,
    kind: layer.kind,
    props: { ...layer.props },
  }));
  /** Props set from outside the tool, by layer: normalized below. */
  const touched = layers.map(() => new Set<string>());
  const given = request.values ?? {};
  // What isn't given is as the plan has it.
  for (const key of Object.keys(given)) {
    const field = plan.bound.get(key);
    if (!field) continue;
    const [index, prop] = field;
    layers[index].props[prop] = given[key];
    touched[index].add(prop);
  }
  const set = (path: string, value: unknown) => {
    const [layerId, prop] = splitPath(path);
    const index = layers.findIndex((layer) => layer.id === layerId);
    if (index < 0) throw new Error(`No layer "${layerId}" for path "${path}"`);
    layers[index].props[prop] = value;
    touched[index].add(prop);
  };
  // Computed fields go second, so a preset can override what a bound field set.
  if (plan.computed.length) {
    const values = { ...plan.defaults, ...given };
    for (const [key, field] of plan.computed) {
      if (!isBound(field)) field.apply(values[key], set, values);
    }
  }
  for (const [path, value] of Object.entries(request.overrides ?? {})) {
    set(path, value);
  }
  layers.forEach((layer, index) => {
    const spec = getLayerSpec(layer.kind);
    if (!spec) return;
    const schema = layerSchema(spec);
    for (const prop of touched[index]) {
      const propSpec = schema[prop];
      if (propSpec) {
        layer.props[prop] = normalizeValue(propSpec, layer.props[prop]);
      } else {
        // Only the props its spec has.
        delete layer.props[prop];
      }
    }
  });
  return layers;
}

/** Whether a field's control shows, given the form and the layers it produced. */
export function isFieldVisible(
  tool: AnyTool,
  key: string,
  values: FormValues,
  layers: readonly LayerData[],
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

const boundPaths = new WeakMap<AnyTool, ReadonlyMap<string, string>>();

/** The field bound to this path, if any: the first. */
export function boundKey(tool: AnyTool, path: string): string | undefined {
  let paths = boundPaths.get(tool);
  if (!paths) {
    paths = new Map(
      Object.entries(tool.fields)
        .reverse()
        .flatMap(([key, field]): [string, string][] =>
          isBound(field) ? [[field.bind, key]] : [],
        ),
    );
    boundPaths.set(tool, paths);
  }
  return paths.get(path);
}
