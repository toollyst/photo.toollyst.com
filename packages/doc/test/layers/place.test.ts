import { boxToImage, clampPlacement, type PathData } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { MIN_SIDE, placePath, turnedPlacement } from '../../src/layers/place';

const FRAME = { width: 1000, height: 500 };

describe('placePath', () => {
  it('puts a path in pixels into the upright box around it', () => {
    const path: PathData = [
      {
        closed: true,
        points: [
          { x: 100, y: 50 },
          { x: 300, y: 50, out: { x: 300, y: 250 } },
          { x: 300, y: 150 },
        ],
      },
    ];
    const placed = placePath(path, FRAME);
    expect(placed.placement).toEqual({
      x: 0.1,
      y: 0.1,
      width: 0.2,
      height: 0.4,
      rotation: 0,
    });
    expect(placed.path[0].points[1]).toEqual({
      x: 1,
      y: 0,
      out: { x: 1, y: 1 },
    });
  });

  it('gives a flat line the smallest box, about its middle, that never clamps', () => {
    const line: PathData = [
      {
        closed: false,
        points: [
          { x: 0.2, y: 0.5 },
          { x: 0.6, y: 0.5 },
        ],
      },
    ];
    const { path, placement } = placePath(line, { width: 1, height: 1 });
    expect(placement.height).toBeGreaterThan(MIN_SIDE);
    expect(clampPlacement(placement)).toEqual(placement);
    expect(placement.y + placement.height / 2).toBeCloseTo(0.5);
    expect(path[0].points[0].y).toBeCloseTo(0.5);
  });

  it('turns the box about the point given, keeping the drawing where it was', () => {
    // A 200 × 100 rectangle around (500, 250), drawn upright, turned 90°.
    const path: PathData = [
      {
        closed: true,
        points: [
          { x: -100, y: -50 },
          { x: 100, y: -50 },
          { x: 100, y: 50 },
          { x: -100, y: 50 },
        ],
      },
    ];
    const turn = { cx: 500, cy: 250, angle: Math.PI / 2 };
    const placed = placePath(path, FRAME, turn);
    expect(placed.placement.rotation).toBe(90);
    // The box's top left corner lands where (-100, -50) turns to.
    const corner = boxToImage({ x: 0, y: 0 }, placed.placement, FRAME);
    expect(corner.x * FRAME.width).toBeCloseTo(550);
    expect(corner.y * FRAME.height).toBeCloseTo(150);
    expect(
      turnedPlacement({ x: -100, y: -50, width: 200, height: 100 }, turn, FRAME)
        .placement,
    ).toEqual(placed.placement);
  });
});
