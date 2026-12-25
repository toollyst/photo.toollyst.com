import { describe, expect, it } from 'vitest';

import {
  type Gray,
  leanOf,
  uprightLines,
} from '../../src/filters/straight-lines';

const [W, H] = [1400, 900];

/** Light over dark along lines (0–1 of the picture), a little unsharp, with a camera's grain. */
function drawn(
  lines: readonly (readonly [number, number, number, number])[],
  grain = 6,
): Gray {
  const data = new Uint8Array(W * H);
  let seed = 7;
  const noise = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 16) & 255) / 255 - 0.5;
  };
  const edges = lines.map(([x1, y1, x2, y2]) => {
    const [dx, dy] = [(x2 - x1) * W, (y2 - y1) * H];
    const length = Math.hypot(dx, dy);
    return { x: x1 * W, y: y1 * H, dx: dx / length, dy: dy / length, length };
  });
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let light = 90;
      for (const { x: ax, y: ay, dx, dy, length } of edges) {
        const along = (x - ax) * dx + (y - ay) * dy;
        if (along < 0 || along > length) continue;
        const off = (x - ax) * -dy + (y - ay) * dx;
        if (Math.abs(off) < 14) {
          light += 60 * Math.min(1, Math.max(0, off / 2 + 0.5));
        }
      }
      data[y * W + x] = Math.max(0, Math.min(255, light + noise() * grain));
    }
  }
  return { width: W, height: H, data };
}

/** A line across the picture's middle, leaning. */
const across = (degrees: number, from = 0.05, to = 0.95) => {
  const rise = Math.tan((degrees * Math.PI) / 180) * W;
  return [
    from,
    0.5 + ((from - 0.5) * rise) / H,
    to,
    0.5 + ((to - 0.5) * rise) / H,
  ] as const;
};

describe('how far a picture leans', () => {
  it.each([-8, -3.3, -0.7, 0, 1.45, 6.2])('finds a horizon at %d°', (angle) => {
    expect(leanOf(drawn([across(angle)]))).toBeCloseTo(angle, 1);
  });

  it('goes by an upright line as well', () => {
    const lean = Math.tan((2.4 * Math.PI) / 180) * (0.9 * H);
    const post = [0.5 + lean / 2 / W, 0.05, 0.5 - lean / 2 / W, 0.95] as const;
    expect(leanOf(drawn([post]))).toBeCloseTo(2.4, 1);
  });

  it('says nothing by a short line, by two as clear, or by none', () => {
    expect(leanOf(drawn([across(4, 0.3, 0.6)]))).toBeNull();
    expect(leanOf(drawn([across(5), across(-5)]))).toBeNull();
    expect(leanOf(drawn([], 40))).toBeNull();
  });
});

describe('the upright lines of a picture', () => {
  it('are where the walls are, longest first, and no level one', () => {
    const walls = [
      [0.2, 0.05, 0.24, 0.95],
      [0.8, 0.1, 0.77, 0.7],
    ] as const;
    const found = uprightLines(drawn([...walls, across(0.5)]));
    // Both sides of each line are an edge of it, at most.
    expect(found.length).toBeGreaterThanOrEqual(2);
    for (const wall of walls) {
      const near = found.filter(([x1, y1, x2, y2]) => {
        const at = (y: number, [a, b, c, d]: readonly number[]) =>
          a + ((y - b) / (d - b)) * (c - a);
        return (
          Math.abs(at(0.4, [x1, y1, x2, y2]) - at(0.4, wall)) < 0.015 &&
          Math.abs(
            (x2 - x1) / (y2 - y1) - (wall[2] - wall[0]) / (wall[3] - wall[1]),
          ) < 0.004
        );
      });
      expect(near.length).toBeGreaterThan(0);
    }
    const tall = found.map(([, y1, , y2]) => y2 - y1);
    expect(tall).toEqual([...tall].sort((a, b) => b - a));
  });

  it('finds the one wall of a side whatever stands on the other', () => {
    // Pipes, frames and corners, all taller than the wall.
    const right = Array.from({ length: 16 }, (_, k) => {
      const x = 0.42 + k * 0.035;
      return [x, 0.02, x, 0.98] as const;
    });
    const found = uprightLines(drawn([...right, [0.1, 0.3, 0.1, 0.65]]));
    expect(found.filter(([x]) => x < 0.4).length).toBeGreaterThan(0);
    expect(found.filter(([x]) => x > 0.4).length).toBeGreaterThan(24);
  });
});
