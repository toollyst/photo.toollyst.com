import { getLayerSpec, layerSpecs } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { layerTools, layerVariants, startVariant, stepName } from '../src';

const all = Object.keys(layerSpecs).flatMap(layerVariants);

describe('what a layer does by one of its props', () => {
  it('each kind that says so names a select of its own', () => {
    const kinds = Object.keys(layerSpecs).filter(
      (kind) => getLayerSpec(kind)?.variants,
    );
    expect(kinds.sort()).toEqual([
      'blur',
      'distort',
      'filter',
      'flame',
      'gallery',
      'lens-flare',
      'lighting',
      'mirror',
      'picture-frame',
      'pixelate',
      'stylize',
      'tree',
    ]);
    for (const kind of kinds) {
      const variants = layerVariants(kind);
      expect(variants.length, kind).toBeGreaterThan(1);
      expect(variants.map(({ value }) => value)).toContain(startVariant(kind));
    }
    expect(layerVariants('border')).toEqual([]);
    expect(startVariant('border')).toBeUndefined();
  });

  it('no two are called the same, nor any as another layer', () => {
    const names = [...all.map(({ name }) => name)];
    const others = layerTools
      .filter(({ id }) => !layerVariants(id.slice('layer:'.length)).length)
      .map(({ name }) => name);
    const twice = [...names, ...new Set(others)].filter(
      (name, at, list) => list.indexOf(name) !== at,
    );
    expect(twice).toEqual([]);
  });

  it('a step is called by what it does now', () => {
    const step = (toolId: string, values = {}) => stepName({ toolId, values });
    expect(step('layer:gallery', { effect: 'stained-glass' })).toBe(
      'Stained glass',
    );
    // As it starts, and by an option no longer there.
    expect(step('layer:gallery')).toBe('Watercolor');
    expect(step('layer:lighting', { light: 'point' })).toBe('Point light');
    expect(step('layer:gallery', { effect: 'gone' })).toBe('Filter gallery');
    expect(step('layer:halftone')).toBe('Halftone');
    expect(step('nothing')).toBeUndefined();
  });
});
