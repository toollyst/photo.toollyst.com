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

  it('asked again of the same values, makes the same without a trace of what was done to the last', () => {
    const tool = layerTool('shape', null as never);
    if (!tool) throw new Error('no shape');
    const values = { fill: '#ff0000', strokeWidth: 3 };
    const ask = (overrides?: Record<string, unknown>) =>
      materialize(tool, { toolId: tool.id, values, overrides })[0].props;
    const first = ask();
    const as = structuredClone(first);
    first.fill = '#00ff00';
    expect(ask()).toEqual(as);
    // What the values are not told by is asked for too.
    const over = { 'layer.fill': '#0000ff' };
    expect(ask(over).fill).toBe('#0000ff');
    expect(ask(over).strokeWidth).toBe(3);
    expect(ask()).toEqual(as);
    const other = layerTool('text', null as never);
    if (!other) throw new Error('no text');
    expect(
      materialize(other, { toolId: other.id, values })[0].props,
    ).not.toHaveProperty('strokeWidth', 3);
  });
});
