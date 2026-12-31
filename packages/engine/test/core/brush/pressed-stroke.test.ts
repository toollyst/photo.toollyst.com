import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';
import {
  type PressedPoint,
  pressedStroke,
} from '../../../src/core/brush/pressed-stroke';
import { cleanOutline, type Paper } from '../../../src/core/path/path-ops';
import type { PathXY } from '../../../src/core/path/vector-path';
import { flatten } from '../flatten';

/** How often an outline goes round a place, its curves cut in short lines. */
function winding(lines: PathXY[][], x: number, y: number) {
  let turns = 0;
  for (const line of lines) {
    line.forEach((a, i) => {
      const b = line[(i + 1) % line.length];
      const side = (b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y);
      if (a.y <= y && b.y > y && side > 0) turns++;
      if (a.y > y && b.y <= y && side < 0) turns--;
    });
  }
  return turns;
}

/** How far inside the stroke a place is (below 0, outside). */
const inside = (line: readonly PressedPoint[], x: number, y: number) =>
  Math.max(...line.map((p) => p.r - Math.hypot(x - p.x, y - p.y)));

/** A line that turns, crosses itself and grows thick and thin, a pixel a step. */
const drawn: PressedPoint[] = Array.from({ length: 1500 }, (_, i) => {
  const t = i / 1500;
  return {
    x: 300 + 200 * Math.sin(t * 7) * (0.3 + t),
    y: 300 + 200 * Math.cos(t * 9) * (0.3 + t),
    r: 12 + 9 * Math.sin(t * 25),
  };
});

describe('a stroke as thick as a pen pressed', () => {
  it('covers what the pen did, and no more, in few pieces', () => {
    const pieces = pressedStroke(drawn, 0.5);
    expect(pieces.length).toBeLessThan(120);
    const whole = flatten(cleanOutline(paper as unknown as Paper, [pieces]));
    const apart = flatten(pieces);
    let [looked, holes] = [0, 0];
    for (let x = 5; x < 600; x += 7.3) {
      for (let y = 5; y < 600; y += 7.7) {
        const depth = inside(drawn, x, y);
        // Within what it may leave the line by, either is right.
        if (Math.abs(depth) < 1.2) continue;
        looked++;
        if (depth > 0) holes++;
        expect(winding(apart, x, y) !== 0, `${x}, ${y}`).toBe(depth > 0);
        expect(winding(whole, x, y) % 2 !== 0, `${x}, ${y}`).toBe(depth > 0);
      }
    }
    expect(looked).toBeGreaterThan(4000);
    expect(holes).toBeGreaterThan(200);
  });

  it('is a dot where the pen only touched, and nothing where it didn’t press', () => {
    const [dot] = pressedStroke([{ x: 10, y: 10, r: 4 }], 0.5);
    expect(dot.closed).toBe(true);
    expect(Math.max(...dot.points.map(({ x }) => x))).toBeCloseTo(14);
    expect(pressedStroke([{ x: 10, y: 10, r: 0 }], 0.5)).toEqual([]);
  });
});
