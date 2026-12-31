import { describe, expect, it } from 'vitest';

import { taper } from '../../src/core/brush/paint-strokes';

/** The path's pieces as polygons, and how often they go round a place, as a canvas fills it. */
function drawn(points: number[], pressure: number[], radius: number) {
  const shapes: [number, number][][] = [];
  taper(
    {
      moveTo: (x, y) => shapes.push([[x, y]]),
      lineTo: (x, y) => shapes.at(-1)?.push([x, y]),
      closePath: () => {},
      arc: (x, y, r, from, to) => {
        for (let i = 0; i <= 64; i++) {
          const angle = from + ((to - from) * i) / 64;
          shapes
            .at(-1)
            ?.push([x + r * Math.cos(angle), y + r * Math.sin(angle)]);
        }
      },
    },
    points,
    pressure,
    radius,
    100,
    100,
  );
  return (x: number, y: number) =>
    shapes.reduce((sum, shape) => {
      let round = 0;
      shape.forEach(([ax, ay], i) => {
        const [bx, by] = shape[(i + 1) % shape.length];
        const left = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
        if (ay <= y && by > y && left > 0) round++;
        if (ay > y && by <= y && left < 0) round--;
      });
      return sum + round;
    }, 0) !== 0;
}

describe('a line as wide as a pen pressed it', () => {
  it('goes from one width to the next, with no hole where its pieces lie on each other', () => {
    // From 20 px wide to 10 px, and back up again round a corner.
    const covers = drawn([0.2, 0.5, 0.6, 0.5, 0.6, 0.2], [1, 0.5, 1], 10);
    for (let x = 12; x <= 60; x += 0.5) {
      const half = x < 20 ? 0 : 10 - (5 * (x - 20)) / 40;
      if (half) {
        expect(covers(x, 50 + half - 0.6), `under at ${x}`).toBe(true);
        expect(covers(x, 50), `middle at ${x}`).toBe(true);
      }
      if (x < 50) expect(covers(x, 50 + half + 10.6)).toBe(false);
    }
    expect(covers(40, 50 + 8.2)).toBe(false);
    expect(covers(68, 21)).toBe(true);
  });

  it('is a dot of its width where it never moved', () => {
    const covers = drawn([0.5, 0.5], [0.5], 20);
    expect(covers(59, 50)).toBe(true);
    expect(covers(61, 50)).toBe(false);
  });
});
