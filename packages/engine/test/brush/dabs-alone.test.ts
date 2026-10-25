import { describe, expect, it } from 'vitest';

import { brushTip, dabsAlone } from '../../src/brush/paint';
import type { Stroke } from '../../src/core/types';

/*
 * What a brush's paint is made of: its dabs alone (the GPU stamps them),
 * or more worked over them (stamped on the CPU); and its tip.
 */

describe("a brush's paint", () => {
  it('is its dabs alone without noise, a dual tip, texture, pattern or wet edges', () => {
    expect(dabsAlone({})).toBe(true);
    expect(dabsAlone({ hardness: 30, opacity: 40, spacing: 5 })).toBe(true);
    for (const more of [
      { noise: true },
      { dual: true },
      { texture: 'paper' as const },
      { pattern: 'checker' as const },
      { wetEdges: true },
    ]) {
      expect(dabsAlone(more)).toBe(false);
    }
  });

  it("takes its hardness from the brush, else the stroke's softness", () => {
    const stroke: Stroke = {
      erase: false,
      size: 5,
      points: [0, 0],
      soft: 40,
      brush: {},
    };
    expect(brushTip({}, stroke)).toEqual({
      tip: null,
      hardness: 0.6,
      aliased: false,
    });
    expect(brushTip({ hardness: 80, aliased: true }, stroke)).toEqual({
      tip: null,
      hardness: 0.8,
      aliased: true,
    });
  });
});
