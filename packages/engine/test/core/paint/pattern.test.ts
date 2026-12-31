import { describe, expect, it } from 'vitest';

import { PATTERNS, patternTile } from '../../../src/core/paint/pattern';

const at = (tile: ReturnType<typeof patternTile>, x: number, y: number) =>
  Array.from(
    tile.data.subarray((y * tile.width + x) * 4, (y * tile.width + x) * 4 + 4),
  );

describe('patternTile', () => {
  it('draws the color where the pattern is and the background elsewhere', () => {
    const checker = patternTile('checker', 8, '#ff0000', '#0000ff');
    expect(checker.width).toBe(8);
    expect(at(checker, 1, 1)).toEqual([0, 0, 255, 255]);
    expect(at(checker, 6, 1)).toEqual([255, 0, 0, 255]);
    expect(at(checker, 6, 6)).toEqual([0, 0, 255, 255]);
    const dots = patternTile('dots', 20, '#000000', 'transparent');
    expect(at(dots, 10, 10)).toEqual([0, 0, 0, 255]);
    expect(at(dots, 0, 0)[3]).toBe(0);
  });

  it('smooths edges, never tinting with a see-through side', () => {
    const dots = patternTile('dots', 40, '#ff8000', 'transparent');
    const edge = Array.from({ length: 40 * 40 }, (_, i) =>
      at(dots, i % 40, Math.floor(i / 40)),
    ).find(([, , , a]) => a > 0 && a < 255);
    expect(edge?.slice(0, 3)).toEqual([255, 128, 0]);
  });

  it('draws both colors, the same every time, for every pattern', () => {
    for (const name of PATTERNS) {
      const tile = patternTile(name, 64, '#ffffff', '#000000');
      const reds = new Set<number>();
      for (let i = 0; i < tile.data.length; i += 4) reds.add(tile.data[i]);
      expect(reds.has(0) && reds.has(255), name).toBe(true);
      expect(patternTile(name, 64, '#ffffff', '#000000').data).toEqual(
        tile.data,
      );
    }
  });
});
