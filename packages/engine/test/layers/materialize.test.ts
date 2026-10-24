import { describe, expect, it } from 'vitest';

import { layerSchema } from '../../src/layers/define';
import { layerSpecs } from '../../src/layers/index';
import { normalizeProps, normalizeValue } from '../../src/schema';
import { layerTool } from '../../src/tool/layer-tool';
import { defaultValues, materialize } from '../../src/tool/materialize';

/*
 * `materialize` normalizes only the props a request sets: the rest are the
 * tool's own, normalized once when it first makes them. That is the same
 * as normalizing everything every time only while normalizing a normal
 * value changes nothing.
 */

const kinds = Object.keys(layerSpecs);

describe('materialize', () => {
  it.each(kinds)('%s: a default normalized again stays as it is', (kind) => {
    const spec = layerSpecs[kind as keyof typeof layerSpecs];
    const schema = layerSchema(spec);
    // As the tool keeps them: normalized twice (a default written as it
    // is, a path's points, is rounded the second time).
    const kept = normalizeProps(schema, normalizeProps(schema, {}));
    for (const [key, prop] of Object.entries(schema)) {
      expect(normalizeValue(prop, kept[key]), key).toEqual(kept[key]);
    }
  });

  it.each(kinds)('%s: makes what normalizing every prop makes', (kind) => {
    const tool = layerTool(kind, null as never);
    if (!tool) throw new Error(`no ${kind}`);
    const schema = layerSchema(layerSpecs[kind as keyof typeof layerSpecs]);
    const values = { ...defaultValues(tool), opacity: 250, nope: 1 };
    const [layer] = materialize(tool, {
      toolId: tool.id,
      values,
      overrides: { 'layer.unknown': 3 },
    });
    expect(layer.props).toEqual(normalizeProps(schema, values));
    // Its own copy: the next one is not changed by changing this one.
    layer.props.opacity = 7;
    expect(
      materialize(tool, { toolId: tool.id, values: {} })[0].props,
    ).not.toHaveProperty('opacity', 7);
  });
});
