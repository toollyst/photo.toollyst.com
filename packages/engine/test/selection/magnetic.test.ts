import { describe, expect, it } from 'vitest';

import { magneticPath } from '../../src/selection/magnetic';

const S = 120;

/** A dark square (x and y 30–89) on white. */
function square() {
  const rgba = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const inside = x >= 30 && x < 90 && y >= 30 && y < 90;
      rgba.set(
        inside ? [30, 30, 30, 255] : [250, 250, 250, 255],
        (y * S + x) * 4,
      );
    }
  }
  return rgba;
}

/** How far a point is from the square's edge (its boundary at 29.5 / 89.5). */
function offEdge({ x, y }: { x: number; y: number }) {
  const dx = Math.max(29.5 - x, 0, x - 89.5);
  const dy = Math.max(29.5 - y, 0, y - 89.5);
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(x - 29.5, 89.5 - x, y - 29.5, 89.5 - y);
}

describe('magneticPath', () => {
  it('follows the edges between points clicked off them', () => {
    // Four points a little off the square's corners, inside and out.
    const outline = magneticPath(
      square(),
      S,
      S,
      [
        { x: 26, y: 33 },
        { x: 93, y: 27 },
        { x: 86, y: 92 },
        { x: 31, y: 87 },
      ],
      { width: 10 },
    );
    expect(outline.length).toBeGreaterThan(3);
    // Away from the clicked points every point along it is on the edge.
    const along = outline.flatMap((a, i) => {
      const b = outline[(i + 1) % outline.length];
      return Array.from({ length: 10 }, (_, t) => ({
        x: a.x + ((b.x - a.x) * t) / 10,
        y: a.y + ((b.y - a.y) * t) / 10,
      }));
    });
    const far = along.filter(
      (point) =>
        Math.min(
          Math.hypot(point.x - 26, point.y - 33),
          Math.hypot(point.x - 93, point.y - 27),
          Math.hypot(point.x - 86, point.y - 92),
          Math.hypot(point.x - 31, point.y - 87),
        ) > 8,
    );
    expect(far.length).toBeGreaterThan(0);
    for (const point of far) expect(offEdge(point)).toBeLessThanOrEqual(1.5);
  });

  it('ends at the last point when open, as the Magnetic Pen draws', () => {
    // Along the square's top edge and down its right one, not back.
    const line = magneticPath(
      square(),
      S,
      S,
      [
        { x: 33, y: 26 },
        { x: 86, y: 33 },
        { x: 93, y: 84 },
      ],
      { width: 10, closed: false },
    );
    const [first, last] = [line[0], line[line.length - 1]];
    expect(offEdge(first)).toBeLessThanOrEqual(1.5);
    expect(offEdge(last)).toBeLessThanOrEqual(1.5);
    expect(first.y).toBeLessThan(31);
    expect(last.y).toBeGreaterThan(80);
    for (const point of line) expect(offEdge(point)).toBeLessThanOrEqual(1.5);
    // Never back across the square to where it began.
    expect(line.some((point) => point.x < 60 && point.y > 40)).toBe(false);
  });

  it('keeps to the straight line where nothing pulls', () => {
    const flat = new Uint8ClampedArray(S * S * 4).fill(200);
    const outline = magneticPath(flat, S, S, [
      { x: 10, y: 10 },
      { x: 100, y: 10 },
      { x: 100, y: 100 },
    ]);
    // A triangle's three corners, nothing between.
    expect(outline).toEqual([
      { x: 10, y: 10 },
      { x: 100, y: 10 },
      { x: 100, y: 100 },
    ]);
  });

  it('stays within the width of the line between points', () => {
    const outline = magneticPath(
      square(),
      S,
      S,
      [
        { x: 10, y: 10 },
        { x: 110, y: 10 },
        { x: 110, y: 110 },
        { x: 10, y: 110 },
      ],
      { width: 5 },
    );
    // The square's edge is 20 away: out of reach, so the clicked frame.
    for (const point of outline) expect(offEdge(point)).toBeGreaterThan(14);
  });
});
