import { describe, expect, it } from 'vitest';

import { sampleLut } from '../../../src/core/color/lut';
import { lutTableOf } from '../../../src/layers/lut/table';
import { benchProps } from '../../../src/render/bench/bench';

/*
 * The bench (and G3's parity) runs the LUT layer with a real table: with
 * none, both engines pass the picture on and parity compares the identity,
 * never the lookup.
 */

describe('the bench’s LUT', () => {
  it('is a table the worker holds, finer than 17 points, that moves colors', async () => {
    const { lut } = benchProps('lut') as { lut: { asset: string } };
    const table = await lutTableOf(lut.asset);
    expect(table.dimensions).toBe(3);
    expect(table.size).toBeGreaterThan(17);
    let moved = 0;
    const colors: [number, number, number][] = [
      [0.2, 0.5, 0.8],
      [0.9, 0.1, 0.4],
      [0.33, 0.66, 0.12],
    ];
    for (const color of colors) {
      const out = sampleLut(table, ...color);
      moved += Math.max(...out.map((v, c) => Math.abs(v - color[c])));
    }
    expect(moved).toBeGreaterThan(0.1);
  });
});
