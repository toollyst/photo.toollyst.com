import { describe, expect, it } from 'vitest';

import { assetRefs, layerSpecs, normalizeValue, prop } from '../../src';

describe('assets', () => {
  it('keep an id that looks like one, and nothing else', () => {
    const spec = prop.asset({ label: 'Pixels', default: '' });
    expect(normalizeValue(spec, 'c0ffee-12')).toBe('c0ffee-12');
    expect(normalizeValue(spec, '../secret')).toBe('');
    expect(normalizeValue(spec, 42)).toBe('');
  });

  it('are found in the layers that draw them', () => {
    expect(layerSpecs.bitmap.props.asset.type).toBe('asset');
    expect(
      assetRefs([
        { id: 'a', kind: 'bitmap', props: { asset: 'one' } },
        { id: 'b', kind: 'bitmap', props: { asset: '' } },
        { id: 'c', kind: 'text', props: { text: 'one' } },
        { id: 'd', kind: 'bitmap', props: { asset: 'one' } },
      ]),
    ).toEqual(['one']);
  });
});
