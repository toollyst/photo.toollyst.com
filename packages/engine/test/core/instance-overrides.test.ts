import { describe, expect, it } from 'vitest';

import { normalizeInstanceOverrides } from '../../src/core/instance-overrides';

describe('normalizeInstanceOverrides', () => {
  it('keeps a part once with plain values, and drops the empty', () => {
    expect(
      normalizeInstanceOverrides([
        { id: 'a', values: { fill: '#ff0000' } },
        { id: 'b', values: { fill: null } },
        { id: '', values: { fill: '#000000' } },
        { id: 'c', values: [1] },
        'nope',
        { id: 'a', values: { stroke: '#00ff00', opacity: 40 } },
      ]),
    ).toEqual([{ id: 'a', values: { stroke: '#00ff00', opacity: 40 } }]);
    expect(normalizeInstanceOverrides('x')).toEqual([]);
  });
});
