import { describe, expect, it } from 'vitest';

import {
  type Quad,
  quadProblem,
  shapeOfQuad,
} from '../../src/filters/perspective';

const SIZE = { width: 4000, height: 3000 };
const DIAGONAL = Math.hypot(SIZE.width, SIZE.height);
/** A lens's 35 mm equivalent in pixels of the picture. */
const inPixels = (focal35: number) => (focal35 / 43.2666) * DIAGONAL;

/**
 * A `width` × `height` sheet seen by a camera of `focal35`: tipped forward
 * by `tip`, turned by `turn` (degrees), its middle off to `at` (its own
 * widths), as four corners in the picture.
 */
function sheet(
  { width, height }: { width: number; height: number },
  {
    focal35,
    tip = 0,
    turn = 0,
    at = [0, 0],
  }: { focal35: number; tip?: number; turn?: number; at?: [number, number] },
): Quad {
  const f = inPixels(focal35);
  const [a, b] = [(tip * Math.PI) / 180, (turn * Math.PI) / 180];
  const far = (f * Math.max(width, height)) / 2200;
  return (
    [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ] as const
  ).map(([u, v]): [number, number] => {
    const [x, y] = [u * width, v * height];
    // Turned about the upright, then tipped about the level.
    const [x1, z1] = [x * Math.cos(b), x * Math.sin(b)];
    const [y2, z2] = [
      y * Math.cos(a) - z1 * Math.sin(a),
      y * Math.sin(a) + z1 * Math.cos(a),
    ];
    const z = far + z2;
    return [
      SIZE.width / 2 + (f * (x1 + at[0] * width)) / z,
      SIZE.height / 2 + (f * (y2 + at[1] * height)) / z,
    ];
  }) as Quad;
}

const A4 = { width: 210, height: 297 };
const ratio = A4.width / A4.height;
const off = (of: number) => Math.abs(of / ratio - 1);

describe('the shape four corners had', () => {
  it('is told by the lens, however far the sheet is tipped', () => {
    for (const focal35 of [24, 28, 50, 85]) {
      for (const tip of [0, 10, 30, 50, -50]) {
        for (const turn of [0, 20]) {
          const quad = sheet(A4, { focal35, tip, turn, at: [0.2, 0.1] });
          const found = shapeOfQuad(quad, SIZE, focal35);
          expect(found.by, `${focal35} ${tip} ${turn}`).toBe('lens');
          expect(off(found.ratio), `${focal35} ${tip} ${turn}`).toBeLessThan(
            1e-6,
          );
        }
      }
    }
  });

  it('is within 3 % with corners set by hand, 2 px off', () => {
    let seed = 5;
    const jitter = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647 - 0.5) * 4;
    };
    for (let i = 0; i < 200; i++) {
      const quad = sheet(A4, { focal35: 26, tip: (i % 11) * 5 }).map(
        ([x, y]) => [x + jitter(), y + jitter()],
      ) as Quad;
      expect(off(shapeOfQuad(quad, SIZE, 26).ratio)).toBeLessThan(0.03);
    }
  });

  it('is told by the corners alone where both pairs of edges draw together', () => {
    const quad = sheet(A4, { focal35: 35, tip: 35, turn: 30 });
    const found = shapeOfQuad(quad, SIZE);
    expect(found.by).toBe('corners');
    expect(off(found.ratio)).toBeLessThan(1e-6);
  });

  it('is a guess where only one pair does, or none, and says so', () => {
    for (const seen of [{ tip: 40 }, { turn: 40 }, {}]) {
      const found = shapeOfQuad(sheet(A4, { focal35: 28, ...seen }), SIZE);
      expect(found.by).toBe('guess');
      // Taken for a phone's lens, as most sheets are photographed.
      expect(off(found.ratio)).toBeLessThan(1e-6);
    }
  });
});

describe('four corners that make no shape', () => {
  it('are told apart from those that do', () => {
    const quad: Quad = [
      [100, 100],
      [900, 150],
      [880, 700],
      [120, 650],
    ];
    expect(quadProblem(quad)).toBeNull();
    // Two corners swapped: the edges cross.
    expect(quadProblem([quad[1], quad[0], quad[2], quad[3]])).toBe('crossed');
    // One pushed inside the other three.
    expect(quadProblem([quad[0], quad[1], [300, 300], quad[3]])).toBe(
      'crossed',
    );
    // Mirrored: it would come out back to front.
    expect(quadProblem([quad[1], quad[0], quad[3], quad[2]])).toBe('crossed');
    // All in one place, or in a line.
    expect(quadProblem([quad[0], quad[0], quad[0], quad[0]])).toBe('flat');
    expect(
      quadProblem([
        [0, 0],
        [100, 0],
        [200, 0],
        [300, 0],
      ]),
    ).toBe('flat');
  });
});
