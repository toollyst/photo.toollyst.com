import { describe, expect, it } from 'vitest';
import { holeOf, PATCHED } from '../../src/retouch/patch-area';

/*
 * The Patch layer's area (`retouch/patch-area.ts`): where it is patched,
 * and the boxes each part of it is worked out in.
 */

describe('where an area is patched', () => {
  const above = (alpha: Uint8Array | Float32Array) =>
    Uint8Array.from(alpha, (a) => (a > PATCHED ? 1 : 0));

  it('is where its alpha is above the faintest, floats past 0–255 too', () => {
    const next = Math.fround(4.0000005);
    expect(next).toBeGreaterThan(4);
    const floats = Float32Array.of(
      ...[0, -0, 3.9999998, 4, next, 4.5, 255, 300, -1, 1e-30],
      ...[Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
    );
    expect(holeOf(floats)).toEqual(above(floats));
    expect([...holeOf(floats)]).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 0]);
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(holeOf(bytes)).toEqual(above(bytes));
    expect(holeOf(new Uint8Array(0))).toHaveLength(0);
  });
});
