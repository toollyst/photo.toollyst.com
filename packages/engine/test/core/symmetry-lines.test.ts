import { describe, expect, it } from 'vitest';

import {
  SYMMETRY_KINDS,
  type Symmetry,
  symmetricStrokes,
  symmetryLines,
} from '../../src/core/path/symmetry';

const SIZE = { width: 400, height: 300 };

/** How far a point is from the nearest of a line's segments. */
function distance([px, py]: number[], line: readonly number[][]): number {
  let least = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 1 < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i], line[i + 1]];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.min(
      1,
      Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)),
    );
    least = Math.min(least, Math.hypot(px - ax - t * dx, py - ay - t * dy));
  }
  return least;
}

describe('where a symmetry is shown', () => {
  it.each(
    SYMMETRY_KINDS.filter((kind) => kind !== 'none' && kind !== 'radial'),
  )('%s: what is painted on a line stays there', (kind) => {
    const symmetry: Symmetry = {
      kind,
      x: 0.4,
      y: 0.55,
      angle: 20,
      segments: 5,
      size: 0.4,
    };
    const lines = symmetryLines(symmetry, SIZE.width, SIZE.height);
    expect(lines.length).toBeGreaterThan(0);
    for (const [k, line] of lines.entries()) {
      const at = line[Math.floor(line.length * 0.3)];
      const [copies] = symmetricStrokes(
        [
          {
            erase: false,
            size: 1,
            points: [at[0] / SIZE.width, at[1] / SIZE.height],
          },
        ],
        symmetry,
        SIZE.width,
        SIZE.height,
      );
      // One of its copies is itself, across that very line.
      const others = copies
        .slice(1)
        .map(({ points: [x, y] }) =>
          Math.hypot(x * SIZE.width - at[0], y * SIZE.height - at[1]),
        );
      expect(Math.min(...others), `line ${k}`).toBeLessThan(1);
    }
  });

  it('spokes part the turns of a radial one', () => {
    const lines = symmetryLines(
      { kind: 'radial', x: 0.5, y: 0.5, angle: 0, segments: 4, size: 0.25 },
      SIZE.width,
      SIZE.height,
    );
    expect(lines).toHaveLength(4);
    expect(distance([200, 10], lines[0])).toBeLessThan(0.01);
    expect(distance([390, 150], lines[1])).toBeLessThan(0.01);
  });
});
