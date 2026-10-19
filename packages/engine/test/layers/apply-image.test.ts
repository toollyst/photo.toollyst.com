import { describe, expect, it } from 'vitest';

import { getLayerSpec, layerSchema } from '../../src';

describe('apply image', () => {
  it('multiplies by default, as Photoshop’s Apply Image does', () => {
    const spec = getLayerSpec('apply-image');
    if (!spec) throw new Error('no apply-image');
    expect(layerSchema(spec).blend.default).toBe('multiply');
    const fill = getLayerSpec('fill');
    if (!fill) throw new Error('no fill');
    expect(layerSchema(fill).blend.default).toBe('source-over');
  });
});
